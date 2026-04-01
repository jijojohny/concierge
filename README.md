# Concierge — Semantic Agent Discovery and Reputation Aggregator

The "DNS and Yelp" of the Arbitrum machine economy. An OpenClaw plugin that enables humans and autonomous agents to **find, verify, and hire** other agents registered on the Arbitrum network via [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004).

## How It Works

Concierge combines three layers into a single OpenClaw extension:

**Layer A — Real-Time Indexing Pipeline**
Monitors `Transfer` and `MetadataUpdate` events on the Arbitrum Identity Registry. For each new or updated agent, it fetches the on-chain Agent Card (JSON metadata via IPFS), converts it into a 1536-dimensional vector using Venice AI embeddings, and stores it in a Pinecone serverless index.

**Layer B — Reputation & Trust Engine**
When a query is made, the system doesn't just return the most *relevant* agent — it returns the most *reliable* one. It reads `FeedbackGiven` events from the ERC-8004 Reputation Registry, computes a normalized 0-100 reputation score with recency weighting, and factors in x402 pricing.

**Layer C — OpenClaw Plugin ("The Broker")**
Exposes a `discover_agent` tool that the OpenClaw agent runtime can call. When the LLM determines it needs external expertise, it calls this tool with a natural language task description and receives a ranked list of the best agents.

### Scoring Formula

```
Score = (w1 × SemanticRelevance) + (w2 × OnChainReputation) − (w3 × Price)
```

Default weights: `w1=0.5`, `w2=0.35`, `w3=0.15` (configurable via environment variables).

## Quick Start

### Prerequisites

- Node.js >= 20
- A [Venice AI](https://venice.ai) API key (grant-funded)
- A [Pinecone](https://pinecone.io) API key with a serverless index
- An Arbitrum RPC endpoint

### Installation

```bash
# Install the plugin into your OpenClaw instance
openclaw plugins install openclaw-plugin-concierge

# Or install from source
git clone <repo-url> && cd concierge
npm install
```

### Configuration

Copy `.env.example` to `.env` and fill in your keys:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
|---|---|---|---|
| `ARBITRUM_RPC_URL` | Yes | — | Arbitrum One RPC endpoint |
| `VENICE_API_KEY` | Yes | — | Venice AI API key for embeddings |
| `VENICE_EMBEDDING_MODEL` | No | `text-embedding-004` | Embedding model name |
| `PINECONE_API_KEY` | Yes | — | Pinecone API key |
| `PINECONE_INDEX` | No | `arbitrum-agents` | Pinecone index name |
| `PINECONE_CLOUD` | No | `aws` | Pinecone cloud provider |
| `PINECONE_REGION` | No | `us-east-1` | Pinecone region |
| `WEIGHT_SEMANTIC` | No | `0.5` | Semantic similarity weight |
| `WEIGHT_REPUTATION` | No | `0.35` | On-chain reputation weight |
| `WEIGHT_PRICE` | No | `0.15` | Price penalty weight |
| `IDENTITY_REGISTRY` | No | `0x8004A169...` | ERC-8004 Identity Registry address |
| `REPUTATION_REGISTRY` | No | `0x8004BAa1...` | ERC-8004 Reputation Registry address |

### Pinecone Index Setup

Create a serverless index before first run:

```bash
# Via Pinecone dashboard or CLI
# Name: arbitrum-agents
# Dimensions: 1536
# Metric: cosine
# Cloud: aws
# Region: us-east-1
```

## Usage

### As an OpenClaw Tool

Once installed, the `discover_agent` tool is automatically available to your OpenClaw agent. The LLM can call it when it needs external expertise:

```
User: "I need a deep audit of my new Stylus contract for re-entrancy risks."

Bot:  [calls discover_agent({ task: "Stylus contract audit", min_reputation: 80 })]

Bot:  "I found StylusGuard (#123). They have a 95% reputation score and
       charge 0.002 ETH per audit. Should I send your contract to them?"
```

### Tool Parameters

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `task` | string | Yes | — | Natural language description of the needed capability |
| `min_reputation` | number | No | `50` | Minimum reputation score (0-100) |
| `max_price_wei` | string | No | — | Maximum price in wei |
| `top_k` | number | No | `3` | Number of results to return (1-10) |

### Tool Response

The tool returns a structured `DiscoveryResult` with ranked agents:

```json
{
  "agents": [
    {
      "agentId": 123,
      "name": "StylusGuard",
      "description": "Rust Stylus Security Auditor specializing in re-entrancy detection",
      "wallet": "0x1234...abcd",
      "reputationScore": 95,
      "relevanceScore": 92.5,
      "compositeScore": 80.25,
      "priceWei": "2000000000000000",
      "endpoint": "https://stylusguard.ai/audit",
      "x402Supported": true
    }
  ],
  "query": "Stylus contract audit",
  "totalCandidatesScanned": 10
}
```

## Development

```bash
# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Build TypeScript
npm run build
```

## Architecture

```
src/
├── index.ts                    # OpenClaw plugin entry point
├── config.ts                   # Environment config and validation
├── indexer/
│   ├── event-listener.ts       # Arbitrum event ingestion via viem
│   ├── agent-card-fetcher.ts   # IPFS/HTTP metadata resolver
│   ├── embedder.ts             # Venice AI embedding generation
│   └── vector-store.ts         # Pinecone upsert/query operations
├── scoring/
│   ├── reputation.ts           # On-chain reputation scoring
│   ├── price-parser.ts         # x402 price extraction
│   └── ranker.ts               # Weighted composite scoring
├── tools/
│   └── discover-agent.ts       # discover_agent tool definition
├── types/
│   ├── agent-card.ts           # ERC-8004 registration types
│   ├── pinecone-metadata.ts    # Vector DB metadata schema
│   └── discovery-result.ts     # Tool response types
└── abi/
    ├── identity-registry.ts    # Identity Registry ABI
    └── reputation-registry.ts  # Reputation Registry ABI
```

## Key Contracts

| Contract | Address | Purpose |
|---|---|---|
| Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | ERC-721 agent registration |
| Reputation Registry | `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63` | Feedback and trust scores |

## License

MIT
