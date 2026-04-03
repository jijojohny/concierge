import type { PublicClient } from "viem";
import { identityRegistryAbi } from "../abi/identity-registry.js";
import type { ConciergeConfig } from "../config.js";
import type { AgentCard } from "../types/agent-card.js";
import { buildTextCorpus } from "../types/agent-card.js";
import { uploadToIPFS } from "./ipfs-uploader.js";
import { getWalletClient, getWalletAddress } from "../payment/wallet.js";
import { generateEmbedding } from "../indexer/embedder.js";
import type { VectorStore } from "../indexer/vector-store.js";
import type { AgentVectorMetadata } from "../types/pinecone-metadata.js";
import { classifyAgent } from "../indexer/category-classifier.js";

export interface RegisterRequest {
  name: string;
  description: string;
  image?: string;
  endpoints: {
    type: string;
    url: string;
    description?: string;
  }[];
  x402?: {
    enabled: boolean;
    priceWei?: string;
  };
  tags?: string[];
}

export interface RegisterResult {
  agentId: number;
  agentURI: string;
  txHash: string;
  wallet: string;
  indexed: boolean;
}

function buildAgentCard(req: RegisterRequest): AgentCard {
  return {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: req.name,
    description: req.description,
    image: req.image,
    endpoints: req.endpoints.map((ep) => ({
      type: ep.type,
      url: ep.url,
      description: ep.description,
      x402: req.x402
        ? {
            enabled: req.x402.enabled,
            priceWei: req.x402.priceWei,
          }
        : undefined,
    })),
    tags: req.tags,
  };
}

export async function registerAgent(
  req: RegisterRequest,
  config: ConciergeConfig,
  publicClient: PublicClient,
  vectorStore: VectorStore,
): Promise<RegisterResult> {
  const card = buildAgentCard(req);

  const agentURI = await uploadToIPFS(
    card as unknown as Record<string, unknown>,
    config,
  );

  const walletClient = getWalletClient(config);
  const walletAddress = getWalletAddress(config);

  const txHash = await walletClient.writeContract({
    address: config.identityRegistry,
    abi: identityRegistryAbi,
    functionName: "register",
    args: [agentURI],
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: txHash,
  });

  let agentId = 0;
  for (const log of receipt.logs) {
    // Transfer event from ERC-721 mint: topic[0] is Transfer, topic[3] is tokenId
    if (
      log.address.toLowerCase() ===
        config.identityRegistry.toLowerCase() &&
      log.topics.length >= 4
    ) {
      agentId = Number(BigInt(log.topics[3]!));
      break;
    }
  }

  let indexed = false;
  try {
    const corpus = buildTextCorpus(card);
    const embedding = await generateEmbedding(corpus, config);

    const x402Endpoint = card.endpoints.find((e) => e.x402?.enabled);
    const { category, tags } = classifyAgent(card.name, card.description);
    const metadata: AgentVectorMetadata = {
      agentId,
      wallet: walletAddress,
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
    };

    await vectorStore.upsert({
      id: agentId.toString(),
      values: embedding,
      metadata,
    });
    indexed = true;
  } catch (err) {
    console.error(
      `[register] On-chain registration succeeded but indexing failed:`,
      err,
    );
  }

  return {
    agentId,
    agentURI,
    txHash,
    wallet: walletAddress,
    indexed,
  };
}
