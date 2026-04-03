export type AgentCategory =
  | "security"
  | "defi"
  | "translation"
  | "data"
  | "infrastructure"
  | "nft"
  | "governance"
  | "general";

interface CategoryRule {
  category: AgentCategory;
  keywords: string[];
}

const TAXONOMY: CategoryRule[] = [
  {
    category: "security",
    keywords: [
      "audit", "security", "vulnerability", "exploit", "pen test",
      "penetration", "reentrancy", "re-entrancy", "fuzzing", "formal verification",
      "stylus guard", "bug bounty", "threat", "firewall", "malware",
    ],
  },
  {
    category: "defi",
    keywords: [
      "defi", "swap", "liquidity", "lending", "borrowing", "yield",
      "amm", "dex", "gmx", "aave", "uniswap", "curve", "compound",
      "staking", "farming", "vault", "hedge", "arbitrage", "flash loan",
      "perpetual", "option", "derivative",
    ],
  },
  {
    category: "translation",
    keywords: [
      "translat", "locali", "language", "i18n", "l10n", "multilingual",
      "interpret", "subtitle", "caption",
    ],
  },
  {
    category: "data",
    keywords: [
      "data", "analytics", "index", "oracle", "subgraph", "query",
      "dashboard", "reporting", "visualization", "aggregat", "etl",
      "scraping", "crawler", "machine learning", "ml", "ai model",
    ],
  },
  {
    category: "infrastructure",
    keywords: [
      "infra", "rpc", "node", "relay", "bridge", "deploy", "devops",
      "monitoring", "uptime", "hosting", "cloud", "ipfs", "storage",
      "cdn", "load balanc", "ci/cd", "tooling",
    ],
  },
  {
    category: "nft",
    keywords: [
      "nft", "collectible", "mint", "metadata", "erc-721", "erc721",
      "erc-1155", "erc1155", "marketplace", "art", "generative",
      "pfp", "token bound",
    ],
  },
  {
    category: "governance",
    keywords: [
      "governance", "dao", "voting", "proposal", "multisig", "timelock",
      "treasury", "delegation", "snapshot", "tally", "council",
    ],
  },
];

export function classifyAgent(
  name: string,
  description: string,
): { category: AgentCategory; tags: string[] } {
  const text = `${name} ${description}`.toLowerCase();
  const matchedTags: string[] = [];
  let bestCategory: AgentCategory = "general";
  let bestScore = 0;

  for (const rule of TAXONOMY) {
    let score = 0;
    for (const keyword of rule.keywords) {
      if (text.includes(keyword)) {
        score++;
        if (!matchedTags.includes(keyword)) {
          matchedTags.push(keyword);
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  return { category: bestCategory, tags: matchedTags };
}

export function getAllCategories(): AgentCategory[] {
  return [...TAXONOMY.map((r) => r.category), "general"];
}
