import type { AgentVectorMetadata } from "../types/pinecone-metadata.js";

export interface ParsedPrice {
  priceWei: bigint;
  priceEth: number;
}

const WEI_PER_ETH = 10n ** 18n;

export function parseAgentPrice(
  metadata: AgentVectorMetadata,
): ParsedPrice | null {
  if (!metadata.x402Support) return null;
  if (!metadata.x402PriceWei) return null;

  try {
    const priceWei = BigInt(metadata.x402PriceWei);
    const priceEth = Number(priceWei) / Number(WEI_PER_ETH);
    return { priceWei, priceEth };
  } catch {
    console.warn(
      `[price-parser] Invalid price for agent #${metadata.agentId}: ${metadata.x402PriceWei}`,
    );
    return null;
  }
}

export function normalizePriceForScoring(
  price: ParsedPrice | null,
  maxPriceWei: bigint,
): number {
  if (!price) return 0;
  if (maxPriceWei === 0n) return 0;

  const ratio = Number(price.priceWei) / Number(maxPriceWei);
  return Math.min(100, ratio * 100);
}
