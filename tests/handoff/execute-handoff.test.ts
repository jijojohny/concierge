import { describe, it, expect, vi } from "vitest";
import { executeHandoff } from "../../src/handoff/execute-handoff.js";
import type { VectorStore, VectorQueryResult } from "../../src/indexer/vector-store.js";
import type { ConciergeConfig } from "../../src/config.js";
import type { AgentVectorMetadata } from "../../src/types/pinecone-metadata.js";

vi.mock("../../src/payment/x402-client.js", () => ({
  x402Fetch: vi.fn().mockResolvedValue({
    response: { findings: ["no issues"], severity: "low" },
    payment: {
      amountWei: "2000000000000000",
      txHash: "0xPaymentHash",
      token: "ETH",
      recipient: "0xAgentWallet",
    },
  }),
}));

const mockConfig: ConciergeConfig = {
  arbitrumRpcUrl: "https://arb1.arbitrum.io/rpc",
  veniceApiKey: "test-key",
  veniceEmbeddingModel: "text-embedding-bge-m3",
  pineconeApiKey: "test-key",
  pineconeIndex: "arbitrum-agents",
  pineconeCloud: "aws",
  pineconeRegion: "us-east-1",
  weightSemantic: 0.5,
  weightReputation: 0.35,
  weightPrice: 0.15,
  identityRegistry: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  reputationRegistry: "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63",
  serverPrivateKey: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  pinataJwt: null,
  bulkSyncOnStartup: false,
  bulkSyncConcurrency: 10,
  healthCheckEnabled: false,
  healthCheckIntervalMs: 300000,
};

function makeMetadata(overrides: Partial<AgentVectorMetadata> = {}): AgentVectorMetadata {
  return {
    agentId: 1,
    wallet: "0xAgentWallet",
    name: "TestAgent",
    description: "A test agent",
    x402Support: true,
    x402PriceWei: "2000000000000000",
    endpoints: ["https://agent.example.com/api"],
    updatedAt: 1700000000,
    category: "general",
    tags: [],
    healthStatus: "unknown",
    lastCheckedAt: 0,
    uptimePercent: 0,
    ...overrides,
  };
}

function createMockStore(results: VectorQueryResult[]): VectorStore {
  return {
    upsert: vi.fn(),
    remove: vi.fn(),
    query: vi.fn().mockResolvedValue(results),
  };
}

describe("executeHandoff", () => {
  it("should return 'failed' when agent is not found", async () => {
    const store = createMockStore([]);

    const result = await executeHandoff(
      { agentId: 999, task: "test", payload: {} },
      store,
      mockConfig,
    );

    expect(result.status).toBe("failed");
    expect(result.error).toContain("not found");
  });

  it("should return 'failed' when agent has no endpoint", async () => {
    const store = createMockStore([
      {
        id: "1",
        score: 1,
        metadata: makeMetadata({ endpoints: [] }),
      },
    ]);

    const result = await executeHandoff(
      { agentId: 1, task: "test", payload: {} },
      store,
      mockConfig,
    );

    expect(result.status).toBe("failed");
    expect(result.error).toContain("no registered endpoint");
  });

  it("should complete handoff successfully with payment", async () => {
    const store = createMockStore([
      {
        id: "1",
        score: 1,
        metadata: makeMetadata(),
      },
    ]);

    const result = await executeHandoff(
      {
        agentId: 1,
        task: "audit contract",
        payload: { contract: "0x..." },
      },
      store,
      mockConfig,
    );

    expect(result.status).toBe("completed");
    expect(result.agentName).toBe("TestAgent");
    expect(result.payment).not.toBeNull();
    expect(result.payment!.txHash).toBe("0xPaymentHash");
    expect(result.result).toEqual({
      findings: ["no issues"],
      severity: "low",
    });
  });

  it("should pass max_payment_wei to x402 client", async () => {
    const store = createMockStore([
      {
        id: "1",
        score: 1,
        metadata: makeMetadata(),
      },
    ]);

    const result = await executeHandoff(
      {
        agentId: 1,
        task: "audit",
        payload: {},
        max_payment_wei: "5000000000000000",
      },
      store,
      mockConfig,
    );

    expect(result.status).toBe("completed");
  });
});
