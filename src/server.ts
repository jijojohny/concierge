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

// ── Start ───────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3000;

const listener = startEventListener(config, vectorStore);
console.log(`[concierge] Arbitrum event listener started`);

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`[concierge] Server running at http://localhost:${PORT}`);
  console.log(`
  Endpoints:
    GET  /health                         — Health check
    POST /discover  { task, ... }        — Semantic agent discovery
    GET  /discover?task=...              — Quick discovery (browser/curl)
    GET  /agents                         — List all indexed agents
    POST /embed     { text }             — Test embedding generation
  `);
});

process.on("SIGINT", () => {
  console.log("\n[concierge] Shutting down...");
  listener.unwatch();
  process.exit(0);
});
