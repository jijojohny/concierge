import { type PublicClient } from "viem";
import { identityRegistryAbi } from "../abi/identity-registry.js";
import type { ConciergeConfig } from "../config.js";
import type { VectorStore } from "./vector-store.js";
import { indexAgent } from "./event-listener.js";

export interface SyncProgress {
  syncing: boolean;
  total: number;
  indexed: number;
  failed: number;
  percent: number;
}

const progress: SyncProgress = {
  syncing: false,
  total: 0,
  indexed: 0,
  failed: 0,
  percent: 0,
};

export function getSyncProgress(): SyncProgress {
  return { ...progress };
}

async function processBatch(
  ids: bigint[],
  client: PublicClient,
  config: ConciergeConfig,
  vectorStore: VectorStore,
): Promise<void> {
  await Promise.all(
    ids.map(async (agentId) => {
      try {
        const owner = await client.readContract({
          address: config.identityRegistry,
          abi: identityRegistryAbi,
          functionName: "ownerOf",
          args: [agentId],
        });

        await indexAgent(agentId, owner, client, config, vectorStore);
        progress.indexed++;
      } catch (err) {
        progress.failed++;
        console.warn(`[bulk-sync] Failed agent #${agentId}:`, err);
      }
      progress.percent = Math.round(
        ((progress.indexed + progress.failed) / progress.total) * 100,
      );
    }),
  );
}

export async function runBulkSync(
  client: PublicClient,
  config: ConciergeConfig,
  vectorStore: VectorStore,
): Promise<void> {
  progress.syncing = true;
  progress.indexed = 0;
  progress.failed = 0;
  progress.percent = 0;

  try {
    const totalSupply = await client.readContract({
      address: config.identityRegistry,
      abi: identityRegistryAbi,
      functionName: "totalSupply",
    });

    const total = Number(totalSupply);
    progress.total = total;

    if (total === 0) {
      console.log("[bulk-sync] Registry is empty, nothing to sync.");
      progress.syncing = false;
      progress.percent = 100;
      return;
    }

    console.log(
      `[bulk-sync] Starting sync of ${total} agents (concurrency: ${config.bulkSyncConcurrency})`,
    );

    for (let start = 1; start <= total; start += config.bulkSyncConcurrency) {
      const end = Math.min(start + config.bulkSyncConcurrency - 1, total);
      const batch: bigint[] = [];
      for (let id = start; id <= end; id++) {
        batch.push(BigInt(id));
      }
      await processBatch(batch, client, config, vectorStore);

      if (progress.percent % 10 === 0 || start + config.bulkSyncConcurrency > total) {
        console.log(
          `[bulk-sync] Progress: ${progress.indexed + progress.failed}/${total} (${progress.percent}%)`,
        );
      }
    }

    console.log(
      `[bulk-sync] Complete: ${progress.indexed} indexed, ${progress.failed} failed out of ${total}`,
    );
  } catch (err) {
    console.error("[bulk-sync] Fatal error:", err);
  } finally {
    progress.syncing = false;
  }
}
