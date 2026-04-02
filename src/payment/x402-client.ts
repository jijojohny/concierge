import {
  type Account,
  type Chain,
  type PublicClient,
  type Transport,
  type WalletClient,
  encodeFunctionData,
  parseAbi,
} from "viem";
import type { ConciergeConfig } from "../config.js";
import { getWalletClient, getPublicClientForWallet } from "./wallet.js";

export interface PaymentRequirements {
  amount: string;
  token: string;
  recipient: string;
  chainId?: number;
  description?: string;
}

export interface X402Result<T = unknown> {
  response: T;
  payment: {
    amountWei: string;
    txHash: string;
    token: string;
    recipient: string;
  } | null;
}

function parsePaymentRequired(header: string): PaymentRequirements {
  try {
    const decoded = JSON.parse(
      Buffer.from(header, "base64").toString("utf-8"),
    );
    return {
      amount: decoded.amount ?? decoded.maxAmountRequired ?? "0",
      token: decoded.token ?? decoded.asset ?? "ETH",
      recipient: decoded.recipient ?? decoded.payTo ?? "",
      chainId: decoded.chainId,
      description: decoded.description,
    };
  } catch {
    return parsePaymentRequiredPlain(header);
  }
}

function parsePaymentRequiredPlain(header: string): PaymentRequirements {
  const parts = header.split(";").map((p) => p.trim());
  const kv: Record<string, string> = {};
  for (const part of parts) {
    const [key, ...rest] = part.split("=");
    if (key && rest.length > 0) {
      kv[key.trim().toLowerCase()] = rest.join("=").trim();
    }
  }
  return {
    amount: kv["amount"] ?? "0",
    token: kv["token"] ?? "ETH",
    recipient: kv["recipient"] ?? kv["address"] ?? "",
  };
}

async function executePayment(
  requirements: PaymentRequirements,
  walletClient: WalletClient<Transport, Chain, Account>,
  publicClient: PublicClient,
  maxPaymentWei: bigint | null,
): Promise<string> {
  const amount = BigInt(requirements.amount);

  if (maxPaymentWei !== null && amount > maxPaymentWei) {
    throw new Error(
      `Payment amount ${amount} exceeds maximum allowed ${maxPaymentWei}`,
    );
  }

  const isNativeETH =
    requirements.token === "ETH" ||
    requirements.token === "0x0000000000000000000000000000000000000000" ||
    requirements.token === "";

  let txHash: string;

  if (isNativeETH) {
    txHash = await walletClient.sendTransaction({
      to: requirements.recipient as `0x${string}`,
      value: amount,
    });
  } else {
    const erc20Abi = parseAbi([
      "function transfer(address to, uint256 amount) returns (bool)",
    ]);
    txHash = await walletClient.writeContract({
      address: requirements.token as `0x${string}`,
      abi: erc20Abi,
      functionName: "transfer",
      args: [requirements.recipient as `0x${string}`, amount],
    });
  }

  await publicClient.waitForTransactionReceipt({ hash: txHash as `0x${string}` });

  return txHash;
}

export async function x402Fetch<T = unknown>(
  url: string,
  options: RequestInit,
  config: ConciergeConfig,
  maxPaymentWei: bigint | null = null,
): Promise<X402Result<T>> {
  const initialResponse = await fetch(url, options);

  if (initialResponse.status !== 402) {
    const body = await initialResponse.json().catch(() => initialResponse.text());
    return {
      response: body as T,
      payment: null,
    };
  }

  const paymentHeader =
    initialResponse.headers.get("x-payment-required") ??
    initialResponse.headers.get("payment-required") ??
    "";

  if (!paymentHeader) {
    throw new Error(
      "Agent returned 402 but no payment requirements header found",
    );
  }

  const requirements = parsePaymentRequired(paymentHeader);

  if (!requirements.recipient) {
    throw new Error("Payment requirements missing recipient address");
  }

  const walletClient = getWalletClient(config);
  const publicClient = getPublicClientForWallet(config);

  const txHash = await executePayment(
    requirements,
    walletClient,
    publicClient,
    maxPaymentWei,
  );

  const paymentProof = Buffer.from(
    JSON.stringify({ txHash, payer: walletClient.account.address }),
  ).toString("base64");

  const retryHeaders = new Headers(options.headers);
  retryHeaders.set("X-PAYMENT", paymentProof);
  retryHeaders.set("X-PAYMENT-TX", txHash);

  const retryResponse = await fetch(url, {
    ...options,
    headers: retryHeaders,
  });

  if (!retryResponse.ok) {
    throw new Error(
      `Agent rejected payment proof: ${retryResponse.status} ${await retryResponse.text()}`,
    );
  }

  const body = await retryResponse
    .json()
    .catch(() => retryResponse.text());

  return {
    response: body as T,
    payment: {
      amountWei: requirements.amount,
      txHash,
      token: requirements.token || "ETH",
      recipient: requirements.recipient,
    },
  };
}
