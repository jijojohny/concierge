import {
  createPublicClient,
  http,
  type PublicClient,
  type WatchContractEventReturnType,
  zeroAddress,
} from "viem";
import { arbitrum } from "viem/chains";
import { identityRegistryAbi } from "../abi/identity-registry.js";
import type { ConciergeConfig } from "../config.js";
import { fetchAgentCard } from "./agent-card-fetcher.js";
import { generateEmbedding } from "./embedder.js";
import { type VectorStore } from "./vector-store.js";
import { buildTextCorpus } from "../types/agent-card.js";
import { classifyAgent } from "./category-classifier.js";

export interface EventListenerHandle {
  unwatch: () => void;
  client: PublicClient;
}

export async function indexAgent(
  agentId: bigint,
  wallet: string,
  client: PublicClient,
  config: ConciergeConfig,
  vectorStore: VectorStore,
): Promise<void> {
  try {
    const card = await fetchAgentCard(agentId, client, config);
    if (!card) {
      console.warn(`[indexer] No agent card found for agentId=${agentId}`);
      return;
    }

    const corpus = buildTextCorpus(card);
    const embedding = await generateEmbedding(corpus, config);

    const x402Endpoint = card.endpoints.find((e) => e.x402?.enabled);
    const { category, tags } = classifyAgent(card.name, card.description);

    await vectorStore.upsert({
      id: agentId.toString(),
      values: embedding,
      metadata: {
        agentId: Number(agentId),
        wallet,
        name: card.name,
        description: card.description,
        x402Support: !!x402Endpoint,
        x402PriceWei: x402Endpoint?.x402?.priceWei ?? null,
        endpoints: card.endpoints.map((e) => e.url),
        updatedAt: Math.floor(Date.now() / 1000),
        category,
        tags,
        healthStatus: "unknown",
        lastCheckedAt: 0,
        uptimePercent: 0,
      },
    });

    console.log(
      `[indexer] Indexed agent #${agentId} "${card.name}" (${wallet})`,
    );
  } catch (err) {
    console.error(`[indexer] Failed to index agent #${agentId}:`, err);
  }
}

export function startEventListener(
  config: ConciergeConfig,
  vectorStore: VectorStore,
): EventListenerHandle {
  const client = createPublicClient({
    chain: arbitrum,
    transport: http(config.arbitrumRpcUrl),
  });

  const unwatchTransfer = client.watchContractEvent({
    address: config.identityRegistry,
    abi: identityRegistryAbi,
    eventName: "Transfer",
    onLogs: (logs) => {
      for (const log of logs) {
        const { from, to, tokenId } = log.args;
        if (!to || !tokenId) continue;

        if (to === zeroAddress) {
          vectorStore
            .remove(tokenId.toString())
            .catch((err) =>
              console.error(
                `[indexer] Failed to remove burned agent #${tokenId}:`,
                err,
              ),
            );
          continue;
        }

        // from === zeroAddress means a new mint; otherwise it's a transfer
        indexAgent(tokenId, to, client, config, vectorStore);
      }
    },
    onError: (error) => {
      console.error("[indexer] Transfer event watch error:", error);
    },
  });

  const unwatchMetadata = client.watchContractEvent({
    address: config.identityRegistry,
    abi: identityRegistryAbi,
    eventName: "MetadataUpdate",
    onLogs: (logs) => {
      for (const log of logs) {
        const tokenId = log.args._tokenId;
        if (!tokenId) continue;

        client
          .readContract({
            address: config.identityRegistry,
            abi: identityRegistryAbi,
            functionName: "ownerOf",
            args: [tokenId],
          })
          .then((owner) => {
            indexAgent(tokenId, owner, client, config, vectorStore);
          })
          .catch((err) => {
            console.error(
              `[indexer] Failed to re-index updated agent #${tokenId}:`,
              err,
            );
          });
      }
    },
    onError: (error) => {
      console.error("[indexer] MetadataUpdate event watch error:", error);
    },
  });

  const unwatch = () => {
    unwatchTransfer();
    unwatchMetadata();
  };

  console.log(
    `[indexer] Listening for agent events on ${config.identityRegistry}`,
  );

  return { unwatch, client };
}
