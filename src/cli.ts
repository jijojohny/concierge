/**
 * Standalone CLI for testing the Concierge pipeline without OpenClaw.
 *
 * Usage:
 *   npx tsx src/cli.ts seed              — Index a few sample agents into Pinecone
 *   npx tsx src/cli.ts search "query"    — Run a semantic discovery search
 *   npx tsx src/cli.ts embed "text"      — Test Venice AI embedding generation
 *   npx tsx src/cli.ts agents            — List agents currently in Pinecone
 */

import "dotenv/config";
import { loadConfig } from "./config.js";
import { generateEmbedding } from "./indexer/embedder.js";
import { createVectorStore } from "./indexer/vector-store.js";
import { rankCandidates } from "./scoring/ranker.js";
import type { AgentVectorMetadata } from "./types/pinecone-metadata.js";

const config = loadConfig();
const vectorStore = createVectorStore(config);

const SAMPLE_AGENTS: { name: string; description: string; wallet: string; x402PriceWei: string | null }[] = [
  {
    name: "StylusGuard",
    description: "Rust Stylus Security Auditor specializing in re-entrancy detection, overflow checks, and gas optimization for Arbitrum Stylus smart contracts",
    wallet: "0x1111111111111111111111111111111111111111",
    x402PriceWei: "2000000000000000",
  },
  {
    name: "DeFi Strategist",
    description: "GMX V2 hedging expert and DeFi portfolio manager. Provides automated yield farming strategies, liquidity provision analysis, and risk assessment on Arbitrum",
    wallet: "0x2222222222222222222222222222222222222222",
    x402PriceWei: "5000000000000000",
  },
  {
    name: "ArbTranslator",
    description: "Multilingual documentation and code comment translator. Converts technical docs between English, Chinese, Spanish, and Japanese with blockchain-specific terminology",
    wallet: "0x3333333333333333333333333333333333333333",
    x402PriceWei: null,
  },
  {
    name: "GasOracle Pro",
    description: "Real-time Arbitrum gas price prediction and transaction timing optimizer. Monitors L1 batch posting costs and recommends optimal submission windows",
    wallet: "0x4444444444444444444444444444444444444444",
    x402PriceWei: "500000000000000",
  },
  {
    name: "NFT Appraiser",
    description: "On-chain NFT valuation agent using historical sales data, rarity analysis, and collection floor price trends across Arbitrum marketplaces",
    wallet: "0x5555555555555555555555555555555555555555",
    x402PriceWei: "1000000000000000",
  },
];

async function cmdSeed() {
  console.log("Seeding Pinecone with sample agents...\n");

  for (let i = 0; i < SAMPLE_AGENTS.length; i++) {
    const agent = SAMPLE_AGENTS[i];
    const agentId = i + 1;
    const corpus = `${agent.name}. ${agent.description}`;

    process.stdout.write(`  [${agentId}/${SAMPLE_AGENTS.length}] Embedding "${agent.name}"...`);
    const embedding = await generateEmbedding(corpus, config);
    process.stdout.write(` OK (${embedding.length} dims)\n`);

    process.stdout.write(`  [${agentId}/${SAMPLE_AGENTS.length}] Upserting to Pinecone...`);
    const metadata: AgentVectorMetadata = {
      agentId,
      wallet: agent.wallet,
      name: agent.name,
      description: agent.description,
      x402Support: agent.x402PriceWei !== null,
      x402PriceWei: agent.x402PriceWei,
      endpoints: [`https://${agent.name.toLowerCase().replace(/\s+/g, "")}.example.com/api`],
      updatedAt: Math.floor(Date.now() / 1000),
      category: "general",
      tags: [],
      healthStatus: "unknown",
      lastCheckedAt: 0,
      uptimePercent: 0,
    };

    await vectorStore.upsert({ id: agentId.toString(), values: embedding, metadata });
    console.log(` OK`);
  }

  console.log(`\nDone! Seeded ${SAMPLE_AGENTS.length} agents into Pinecone index "${config.pineconeIndex}".`);
}

