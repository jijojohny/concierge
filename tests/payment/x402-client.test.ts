import { describe, it, expect, vi, afterEach } from "vitest";
import type { ConciergeConfig } from "../../src/config.js";

const mockConfig: ConciergeConfig = {
  arbitrumRpcUrl: "https://arb1.arbitrum.io/rpc",
  veniceApiKey: "test-key",
  veniceEmbeddingModel: "text-embedding-bge-m3",
  pineconeApiKey: "test-key",
  pineconeIndex: "arbitrum-agents",
  pineconeCloud: "aws",
  pineconeRegion: "us-east-1",
  weightSemantic: 0.5,
  weightReputation: 0.35,
  weightPrice: 0.15,
  identityRegistry: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  reputationRegistry: "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63",
  serverPrivateKey: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  pinataJwt: null,
  bulkSyncOnStartup: false,
  bulkSyncConcurrency: 10,
  healthCheckEnabled: false,
  healthCheckIntervalMs: 300000,
};

vi.mock("../../src/payment/wallet.js", () => ({
  getWalletClient: vi.fn().mockReturnValue({
    account: { address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" },
    sendTransaction: vi.fn().mockResolvedValue("0xPaymentTxHash"),
    writeContract: vi.fn().mockResolvedValue("0xERC20PaymentTxHash"),
  }),
  getPublicClientForWallet: vi.fn().mockReturnValue({
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: "success" }),
  }),
}));

import { x402Fetch } from "../../src/payment/x402-client.js";

const originalFetch = global.fetch;

describe("x402-client", () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("should pass through non-402 responses without payment", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      status: 200,
      json: () => Promise.resolve({ result: "success" }),
    }) as any;

    const result = await x402Fetch(
      "https://agent.example.com/api",
      { method: "POST", body: "{}" },
      mockConfig,
    );

    expect(result.payment).toBeNull();
    expect(result.response).toEqual({ result: "success" });
  });

  it("should handle 402 with ETH payment and retry", async () => {
    const paymentReqs = Buffer.from(
      JSON.stringify({
        amount: "1000000000000000",
        token: "ETH",
        recipient: "0x1234567890123456789012345678901234567890",
      }),
    ).toString("base64");

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        status: 402,
        headers: new Headers({
          "x-payment-required": paymentReqs,
        }),
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: () => Promise.resolve({ result: "paid content" }),
      }) as any;

    const result = await x402Fetch(
      "https://agent.example.com/api",
      { method: "POST", body: "{}" },
      mockConfig,
    );

    expect(result.payment).not.toBeNull();
    expect(result.payment!.token).toBe("ETH");
    expect(result.payment!.txHash).toBe("0xPaymentTxHash");
    expect(result.response).toEqual({ result: "paid content" });
  });

  it("should reject if payment exceeds max_payment_wei", async () => {
    const paymentReqs = Buffer.from(
      JSON.stringify({
        amount: "10000000000000000",
        token: "ETH",
        recipient: "0x1234567890123456789012345678901234567890",
      }),
    ).toString("base64");

    global.fetch = vi.fn().mockResolvedValueOnce({
      status: 402,
      headers: new Headers({
        "x-payment-required": paymentReqs,
      }),
    }) as any;

    await expect(
      x402Fetch(
        "https://agent.example.com/api",
        { method: "POST", body: "{}" },
        mockConfig,
        BigInt("1000000000000000"),
      ),
    ).rejects.toThrow("exceeds maximum");
  });
});
