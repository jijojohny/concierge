import "dotenv/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { createPublicClient, http } from "viem";
import { arbitrum } from "viem/chains";
import { loadConfig } from "./config.js";
import { createVectorStore } from "./indexer/vector-store.js";
import { startEventListener } from "./indexer/event-listener.js";
import {
  executeDiscoverAgent,
  formatDiscoveryResponse,
} from "./tools/discover-agent.js";
import { generateEmbedding } from "./indexer/embedder.js";
import {
  registerAgent,
  type RegisterRequest,
} from "./registration/register-agent.js";
import { executeHandoff } from "./handoff/execute-handoff.js";
import type { HandoffRequest } from "./types/handoff.js";

const config = loadConfig();
const vectorStore = createVectorStore(config);
const viemClient = createPublicClient({
  chain: arbitrum,
  transport: http(config.arbitrumRpcUrl),
});

const app = new Hono();

app.use("*", cors());

// ── Health check ────────────────────────────────────────────────────

app.get("/health", (c) => {
  return c.json({ status: "ok", service: "concierge", timestamp: new Date().toISOString() });
});

// ── POST /discover ──────────────────────────────────────────────────
// The main endpoint. External agents and UIs call this to find agents.
//
// Request body:
//   {
//     "task": "audit my Stylus contract for re-entrancy",
//     "min_reputation": 80,        // optional, default 50
//     "max_price_wei": "5000...",   // optional
//     "top_k": 3                    // optional, default 3
//   }

app.post("/discover", async (c) => {
  const body = await c.req.json().catch(() => null);

  if (!body || typeof body.task !== "string" || body.task.trim() === "") {
    return c.json({ error: "Missing required field: task (string)" }, 400);
  }

  const params = {
    task: body.task,
    min_reputation: body.min_reputation,
    max_price_wei: body.max_price_wei,
    top_k: body.top_k,
  };

  try {
    const result = await executeDiscoverAgent(params, vectorStore, viemClient, config);
    return c.json(result);
  } catch (err) {
    console.error("[server] /discover error:", err);
    return c.json({ error: "Discovery failed", detail: String(err) }, 500);
  }
});

// ── GET /discover?task=...  ─────────────────────────────────────────
// Convenience GET endpoint for quick browser/curl testing.

app.get("/discover", async (c) => {
  const task = c.req.query("task");

  if (!task) {
    return c.json({ error: "Missing query parameter: task" }, 400);
  }

  const params = {
    task,
    min_reputation: Number(c.req.query("min_reputation")) || undefined,
    max_price_wei: c.req.query("max_price_wei") || undefined,
    top_k: Number(c.req.query("top_k")) || undefined,
  };

  try {
    const result = await executeDiscoverAgent(params, vectorStore, viemClient, config);
    return c.json(result);
  } catch (err) {
    console.error("[server] /discover error:", err);
    return c.json({ error: "Discovery failed", detail: String(err) }, 500);
  }
});

// ── GET /agents ─────────────────────────────────────────────────────
// Lists all agents currently indexed in Pinecone.

app.get("/agents", async (c) => {
  try {
    const dummyVector = new Array(1024).fill(0);
    dummyVector[0] = 1;
    const results = await vectorStore.query(dummyVector, 50);

    return c.json({
      count: results.length,
      agents: results.map((r) => ({
        agentId: r.metadata.agentId,
        name: r.metadata.name,
        description: r.metadata.description,
        wallet: r.metadata.wallet,
        x402Support: r.metadata.x402Support,
        x402PriceWei: r.metadata.x402PriceWei,
        endpoints: r.metadata.endpoints,
      })),
    });
  } catch (err) {
    console.error("[server] /agents error:", err);
    return c.json({ error: "Failed to list agents", detail: String(err) }, 500);
  }
});

// ── POST /embed ─────────────────────────────────────────────────────
// Utility endpoint to test embedding generation.

app.post("/embed", async (c) => {
  const body = await c.req.json().catch(() => null);

  if (!body || typeof body.text !== "string") {
    return c.json({ error: "Missing required field: text (string)" }, 400);
  }

  try {
    const embedding = await generateEmbedding(body.text, config);
    return c.json({
      text: body.text,
      dimensions: embedding.length,
      preview: embedding.slice(0, 5),
    });
  } catch (err) {
    console.error("[server] /embed error:", err);
    return c.json({ error: "Embedding failed", detail: String(err) }, 500);
  }
});

// ── POST /register ──────────────────────────────────────────────
// Register a new agent on-chain and index it into Pinecone.

