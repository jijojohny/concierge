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
  category: string;
  tags: string[];
  healthStatus: string;
  uptimePercent: number;
}

export interface DiscoveryResult {
  agents: DiscoveredAgent[];
  query: string;
  totalCandidatesScanned: number;
}
