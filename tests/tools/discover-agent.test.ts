import { describe, it, expect, vi } from "vitest";
import {
  executeDiscoverAgent,
  formatDiscoveryResponse,
  type DiscoverAgentInput,
} from "../../src/tools/discover-agent.js";
import type { VectorStore, VectorQueryResult } from "../../src/indexer/vector-store.js";
import type { ConciergeConfig } from "../../src/config.js";
import type { AgentVectorMetadata } from "../../src/types/pinecone-metadata.js";

vi.mock("../../src/indexer/embedder.js", () => ({
  generateEmbedding: vi.fn().mockResolvedValue(new Array(1536).fill(0.5)),
}));

vi.mock("../../src/scoring/reputation.js", () => ({
  getReputationScore: vi.fn().mockImplementation(async (agentId: number) => {
    const scores: Record<number, number> = { 1: 90, 2: 40, 3: 75, 4: 95 };
    return scores[agentId] ?? 50;
  }),
}));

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

function makeMetadata(overrides: Partial<AgentVectorMetadata> = {}): AgentVectorMetadata {
  return {
    agentId: 1,
    wallet: "0xabc",
    name: "TestAgent",
    description: "Test",
    x402Support: false,
    x402PriceWei: null,
    endpoints: ["https://example.com/api"],
    updatedAt: 1700000000,
    category: "general",
    tags: [],
    healthStatus: "unknown",
    lastCheckedAt: 0,
    uptimePercent: 0,
    ...overrides,
  };
}

function createMockVectorStore(
  results: VectorQueryResult[],
): VectorStore {
  return {
    upsert: vi.fn(),
    remove: vi.fn(),
    query: vi.fn().mockResolvedValue(results),
  };
}

const mockClient = {} as any;

describe("executeDiscoverAgent", () => {
  it("should filter out agents below min_reputation", async () => {
    const store = createMockVectorStore([
      { id: "1", score: 0.95, metadata: makeMetadata({ agentId: 1, name: "HighRep" }) },
      { id: "2", score: 0.90, metadata: makeMetadata({ agentId: 2, name: "LowRep" }) },
      { id: "3", score: 0.85, metadata: makeMetadata({ agentId: 3, name: "MedRep" }) },
    ]);

    const params: DiscoverAgentInput = {
      task: "audit smart contract",
      min_reputation: 70,
    };

    const result = await executeDiscoverAgent(params, store, mockClient, mockConfig);
    const names = result.agents.map((a) => a.name);
    expect(names).toContain("HighRep");
    expect(names).toContain("MedRep");
    expect(names).not.toContain("LowRep");
  });

  it("should filter by max_price_wei", async () => {
    const store = createMockVectorStore([
      {
        id: "1",
        score: 0.9,
        metadata: makeMetadata({
          agentId: 1,
          name: "Cheap",
          x402Support: true,
          x402PriceWei: "1000000000000000",
        }),
      },
      {
        id: "4",
        score: 0.85,
        metadata: makeMetadata({
          agentId: 4,
          name: "Expensive",
          x402Support: true,
          x402PriceWei: "100000000000000000",
        }),
      },
    ]);

    const params: DiscoverAgentInput = {
      task: "deploy contract",
      min_reputation: 0,
      max_price_wei: "50000000000000000", // 0.05 ETH
    };

    const result = await executeDiscoverAgent(params, store, mockClient, mockConfig);
    const names = result.agents.map((a) => a.name);
    expect(names).toContain("Cheap");
    expect(names).not.toContain("Expensive");
  });

  it("should return empty result when no agents match", async () => {
    const store = createMockVectorStore([]);

    const params: DiscoverAgentInput = { task: "something obscure" };
    const result = await executeDiscoverAgent(params, store, mockClient, mockConfig);

    expect(result.agents).toHaveLength(0);
    expect(result.totalCandidatesScanned).toBe(0);
  });

  it("should respect top_k parameter", async () => {
    const store = createMockVectorStore(
      Array.from({ length: 5 }, (_, i) => ({
        id: (i + 1).toString(),
        score: 0.9 - i * 0.05,
        metadata: makeMetadata({ agentId: i + 1, name: `Agent${i + 1}` }),
      })),
    );

    const params: DiscoverAgentInput = {
      task: "generic task",
      min_reputation: 0,
      top_k: 2,
    };

    const result = await executeDiscoverAgent(params, store, mockClient, mockConfig);
    expect(result.agents.length).toBeLessThanOrEqual(2);
  });
});

describe("formatDiscoveryResponse", () => {
  it("should format a no-results message", () => {
    const output = formatDiscoveryResponse({
      agents: [],
      query: "quantum computing",
      totalCandidatesScanned: 5,
    });
    expect(output).toContain("No agents found");
    expect(output).toContain("quantum computing");
  });

  it("should format agents with details", () => {
    const output = formatDiscoveryResponse({
      agents: [
        {
          agentId: 42,
          name: "StylusGuard",
          description: "Auditor",
          wallet: "0xdef456",
          reputationScore: 95,
          relevanceScore: 92.5,
          compositeScore: 80.25,
          priceWei: "2000000000000000",
          endpoint: "https://stylusguard.ai/audit",
          x402Supported: true,
          category: "security",
          tags: ["audit"],
          healthStatus: "online",
          uptimePercent: 99.5,
        },
      ],
      query: "Stylus contract audit",
      totalCandidatesScanned: 10,
    });

    expect(output).toContain("StylusGuard");
    expect(output).toContain("#42");
    expect(output).toContain("95");
    expect(output).toContain("ETH");
    expect(output).toContain("Supported");
  });
});
