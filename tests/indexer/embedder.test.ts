import { describe, it, expect, vi, beforeEach } from "vitest";
import { generateEmbedding, resetEmbedderClient } from "../../src/indexer/embedder.js";
import type { ConciergeConfig } from "../../src/config.js";

vi.mock("openai", () => {
  const mockCreate = vi.fn().mockResolvedValue({
    data: [{ embedding: new Array(1536).fill(0).map((_, i) => i / 1536) }],
  });

  return {
    default: vi.fn().mockImplementation(() => ({
      embeddings: { create: mockCreate },
    })),
  };
});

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

describe("embedder", () => {
  beforeEach(() => {
    resetEmbedderClient();
  });

  it("should return a 1536-dimensional vector", async () => {
    const result = await generateEmbedding("test agent description", mockConfig);
    expect(result).toHaveLength(1536);
    expect(typeof result[0]).toBe("number");
  });

  it("should return numeric values between 0 and 1", async () => {
    const result = await generateEmbedding("Stylus security auditor", mockConfig);
    for (const val of result) {
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
  });
});
