export interface DiscoveredAgent {
  agentId: number;
  name: string;
  description: string;
  wallet: string;
  reputationScore: number;
  relevanceScore: number;
  compositeScore: number;
  priceWei: string | null;
  endpoint: string;
  x402Supported: boolean;
}

export interface DiscoveryResult {
  agents: DiscoveredAgent[];
  query: string;
  totalCandidatesScanned: number;
}
