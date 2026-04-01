import type { ConciergeConfig } from "./config.js";
import { loadConfig } from "./config.js";
import { startEventListener, type EventListenerHandle } from "./indexer/event-listener.js";
import { createVectorStore, type VectorStore } from "./indexer/vector-store.js";
import {
  DiscoverAgentParams,
  executeDiscoverAgent,
  formatDiscoveryResponse,
  type DiscoverAgentInput,
} from "./tools/discover-agent.js";
import type { PublicClient } from "viem";

let config: ConciergeConfig;
let vectorStore: VectorStore;
let listenerHandle: EventListenerHandle | null = null;

function getClient(): PublicClient {
  if (!listenerHandle) {
    throw new Error("Concierge plugin not initialized");
  }
  return listenerHandle.client;
}

/**
 * OpenClaw plugin entry point.
 *
 * Uses the `before_tool_call` hook as a workaround for the known
 * registerTool bug (openclaw/openclaw#47683) where tools registered
 * via api.registerTool() are not surfaced to the agent runtime.
 */
export default {
  name: "concierge",
  description:
    "Semantic Agent Discovery and Reputation Aggregator — find, verify, and hire agents on the Arbitrum network",

  init(api: any) {
    config = loadConfig();
    vectorStore = createVectorStore(config);
    listenerHandle = startEventListener(config, vectorStore);

    api.registerTool({
      name: "discover_agent",
      label: "Discover Agent",
      description:
        "Search the Arbitrum agent registry to find the best agents for a given task. " +
        "Uses semantic search, on-chain reputation scores, and x402 pricing to rank results.",
      parameters: DiscoverAgentParams,
      async execute(
        _toolCallId: string,
        params: DiscoverAgentInput,
      ) {
        const result = await executeDiscoverAgent(
          params,
          vectorStore,
          getClient(),
          config,
        );

        const formatted = formatDiscoveryResponse(result);

        return {
          content: [{ type: "text", text: formatted }],
          details: {
            status: "ok",
            agents_found: result.agents.length,
            candidates_scanned: result.totalCandidatesScanned,
            result,
          },
        };
      },
    });

    /**
     * Workaround: also register via the before_tool_call hook
     * so the tool is available even if registerTool is not
     * picked up by the runtime (Issue #47683).
     */
    api.on("before_tool_call", async (call: any) => {
      if (call.toolName !== "discover_agent") return;

      const result = await executeDiscoverAgent(
        call.params as DiscoverAgentInput,
        vectorStore,
        getClient(),
        config,
      );

      const formatted = formatDiscoveryResponse(result);

      return {
        handled: true,
        content: [{ type: "text", text: formatted }],
        details: {
          status: "ok",
          agents_found: result.agents.length,
          candidates_scanned: result.totalCandidatesScanned,
          result,
        },
      };
    });

    console.log("[concierge] Plugin initialized — discover_agent tool registered");
  },

  destroy() {
    if (listenerHandle) {
      listenerHandle.unwatch();
      listenerHandle = null;
    }
    console.log("[concierge] Plugin destroyed");
  },
};
