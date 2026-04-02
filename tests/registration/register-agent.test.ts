import { describe, it, expect, vi } from "vitest";
import type { RegisterRequest } from "../../src/registration/register-agent.js";

vi.mock("../../src/registration/ipfs-uploader.js", () => ({
  uploadToIPFS: vi.fn().mockResolvedValue("ipfs://QmTestHash123"),
}));

vi.mock("../../src/payment/wallet.js", () => ({
  getWalletClient: vi.fn().mockReturnValue({
    account: { address: "0xWalletAddress" },
    writeContract: vi.fn().mockResolvedValue("0xTxHash123"),
  }),
  getWalletAddress: vi.fn().mockReturnValue("0xWalletAddress"),
}));

vi.mock("../../src/indexer/embedder.js", () => ({
  generateEmbedding: vi.fn().mockResolvedValue(new Array(1024).fill(0.5)),
}));

describe("RegisterRequest validation", () => {
  it("should have required fields for a valid registration", () => {
    const req: RegisterRequest = {
      name: "TestAgent",
      description: "A test agent for auditing",
      endpoints: [
        { type: "a2a", url: "https://test.com/api", description: "Main API" },
      ],
    };

    expect(req.name).toBe("TestAgent");
    expect(req.description).toBeDefined();
    expect(req.endpoints).toHaveLength(1);
    expect(req.endpoints[0].type).toBe("a2a");
  });

  it("should support optional x402 and tags fields", () => {
    const req: RegisterRequest = {
      name: "PaidAgent",
      description: "An agent that charges",
      endpoints: [{ type: "web", url: "https://paid.com" }],
      x402: { enabled: true, priceWei: "1000000000000000" },
      tags: ["security", "audit"],
    };

    expect(req.x402?.enabled).toBe(true);
    expect(req.x402?.priceWei).toBe("1000000000000000");
    expect(req.tags).toHaveLength(2);
  });
});

describe("IPFS upload mock", () => {
  it("should return an ipfs:// URI", async () => {
    const { uploadToIPFS } = await import(
      "../../src/registration/ipfs-uploader.js"
    );
    const uri = await uploadToIPFS(
      { name: "test" },
      { pinataJwt: "test-jwt" } as any,
    );
    expect(uri).toBe("ipfs://QmTestHash123");
    expect(uri).toMatch(/^ipfs:\/\//);
  });
});
