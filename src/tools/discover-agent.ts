import { Type, type Static } from "@sinclair/typebox";
import type { PublicClient } from "viem";
import type { ConciergeConfig } from "../config.js";
import { generateEmbedding } from "../indexer/embedder.js";
import type { VectorStore } from "../indexer/vector-store.js";
import { getReputationScore } from "../scoring/reputation.js";
import { parseAgentPrice } from "../scoring/price-parser.js";
import { rankCandidates, type RankerCandidate } from "../scoring/ranker.js";
import type { DiscoveryResult } from "../types/discovery-result.js";

export const DiscoverAgentParams = Type.Object({
  task: Type.String({
    description:
      "Natural language description of the capability or task you need an agent for",
  }),
  min_reputation: Type.Optional(
    Type.Number({
      description: "Minimum reputation score threshold (0-100)",
      default: 50,
      minimum: 0,
      maximum: 100,
    }),
  ),
  max_price_wei: Type.Optional(
    Type.String({
      description: "Maximum acceptable price in wei",
    }),
  ),
  top_k: Type.Optional(
    Type.Number({
      description: "Number of results to return (1-10)",
      default: 3,
      minimum: 1,
      maximum: 10,
    }),
  ),
  category: Type.Optional(
    Type.String({
      description:
        "Filter by agent category (security, defi, translation, data, infrastructure, nft, governance, general)",
    }),
  ),
  tags: Type.Optional(
    Type.Array(Type.String(), {
      description: "Filter by tags (agents must match at least one tag)",
    }),
  ),
});

export type DiscoverAgentInput = Static<typeof DiscoverAgentParams>;

const SEARCH_POOL_SIZE = 10;

export async function executeDiscoverAgent(
  params: DiscoverAgentInput,
  vectorStore: VectorStore,
  client: PublicClient,
  config: ConciergeConfig,
): Promise<DiscoveryResult> {
  const minReputation = params.min_reputation ?? 50;
  const maxPriceWei = params.max_price_wei
    ? BigInt(params.max_price_wei)
    : null;
  const topK = params.top_k ?? 3;

  const queryEmbedding = await generateEmbedding(params.task, config);

  const filter: Record<string, unknown> = {};
  if (params.category) {
    filter.category = { $eq: params.category };
  }
  if (params.tags && params.tags.length > 0) {
    filter.tags = { $in: params.tags };
  }

  const searchResults = await vectorStore.query(
    queryEmbedding,
    SEARCH_POOL_SIZE,
    Object.keys(filter).length > 0 ? filter : undefined,
  );

  const candidates: RankerCandidate[] = [];

  await Promise.all(
    searchResults.map(async (result) => {
      const reputation = await getReputationScore(
        result.metadata.agentId,
        client,
        config,
      );

      if (reputation < minReputation) return;

      if (maxPriceWei !== null) {
        const price = parseAgentPrice(result.metadata);
        if (price && price.priceWei > maxPriceWei) return;
      }

      candidates.push({
        metadata: result.metadata,
        similarityScore: result.score,
        reputationScore: reputation,
      });
    }),
  );

  const ranked = rankCandidates(candidates, config, topK);

  return {
    agents: ranked,
    query: params.task,
    totalCandidatesScanned: searchResults.length,
  };
}

export function formatDiscoveryResponse(result: DiscoveryResult): string {
  if (result.agents.length === 0) {
    return `No agents found matching "${result.query}" with the specified criteria. Try lowering the minimum reputation threshold or broadening your search terms.`;
  }

  const lines = [
    `Found ${result.agents.length} agent(s) for "${result.query}" (scanned ${result.totalCandidatesScanned} candidates):`,
    "",
  ];

  for (const agent of result.agents) {
    const priceStr = agent.priceWei
      ? `${Number(BigInt(agent.priceWei)) / 1e18} ETH`
      : "Free / Off-band";

    lines.push(
      `**${agent.name}** (Agent #${agent.agentId})`,
      `  - Score: ${agent.compositeScore} | Reputation: ${agent.reputationScore}/100 | Relevance: ${agent.relevanceScore}%`,
      `  - Price: ${priceStr}`,
      `  - Wallet: ${agent.wallet}`,
      `  - Endpoint: ${agent.endpoint}`,
      `  - x402 Payment: ${agent.x402Supported ? "Supported" : "Not supported"}`,
      "",
    );
  }

  return lines.join("\n");
}
