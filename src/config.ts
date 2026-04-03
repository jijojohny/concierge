import { type Address, type Hex } from "viem";

export interface ConciergeConfig {
  arbitrumRpcUrl: string;
  veniceApiKey: string;
  veniceEmbeddingModel: string;
  pineconeApiKey: string;
  pineconeIndex: string;
  pineconeCloud: string;
  pineconeRegion: string;
  weightSemantic: number;
  weightReputation: number;
  weightPrice: number;
  identityRegistry: Address;
  reputationRegistry: Address;
  serverPrivateKey: Hex | null;
  pinataJwt: string | null;
  bulkSyncOnStartup: boolean;
  bulkSyncConcurrency: number;
  healthCheckEnabled: boolean;
  healthCheckIntervalMs: number;
}

const DEFAULTS = {
  veniceEmbeddingModel: "text-embedding-004",
  pineconeIndex: "arbitrum-agents",
  pineconeCloud: "aws",
  pineconeRegion: "us-east-1",
  weightSemantic: 0.5,
  weightReputation: 0.35,
  weightPrice: 0.15,
  identityRegistry:
    "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432" as Address,
  reputationRegistry:
    "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63" as Address,
} as const;

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function optionalEnv(key: string, fallback: string): string {
  return process.env[key] || fallback;
}

function optionalFloat(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = parseFloat(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid float for environment variable ${key}: ${raw}`);
  }
  return parsed;
}

export function loadConfig(): ConciergeConfig {
  return {
    arbitrumRpcUrl: requireEnv("ARBITRUM_RPC_URL"),
    veniceApiKey: requireEnv("VENICE_API_KEY"),
    veniceEmbeddingModel: optionalEnv(
      "VENICE_EMBEDDING_MODEL",
      DEFAULTS.veniceEmbeddingModel,
    ),
    pineconeApiKey: requireEnv("PINECONE_API_KEY"),
    pineconeIndex: optionalEnv("PINECONE_INDEX", DEFAULTS.pineconeIndex),
    pineconeCloud: optionalEnv("PINECONE_CLOUD", DEFAULTS.pineconeCloud),
    pineconeRegion: optionalEnv("PINECONE_REGION", DEFAULTS.pineconeRegion),
    weightSemantic: optionalFloat(
      "WEIGHT_SEMANTIC",
      DEFAULTS.weightSemantic,
    ),
    weightReputation: optionalFloat(
      "WEIGHT_REPUTATION",
      DEFAULTS.weightReputation,
    ),
    weightPrice: optionalFloat("WEIGHT_PRICE", DEFAULTS.weightPrice),
    identityRegistry: (optionalEnv(
      "IDENTITY_REGISTRY",
      DEFAULTS.identityRegistry,
    ) as Address),
    reputationRegistry: (optionalEnv(
      "REPUTATION_REGISTRY",
      DEFAULTS.reputationRegistry,
    ) as Address),
    serverPrivateKey: (process.env.SERVER_PRIVATE_KEY as Hex) || null,
    pinataJwt: process.env.PINATA_JWT || null,
    bulkSyncOnStartup: process.env.BULK_SYNC_ON_STARTUP !== "false",
    bulkSyncConcurrency: Number(process.env.BULK_SYNC_CONCURRENCY) || 10,
    healthCheckEnabled: process.env.HEALTH_CHECK_ENABLED !== "false",
    healthCheckIntervalMs:
      Number(process.env.HEALTH_CHECK_INTERVAL_MS) || 300_000,
  };
}
