import { describe, it, expect } from "vitest";
import {
  classifyAgent,
  getAllCategories,
} from "../../src/indexer/category-classifier.js";

describe("category-classifier", () => {
  it("should classify a security agent", () => {
    const result = classifyAgent(
      "StylusGuard",
      "A smart contract audit tool for re-entrancy vulnerability detection",
    );
    expect(result.category).toBe("security");
    expect(result.tags).toContain("audit");
  });

  it("should classify a DeFi agent", () => {
    const result = classifyAgent(
      "YieldBot",
      "Automated yield farming and liquidity provision on Uniswap and Aave",
    );
    expect(result.category).toBe("defi");
    expect(result.tags.length).toBeGreaterThan(0);
  });

  it("should classify a translation agent", () => {
    const result = classifyAgent(
      "TranslateAI",
      "Multilingual translation service with localization support",
    );
    expect(result.category).toBe("translation");
  });

  it("should classify a data agent", () => {
    const result = classifyAgent(
      "DataOracle",
      "On-chain data analytics and subgraph indexing service",
    );
    expect(result.category).toBe("data");
  });

  it("should classify an infrastructure agent", () => {
    const result = classifyAgent(
      "NodeRunner",
      "RPC node hosting and IPFS storage infrastructure",
    );
    expect(result.category).toBe("infrastructure");
  });

  it("should classify an NFT agent", () => {
    const result = classifyAgent(
      "MintMaster",
      "ERC-721 NFT minting and marketplace integration",
    );
    expect(result.category).toBe("nft");
  });

  it("should classify a governance agent", () => {
    const result = classifyAgent(
      "DAOHelper",
      "DAO governance proposal creation and voting delegation",
    );
    expect(result.category).toBe("governance");
  });

  it("should fall back to general for unknown agents", () => {
    const result = classifyAgent(
      "RandomBot",
      "A bot that does random unclassifiable things",
    );
    expect(result.category).toBe("general");
    expect(result.tags).toHaveLength(0);
  });

  it("should return tags matching keywords found", () => {
    const result = classifyAgent(
      "AuditPro",
      "Smart contract security audit with fuzzing and formal verification",
    );
    expect(result.tags).toContain("audit");
    expect(result.tags).toContain("security");
    expect(result.tags).toContain("fuzzing");
    expect(result.tags).toContain("formal verification");
  });

  it("getAllCategories should include all categories", () => {
    const cats = getAllCategories();
    expect(cats).toContain("security");
    expect(cats).toContain("defi");
    expect(cats).toContain("translation");
    expect(cats).toContain("data");
    expect(cats).toContain("infrastructure");
    expect(cats).toContain("nft");
    expect(cats).toContain("governance");
    expect(cats).toContain("general");
  });
});
