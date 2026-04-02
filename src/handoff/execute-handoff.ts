import type { ConciergeConfig } from "../config.js";
import type { VectorStore } from "../indexer/vector-store.js";
import { x402Fetch } from "../payment/x402-client.js";
import type { HandoffRequest, HandoffResponse } from "../types/handoff.js";

async function lookupAgent(
  agentId: number,
  vectorStore: VectorStore,
): Promise<{
  name: string;
  endpoint: string;
  wallet: string;
  x402Support: boolean;
} | null> {
  const dummyVector = new Array(1024).fill(0);
  dummyVector[0] = 1;

  const results = await vectorStore.query(dummyVector, 100, {
    agentId: { $eq: agentId },
  });

  if (results.length === 0) return null;

  const agent = results[0].metadata;
  return {
    name: agent.name,
    endpoint: agent.endpoints[0] ?? "",
    wallet: agent.wallet,
    x402Support: agent.x402Support,
  };
}

export async function executeHandoff(
  req: HandoffRequest,
  vectorStore: VectorStore,
  config: ConciergeConfig,
): Promise<HandoffResponse> {
  const agent = await lookupAgent(req.agentId, vectorStore);

  if (!agent) {
    return {
      status: "failed",
      agentId: req.agentId,
      agentName: "Unknown",
      endpoint: "",
      result: null,
      payment: null,
      error: `Agent #${req.agentId} not found in index`,
    };
  }

  if (!agent.endpoint) {
    return {
      status: "failed",
      agentId: req.agentId,
      agentName: agent.name,
      endpoint: "",
      result: null,
      payment: null,
      error: `Agent #${req.agentId} has no registered endpoint`,
    };
  }

  const maxPaymentWei = req.max_payment_wei
    ? BigInt(req.max_payment_wei)
    : null;

  try {
    const result = await x402Fetch(
      agent.endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: req.task,
          payload: req.payload,
        }),
      },
      config,
      maxPaymentWei,
    );

    return {
      status: "completed",
      agentId: req.agentId,
      agentName: agent.name,
      endpoint: agent.endpoint,
      result: result.response,
      payment: result.payment,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isPaymentIssue =
      message.includes("exceeds maximum") ||
      message.includes("payment");

    return {
      status: isPaymentIssue ? "payment_rejected" : "failed",
      agentId: req.agentId,
      agentName: agent.name,
      endpoint: agent.endpoint,
      result: null,
      payment: null,
      error: message,
    };
  }
}
