export interface HandoffRequest {
  agentId: number;
  task: string;
  payload: Record<string, unknown>;
  max_payment_wei?: string;
}

export interface HandoffPayment {
  amountWei: string;
  txHash: string;
  token: string;
  recipient: string;
}

export interface HandoffResponse {
  status: "completed" | "failed" | "payment_rejected";
  agentId: number;
  agentName: string;
  endpoint: string;
  result: unknown;
  payment: HandoffPayment | null;
  error?: string;
}
