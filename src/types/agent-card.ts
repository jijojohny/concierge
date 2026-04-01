export interface AgentEndpoint {
  type: "mcp" | "a2a" | "web" | "ens" | "did" | "email" | string;
  url: string;
  description?: string;
  x402?: {
    enabled: boolean;
    priceWei?: string;
    currency?: string;
    paymentAddress?: string;
  };
}

export interface AgentRegistration {
  registry: string;
  chainId: number;
  agentId: number;
}

export interface AgentCard {
  type: string;
  name: string;
  description: string;
  image?: string;
  endpoints: AgentEndpoint[];
  registrations?: AgentRegistration[];
  supportedTrust?: string[];
  tags?: string[];
}

export function buildTextCorpus(card: AgentCard): string {
  const parts: string[] = [card.name, card.description];

  const endpointDescriptions = card.endpoints
    .map((e) => e.description)
    .filter(Boolean);
  if (endpointDescriptions.length > 0) {
    parts.push(`Tools: ${endpointDescriptions.join(", ")}`);
  }

  if (card.tags && card.tags.length > 0) {
    parts.push(`Tags: ${card.tags.join(", ")}`);
  }

  return parts.join(". ");
}
