import { describe, it, expect, vi } from "vitest";
import type { VectorStore, VectorRecord, VectorQueryResult } from "../../src/indexer/vector-store.js";
import type { AgentVectorMetadata } from "../../src/types/pinecone-metadata.js";

function createMockVectorStore(): VectorStore & {
  _records: Map<string, VectorRecord>;
} {
  const records = new Map<string, VectorRecord>();

  return {
    _records: records,

    async upsert(record: VectorRecord): Promise<void> {
      records.set(record.id, record);
    },

    async remove(id: string): Promise<void> {
      records.delete(id);
    },

    async query(
      vector: number[],
      topK: number,
    ): Promise<VectorQueryResult[]> {
      const results: VectorQueryResult[] = [];
      for (const [id, record] of records) {
        let dot = 0;
        let normA = 0;
        let normB = 0;
        for (let i = 0; i < vector.length; i++) {
          dot += vector[i] * record.values[i];
          normA += vector[i] * vector[i];
          normB += record.values[i] * record.values[i];
        }
        const sim =
          normA > 0 && normB > 0
            ? dot / (Math.sqrt(normA) * Math.sqrt(normB))
            : 0;

        results.push({ id, score: sim, metadata: record.metadata });
      }

      results.sort((a, b) => b.score - a.score);
      return results.slice(0, topK);
    },
  };
}

function makeMetadata(overrides: Partial<AgentVectorMetadata> = {}): AgentVectorMetadata {
  return {
    agentId: 1,
    wallet: "0xabc123",
    name: "TestAgent",
    description: "A test agent",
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

describe("VectorStore (mock)", () => {
  it("should upsert and query a record", async () => {
    const store = createMockVectorStore();
    const vector = [1, 0, 0];

    await store.upsert({
      id: "1",
      values: vector,
      metadata: makeMetadata({ agentId: 1, name: "Agent One" }),
    });

    const results = await store.query(vector, 5);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("1");
    expect(results[0].score).toBeCloseTo(1.0);
    expect(results[0].metadata.name).toBe("Agent One");
  });

  it("should return results sorted by similarity", async () => {
    const store = createMockVectorStore();

    await store.upsert({
      id: "1",
      values: [1, 0, 0],
      metadata: makeMetadata({ agentId: 1, name: "Exact Match" }),
    });

    await store.upsert({
      id: "2",
      values: [0.7, 0.7, 0],
      metadata: makeMetadata({ agentId: 2, name: "Partial Match" }),
    });

    await store.upsert({
      id: "3",
      values: [0, 0, 1],
      metadata: makeMetadata({ agentId: 3, name: "No Match" }),
    });

    const results = await store.query([1, 0, 0], 3);
    expect(results[0].metadata.name).toBe("Exact Match");
    expect(results[0].score).toBeGreaterThan(results[1].score);
    expect(results[1].score).toBeGreaterThan(results[2].score);
  });

  it("should respect topK limit", async () => {
    const store = createMockVectorStore();

    for (let i = 0; i < 10; i++) {
      await store.upsert({
        id: i.toString(),
        values: [Math.random(), Math.random(), Math.random()],
        metadata: makeMetadata({ agentId: i }),
      });
    }

    const results = await store.query([1, 0, 0], 3);
    expect(results).toHaveLength(3);
  });

  it("should remove a record", async () => {
    const store = createMockVectorStore();

    await store.upsert({
      id: "1",
      values: [1, 0, 0],
      metadata: makeMetadata({ agentId: 1 }),
    });

    await store.remove("1");

    const results = await store.query([1, 0, 0], 5);
    expect(results).toHaveLength(0);
  });
});
