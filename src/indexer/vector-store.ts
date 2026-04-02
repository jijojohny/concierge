import { Pinecone, type Index, type RecordMetadata } from "@pinecone-database/pinecone";
import type { ConciergeConfig } from "../config.js";
import type { AgentVectorMetadata } from "../types/pinecone-metadata.js";

export interface VectorRecord {
  id: string;
  values: number[];
  metadata: AgentVectorMetadata;
}

export interface VectorQueryResult {
  id: string;
  score: number;
  metadata: AgentVectorMetadata;
}

export interface VectorStore {
  upsert(record: VectorRecord): Promise<void>;
  remove(id: string): Promise<void>;
  query(
    vector: number[],
    topK: number,
    filter?: Record<string, unknown>,
  ): Promise<VectorQueryResult[]>;
}

export function createVectorStore(config: ConciergeConfig): VectorStore {
  const pinecone = new Pinecone({ apiKey: config.pineconeApiKey });
  const index: Index = pinecone.index(config.pineconeIndex);

  return {
    async upsert(record: VectorRecord): Promise<void> {
      await index.upsert({
        records: [
          {
            id: record.id,
            values: record.values,
            metadata: record.metadata as unknown as RecordMetadata,
          },
        ],
      });
    },

    async remove(id: string): Promise<void> {
      await index.deleteOne({ id });
    },

    async query(
      vector: number[],
      topK: number,
      filter?: Record<string, unknown>,
    ): Promise<VectorQueryResult[]> {
      const response = await index.query({
        vector,
        topK,
        includeMetadata: true,
        filter,
      });

      return (response.matches ?? [])
        .filter((m) => m.metadata)
        .map((m) => ({
          id: m.id,
          score: m.score ?? 0,
          metadata: m.metadata as unknown as AgentVectorMetadata,
        }));
    },
  };
}
