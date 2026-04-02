import {
  createWalletClient,
  createPublicClient,
  http,
  type WalletClient,
  type PublicClient,
  type Account,
  type Chain,
  type Transport,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrum } from "viem/chains";
import type { ConciergeConfig } from "../config.js";

let walletClientInstance: WalletClient<Transport, Chain, Account> | null = null;

export function getWalletClient(
  config: ConciergeConfig,
): WalletClient<Transport, Chain, Account> {
  if (walletClientInstance) return walletClientInstance;

  if (!config.serverPrivateKey) {
    throw new Error(
      "SERVER_PRIVATE_KEY is required for on-chain transactions (registration, payments)",
    );
  }

  const account = privateKeyToAccount(config.serverPrivateKey);

  walletClientInstance = createWalletClient({
    account,
    chain: arbitrum,
    transport: http(config.arbitrumRpcUrl),
  });

  return walletClientInstance;
}

export function getWalletAddress(config: ConciergeConfig): string {
  const client = getWalletClient(config);
  return client.account.address;
}

export function getPublicClientForWallet(
  config: ConciergeConfig,
): PublicClient {
  return createPublicClient({
    chain: arbitrum,
    transport: http(config.arbitrumRpcUrl),
  });
}

export function resetWalletClient(): void {
  walletClientInstance = null;
}
