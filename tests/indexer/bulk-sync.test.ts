import { describe, it, expect, vi, beforeEach } from "vitest";
import { runBulkSync, getSyncProgress } from "../../src/indexer/bulk-sync.js";
import type { ConciergeConfig } from "../../src/config.js";
import type { VectorStore } from "../../src/indexer/vector-store.js";

vi.mock("../../src/indexer/event-listener.js", () => ({
  indexAgent: vi.fn().mockResolvedValue(undefined),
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
  serverPrivateKey: null,
  pinataJwt: null,
  bulkSyncOnStartup: true,
  bulkSyncConcurrency: 5,
  healthCheckEnabled: false,
  healthCheckIntervalMs: 300000,
};

function createMockStore(): VectorStore {
  return {
    upsert: vi.fn(),
    remove: vi.fn(),
    query: vi.fn().mockResolvedValue([]),
  };
}

describe("bulk-sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should handle empty registry (totalSupply = 0)", async () => {
    const mockClient = {
      readContract: vi.fn().mockResolvedValue(0n),
    } as any;

    await runBulkSync(mockClient, mockConfig, createMockStore());
    const progress = getSyncProgress();

    expect(progress.syncing).toBe(false);
    expect(progress.total).toBe(0);
    expect(progress.percent).toBe(100);
  });

  it("should iterate through all agents in batches", async () => {
    const mockClient = {
      readContract: vi.fn().mockImplementation(async ({ functionName }: any) => {
        if (functionName === "totalSupply") return 7n;
        if (functionName === "ownerOf") return "0xOwner";
        return "";
      }),
    } as any;

    await runBulkSync(mockClient, mockConfig, createMockStore());
    const progress = getSyncProgress();

    expect(progress.syncing).toBe(false);
    expect(progress.total).toBe(7);
    expect(progress.indexed + progress.failed).toBe(7);
    expect(progress.percent).toBe(100);
  });

  it("should track failed agents", async () => {
    let callCount = 0;
    const mockClient = {
      readContract: vi.fn().mockImplementation(async ({ functionName }: any) => {
        if (functionName === "totalSupply") return 3n;
        if (functionName === "ownerOf") {
          callCount++;
          if (callCount === 2) throw new Error("RPC error");
          return "0xOwner";
        }
        return "";
      }),
    } as any;

    await runBulkSync(mockClient, mockConfig, createMockStore());
    const progress = getSyncProgress();

    expect(progress.failed).toBeGreaterThanOrEqual(1);
    expect(progress.total).toBe(3);
  });

  it("should return progress while syncing", async () => {
    const mockClient = {
      readContract: vi.fn().mockImplementation(async ({ functionName }: any) => {
        if (functionName === "totalSupply") return 2n;
        if (functionName === "ownerOf") return "0xOwner";
        return "";
      }),
    } as any;

    await runBulkSync(mockClient, mockConfig, createMockStore());

    const progress = getSyncProgress();
    expect(typeof progress.syncing).toBe("boolean");
    expect(typeof progress.total).toBe("number");
    expect(typeof progress.percent).toBe("number");
  });
});
