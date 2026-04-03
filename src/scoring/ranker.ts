import type { ConciergeConfig } from "../config.js";
import type { DiscoveredAgent } from "../types/discovery-result.js";
import type { AgentVectorMetadata } from "../types/pinecone-metadata.js";
import {
  normalizePriceForScoring,
  parseAgentPrice,
  type ParsedPrice,
} from "./price-parser.js";

export interface RankerCandidate {
  metadata: AgentVectorMetadata;
  similarityScore: number;
  reputationScore: number;
}

export function rankCandidates(
  candidates: RankerCandidate[],
  config: ConciergeConfig,
  topN: number,
): DiscoveredAgent[] {
  const { weightSemantic: w1, weightReputation: w2, weightPrice: w3 } = config;

  const prices: (ParsedPrice | null)[] = candidates.map((c) =>
    parseAgentPrice(c.metadata),
  );

  const maxPriceWei = prices.reduce((max, p) => {
    if (!p) return max;
    return p.priceWei > max ? p.priceWei : max;
  }, 0n);

  const scored = candidates.map((candidate, i) => {
    const isOffline = candidate.metadata.healthStatus === "offline";

    const semanticNorm = candidate.similarityScore * 100;
    const reputationNorm = candidate.reputationScore;
    const priceNorm = normalizePriceForScoring(prices[i], maxPriceWei);

    const compositeScore = isOffline
      ? 0
      : w1 * semanticNorm + w2 * reputationNorm - w3 * priceNorm;

    const primaryEndpoint =
      candidate.metadata.endpoints[0] ?? "";

    return {
      agentId: candidate.metadata.agentId,
      name: candidate.metadata.name,
      description: candidate.metadata.description,
      wallet: candidate.metadata.wallet,
      reputationScore: reputationNorm,
      relevanceScore: Math.round(semanticNorm * 100) / 100,
      compositeScore: Math.round(compositeScore * 100) / 100,
      priceWei: candidate.metadata.x402PriceWei,
      endpoint: primaryEndpoint,
      x402Supported: candidate.metadata.x402Support,
      category: candidate.metadata.category ?? "general",
      tags: candidate.metadata.tags ?? [],
      healthStatus: candidate.metadata.healthStatus ?? "unknown",
      uptimePercent: candidate.metadata.uptimePercent ?? 0,
    } satisfies DiscoveredAgent;
  });

  scored.sort((a, b) => b.compositeScore - a.compositeScore);

  return scored.slice(0, topN);
}