async function cmdSearch(query: string) {
  console.log(`\nSearching for: "${query}"\n`);

  process.stdout.write("  Generating query embedding...");
  const queryEmbedding = await generateEmbedding(query, config);
  console.log(` OK (${queryEmbedding.length} dims)`);

  process.stdout.write("  Querying Pinecone (top_k=10)...");
  const results = await vectorStore.query(queryEmbedding, 10);
  console.log(` found ${results.length} candidates\n`);

  if (results.length === 0) {
    console.log("  No agents found. Run `npx tsx src/cli.ts seed` first.");
    return;
  }

  const candidates = results.map((r) => ({
    metadata: r.metadata,
    similarityScore: r.score,
    reputationScore: 70 + Math.floor(Math.random() * 30),
  }));

  const ranked = rankCandidates(candidates, config, 3);

  console.log("--- Discovery Results ---\n");
  for (const agent of ranked) {
    const priceStr = agent.priceWei
      ? `${Number(BigInt(agent.priceWei)) / 1e18} ETH`
      : "Free / Off-band";

    console.log(`  ${agent.name} (Agent #${agent.agentId})`);
    console.log(`    Score:      ${agent.compositeScore}`);
    console.log(`    Relevance:  ${agent.relevanceScore}%`);
    console.log(`    Reputation: ${agent.reputationScore}/100`);
    console.log(`    Price:      ${priceStr}`);
    console.log(`    Wallet:     ${agent.wallet}`);
    console.log(`    Endpoint:   ${agent.endpoint}`);
    console.log(`    x402:       ${agent.x402Supported ? "Yes" : "No"}`);
    console.log();
  }
}

async function cmdEmbed(text: string) {
  console.log(`\nEmbedding: "${text}"\n`);
  const embedding = await generateEmbedding(text, config);
  console.log(`  Dimensions: ${embedding.length}`);
  console.log(`  First 5:    [${embedding.slice(0, 5).map((v) => v.toFixed(6)).join(", ")}]`);
  console.log(`  Last 5:     [${embedding.slice(-5).map((v) => v.toFixed(6)).join(", ")}]`);
  console.log(`  Norm:       ${Math.sqrt(embedding.reduce((s, v) => s + v * v, 0)).toFixed(6)}`);
}

async function cmdAgents() {
  console.log("\nQuerying Pinecone for all indexed agents...\n");

  const zeroVector = new Array(1536).fill(0);
  zeroVector[0] = 1;
  const results = await vectorStore.query(zeroVector, 50);

  if (results.length === 0) {
    console.log("  No agents found. Run `npx tsx src/cli.ts seed` first.");
    return;
  }

  console.log(`  Found ${results.length} agents:\n`);
  for (const r of results) {
    const m = r.metadata;
    console.log(`  #${m.agentId} ${m.name} — ${m.description.slice(0, 80)}...`);
  }
}

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case "seed":
    cmdSeed().catch(console.error);
    break;
  case "search":
    if (!args[0]) {
      console.error('Usage: npx tsx src/cli.ts search "your query here"');
      process.exit(1);
    }
    cmdSearch(args.join(" ")).catch(console.error);
    break;
  case "embed":
    if (!args[0]) {
      console.error('Usage: npx tsx src/cli.ts embed "text to embed"');
      process.exit(1);
    }
    cmdEmbed(args.join(" ")).catch(console.error);
    break;
  case "agents":
    cmdAgents().catch(console.error);
    break;
  default:
    console.log(`
Concierge CLI — Test the discovery pipeline without OpenClaw

Commands:
  npx tsx src/cli.ts seed              Seed Pinecone with 5 sample agents
  npx tsx src/cli.ts search "query"    Run a semantic agent discovery search
  npx tsx src/cli.ts embed "text"      Test Venice AI embedding generation
  npx tsx src/cli.ts agents            List all indexed agents in Pinecone
`);
}
