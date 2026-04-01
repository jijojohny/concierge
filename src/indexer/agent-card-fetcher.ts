import type { PublicClient } from "viem";
import { identityRegistryAbi } from "../abi/identity-registry.js";
import type { ConciergeConfig } from "../config.js";
import type { AgentCard } from "../types/agent-card.js";

const IPFS_GATEWAYS = [
  "https://ipfs.io/ipfs/",
  "https://dweb.link/ipfs/",
  "https://w3s.link/ipfs/",
];

function resolveUri(uri: string): string[] {
  if (uri.startsWith("ipfs://")) {
    const cid = uri.slice("ipfs://".length);
    return IPFS_GATEWAYS.map((gw) => `${gw}${cid}`);
  }
  if (uri.startsWith("ar://")) {
    return [`https://arweave.net/${uri.slice("ar://".length)}`];
  }
  return [uri];
}

async function fetchWithFailover(
  urls: string[],
  timeoutMs = 10_000,
): Promise<unknown> {
  let lastError: Error | undefined;

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${url}`);
      }

      return await response.json();
    } catch (err) {
      lastError = err as Error;
      continue;
    }
  }

  throw lastError ?? new Error("No URLs to fetch");
}

function isValidAgentCard(data: unknown): data is AgentCard {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  return (
    typeof obj.name === "string" &&
    typeof obj.description === "string" &&
    Array.isArray(obj.endpoints)
  );
}

export async function fetchAgentCard(
  agentId: bigint,
  client: PublicClient,
  config: ConciergeConfig,
): Promise<AgentCard | null> {
  const uri = await client.readContract({
    address: config.identityRegistry,
    abi: identityRegistryAbi,
    functionName: "tokenURI",
    args: [agentId],
  });

  if (!uri) return null;

  const urls = resolveUri(uri);
  const data = await fetchWithFailover(urls);

  if (!isValidAgentCard(data)) {
    console.warn(
      `[fetcher] Invalid agent card for agentId=${agentId}, uri=${uri}`,
    );
    return null;
  }

  return data;
}
