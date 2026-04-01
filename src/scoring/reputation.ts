import { type PublicClient } from "viem";
import { reputationRegistryAbi } from "../abi/reputation-registry.js";
import type { ConciergeConfig } from "../config.js";

interface CacheEntry {
  score: number;
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<number, CacheEntry>();

interface FeedbackEvent {
  value: bigint;
  valueDecimals: number;
  blockNumber: bigint;
}

function computeScore(feedbacks: FeedbackEvent[], latestBlock: bigint): number {
  if (feedbacks.length === 0) return 0;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const fb of feedbacks) {
    const rawValue =
      Number(fb.value) / Math.pow(10, fb.valueDecimals);
    const normalizedValue = Math.max(-100, Math.min(100, rawValue));

    const age = Number(latestBlock - fb.blockNumber);
    const recencyWeight = 1 / (1 + age / 100_000);

    weightedSum += normalizedValue * recencyWeight;
    totalWeight += recencyWeight;
  }

  const avgWeighted = totalWeight > 0 ? weightedSum / totalWeight : 0;

  const volumeBoost = Math.min(1, feedbacks.length / 20);

  const rawScore = (avgWeighted + 100) / 2;
  const finalScore = rawScore * (0.5 + 0.5 * volumeBoost);

  return Math.round(Math.max(0, Math.min(100, finalScore)));
}

export async function getReputationScore(
  agentId: number,
  client: PublicClient,
  config: ConciergeConfig,
): Promise<number> {
  const now = Date.now();
  const cached = cache.get(agentId);
  if (cached && cached.expiresAt > now) {
    return cached.score;
  }

  try {
    const logs = await client.getContractEvents({
      address: config.reputationRegistry,
      abi: reputationRegistryAbi,
      eventName: "FeedbackGiven",
      args: { agentId: BigInt(agentId) },
    });

    const feedbacks: FeedbackEvent[] = logs.map((log) => ({
      value: log.args.value!,
      valueDecimals: log.args.valueDecimals!,
      blockNumber: log.blockNumber,
    }));

    const latestBlock = await client.getBlockNumber();
    const score = computeScore(feedbacks, latestBlock);

    cache.set(agentId, { score, expiresAt: now + CACHE_TTL_MS });

    return score;
  } catch (err) {
    console.error(
      `[reputation] Failed to fetch reputation for agent #${agentId}:`,
      err,
    );
    return 0;
  }
}

export function clearReputationCache(): void {
  cache.clear();
}
