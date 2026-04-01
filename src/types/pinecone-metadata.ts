export interface AgentVectorMetadata {
  agentId: number;
  wallet: string;
  name: string;
  description: string;
  x402Support: boolean;
  x402PriceWei: string | null;
  endpoints: string[];
  updatedAt: number;
}
