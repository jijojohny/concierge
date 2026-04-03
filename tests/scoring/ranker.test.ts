import { describe, it, expect } from "vitest";
import { rankCandidates, type RankerCandidate } from "../../src/scoring/ranker.js";
import type { ConciergeConfig } from "../../src/config.js";
import type { AgentVectorMetadata } from "../../src/types/pinecone-metadata.js";

const mockConfig: ConciergeConfig = {
  arbitrumRpcUrl: "https://arb1.arbitrum.io/rpc",
  veniceApiKey: "test-key",
  veniceEmbeddingModel: "text-embedding-004",
  pineconeApiKey: "test-pinecone-key",
  pineconeIndex: "arbitrum-agents",
  pineconeCloud: "aws",
  pineconeRegion: "us-east-1",
  weightSemantic: 0.5,
  weightReputation: 0.35,
  weightPrice: 0.15,
  identityRegistry: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  reputationRegistry: "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63",
  serverPrivateKey: null,
  pinataJwt: null,
  bulkSyncOnStartup: false,
  bulkSyncConcurrency: 10,
  healthCheckEnabled: false,
  healthCheckIntervalMs: 300000,
};

function makeCandidate(
  overrides: Partial<AgentVectorMetadata> & {
    similarity?: number;
    reputation?: number;
  },
): RankerCandidate {
  const { similarity = 0.9, reputation = 80, ...metaOverrides } = overrides;
  return {
    metadata: {
      agentId: 1,
      wallet: "0xabc",
      name: "Agent",
      description: "Test",
      x402Support: false,
      x402PriceWei: null,
      endpoints: ["https://example.com"],
      updatedAt: 1700000000,
      category: "general",
      tags: [],
      healthStatus: "unknown",
      lastCheckedAt: 0,
      uptimePercent: 0,
      ...metaOverrides,
    },
    similarityScore: similarity,
    reputationScore: reputation,
  };
}

describe("ranker", () => {
  it("should rank by composite score (high reputation + high similarity wins)", () => {
    const candidates: RankerCandidate[] = [
      makeCandidate({ agentId: 1, name: "Low", similarity: 0.5, reputation: 30 }),
      makeCandidate({ agentId: 2, name: "High", similarity: 0.95, reputation: 95 }),
      makeCandidate({ agentId: 3, name: "Medium", similarity: 0.7, reputation: 60 }),
    ];

    const result = rankCandidates(candidates, mockConfig, 3);
    expect(result[0].name).toBe("High");
    expect(result[1].name).toBe("Medium");
    expect(result[2].name).toBe("Low");
  });

  it("should penalize expensive agents", () => {
    const cheap = makeCandidate({
      agentId: 1,
      name: "Cheap",
      similarity: 0.9,
      reputation: 80,
      x402Support: true,
      x402PriceWei: "1000000000000000", // 0.001 ETH
    });

    const expensive = makeCandidate({
      agentId: 2,
      name: "Expensive",
      similarity: 0.9,
      reputation: 80,
      x402Support: true,
      x402PriceWei: "10000000000000000", // 0.01 ETH
    });

    const result = rankCandidates([expensive, cheap], mockConfig, 2);
    expect(result[0].name).toBe("Cheap");
    expect(result[1].name).toBe("Expensive");
  });

  it("should respect topN limit", () => {
    const candidates = Array.from({ length: 10 }, (_, i) =>
      makeCandidate({ agentId: i, name: `Agent-${i}`, similarity: 0.5 + i * 0.05 }),
    );

    const result = rankCandidates(candidates, mockConfig, 3);
    expect(result).toHaveLength(3);
  });

  it("should handle empty candidates", () => {
    const result = rankCandidates([], mockConfig, 3);
    expect(result).toHaveLength(0);
  });

  it("should handle agents without x402 pricing", () => {
    const free = makeCandidate({
      agentId: 1,
      name: "Free",
      similarity: 0.8,
      reputation: 70,
    });

    const result = rankCandidates([free], mockConfig, 3);
    expect(result).toHaveLength(1);
    expect(result[0].priceWei).toBeNull();
    expect(result[0].x402Supported).toBe(false);
  });

  it("should give offline agents a score of 0", () => {
    const online = makeCandidate({
      agentId: 1,
      name: "Online",
      similarity: 0.8,
      reputation: 80,
      healthStatus: "online",
    });
    const offline = makeCandidate({
      agentId: 2,
      name: "Offline",
      similarity: 0.95,
      reputation: 95,
      healthStatus: "offline",
    });

    const result = rankCandidates([offline, online], mockConfig, 2);
    expect(result[0].name).toBe("Online");
    expect(result[1].name).toBe("Offline");
    expect(result[1].compositeScore).toBe(0);
  });

  it("should include category, tags, healthStatus, and uptimePercent", () => {
    const candidate = makeCandidate({
      agentId: 1,
      similarity: 0.9,
      reputation: 80,
      category: "security",
      tags: ["audit"],
      healthStatus: "online",
      uptimePercent: 99.5,
    });
    const result = rankCandidates([candidate], mockConfig, 1);
    expect(result[0].category).toBe("security");
    expect(result[0].tags).toEqual(["audit"]);
    expect(result[0].healthStatus).toBe("online");
    expect(result[0].uptimePercent).toBe(99.5);
  });

  it("should produce correct composite score values", () => {
    const candidate = makeCandidate({
      agentId: 1,
      similarity: 0.8,
      reputation: 60,
    });

    const result = rankCandidates([candidate], mockConfig, 1);
    // Score = 0.5 * (0.8 * 100) + 0.35 * 60 - 0.15 * 0 = 40 + 21 = 61
    expect(result[0].compositeScore).toBe(61);
  });
});