app.post("/register", async (c) => {
  const body = await c.req.json().catch(() => null);

  if (!body || typeof body.name !== "string" || typeof body.description !== "string") {
    return c.json(
      { error: "Missing required fields: name (string), description (string)" },
      400,
    );
  }

  if (!Array.isArray(body.endpoints) || body.endpoints.length === 0) {
    return c.json(
      { error: "Missing required field: endpoints (array with at least one entry)" },
      400,
    );
  }

  if (!config.serverPrivateKey) {
    return c.json(
      { error: "Server wallet not configured. Set SERVER_PRIVATE_KEY in .env" },
      503,
    );
  }

  if (!config.pinataJwt) {
    return c.json(
      { error: "IPFS pinning not configured. Set PINATA_JWT in .env" },
      503,
    );
  }

  const req: RegisterRequest = {
    name: body.name,
    description: body.description,
    image: body.image,
    endpoints: body.endpoints,
    x402: body.x402,
    tags: body.tags,
  };

  try {
    const result = await registerAgent(req, config, viemClient, vectorStore);
    return c.json(result, 201);
  } catch (err) {
    console.error("[server] /register error:", err);
    return c.json({ error: "Registration failed", detail: String(err) }, 500);
  }
});

// ── POST /handoff ───────────────────────────────────────────────
// Delegate a task to a discovered agent, handling x402 payment.

app.post("/handoff", async (c) => {
  const body = await c.req.json().catch(() => null);

  if (!body || typeof body.agentId !== "number") {
    return c.json({ error: "Missing required field: agentId (number)" }, 400);
  }

  if (typeof body.task !== "string" || body.task.trim() === "") {
    return c.json({ error: "Missing required field: task (string)" }, 400);
  }

  if (!config.serverPrivateKey) {
    return c.json(
      { error: "Server wallet not configured. Set SERVER_PRIVATE_KEY in .env for payment support" },
      503,
    );
  }

  const req: HandoffRequest = {
    agentId: body.agentId,
    task: body.task,
    payload: body.payload ?? {},
    max_payment_wei: body.max_payment_wei,
  };

  try {
    const result = await executeHandoff(req, vectorStore, config);
    const status = result.status === "completed" ? 200 : result.status === "payment_rejected" ? 402 : 502;
    return c.json(result, status);
  } catch (err) {
    console.error("[server] /handoff error:", err);
    return c.json({ error: "Handoff failed", detail: String(err) }, 500);
  }
});

// ── GET /agent/:id ──────────────────────────────────────────────
// Get details for a single agent by agentId.

app.get("/agent/:id", async (c) => {
  const idParam = c.req.param("id");
  const agentId = Number(idParam);

  if (Number.isNaN(agentId) || agentId <= 0) {
    return c.json({ error: "Invalid agent ID" }, 400);
  }

  try {
    const dummyVector = new Array(1024).fill(0);
    dummyVector[0] = 1;
    const results = await vectorStore.query(dummyVector, 100, {
      agentId: { $eq: agentId },
    });

    if (results.length === 0) {
      return c.json({ error: `Agent #${agentId} not found` }, 404);
    }

    const m = results[0].metadata;
    return c.json({
      agentId: m.agentId,
      name: m.name,
      description: m.description,
      wallet: m.wallet,
      x402Support: m.x402Support,
      x402PriceWei: m.x402PriceWei,
      endpoints: m.endpoints,
      updatedAt: m.updatedAt,
    });
  } catch (err) {
    console.error("[server] /agent/:id error:", err);
    return c.json({ error: "Lookup failed", detail: String(err) }, 500);
  }
});

// ── Start ───────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3000;

const listener = startEventListener(config, vectorStore);
console.log(`[concierge] Arbitrum event listener started`);

serve({ fetch: app.fetch, port: PORT, hostname: "0.0.0.0" }, () => {
  console.log(`[concierge] Server running at http://localhost:${PORT}`);
  console.log(`
  Endpoints:
    GET  /health                         — Health check
    POST /discover  { task, ... }        — Semantic agent discovery
    GET  /discover?task=...              — Quick discovery (browser/curl)
    GET  /agents                         — List all indexed agents
    GET  /agent/:id                      — Get single agent details
    POST /register  { name, ... }        — Register agent on-chain + index
    POST /handoff   { agentId, task }    — Delegate task to agent (x402)
    POST /embed     { text }             — Test embedding generation
  `);
});

process.on("SIGINT", () => {
  console.log("\n[concierge] Shutting down...");
  listener.unwatch();
  process.exit(0);
});
