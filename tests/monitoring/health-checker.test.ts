import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  startHealthChecker,
  stopHealthChecker,
  getAgentHealth,
  getOfflineAgents,
} from "../../src/monitoring/health-checker.js";
import type { ConciergeConfig } from "../../src/config.js";
import type { VectorStore } from "../../src/indexer/vector-store.js";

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
  bulkSyncOnStartup: false,
  bulkSyncConcurrency: 10,
  healthCheckEnabled: true,
  healthCheckIntervalMs: 60000,
};

function createMockStore(): VectorStore {
  return {
    upsert: vi.fn(),
    remove: vi.fn(),
    query: vi.fn().mockResolvedValue([]),
  };
}

describe("health-checker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    stopHealthChecker();
    vi.useRealTimers();
  });

  it("should return unknown health for unchecked agents", () => {
    const health = getAgentHealth("999");
    expect(health.healthStatus).toBe("unknown");
    expect(health.uptimePercent).toBe(0);
    expect(health.lastCheckedAt).toBe(0);
  });

  it("should not start when disabled", () => {
    const disabledConfig = { ...mockConfig, healthCheckEnabled: false };
    const store = createMockStore();
    startHealthChecker(disabledConfig, store);
    expect(store.query).not.toHaveBeenCalled();
  });

  it("should start and run initial check", async () => {
    const store = createMockStore();
    startHealthChecker(mockConfig, store);

    await vi.advanceTimersByTimeAsync(100);
    expect(store.query).toHaveBeenCalled();
  });

  it("getOfflineAgents should return empty array initially", () => {
    const offline = getOfflineAgents();
    expect(offline).toEqual([]);
  });
});
