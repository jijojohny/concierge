import type { ConciergeConfig } from "../config.js";
import type { VectorStore, VectorQueryResult } from "../indexer/vector-store.js";

interface CheckEntry {
  timestamp: number;
  online: boolean;
}

const MAX_RING_SIZE = 288; // 24h at 5-min intervals
const ringBuffers = new Map<string, CheckEntry[]>();

function getRing(agentId: string): CheckEntry[] {
  let ring = ringBuffers.get(agentId);
  if (!ring) {
    ring = [];
    ringBuffers.set(agentId, ring);
  }
  return ring;
}

function pushCheck(agentId: string, online: boolean): void {
  const ring = getRing(agentId);
  ring.push({ timestamp: Date.now(), online });
  if (ring.length > MAX_RING_SIZE) {
    ring.shift();
  }
}

function computeUptime(agentId: string): number {
  const ring = getRing(agentId);
  if (ring.length === 0) return 0;
  const onlineCount = ring.filter((e) => e.online).length;
  return Math.round((onlineCount / ring.length) * 10000) / 100;
}

export interface AgentHealthInfo {
  agentId: string;
  healthStatus: "online" | "offline" | "unknown";
  uptimePercent: number;
  lastCheckedAt: number;
}

export function getAgentHealth(agentId: string): AgentHealthInfo {
  const ring = getRing(agentId);
  if (ring.length === 0) {
    return {
      agentId,
      healthStatus: "unknown",
      uptimePercent: 0,
      lastCheckedAt: 0,
    };
  }
  const last = ring[ring.length - 1];
  return {
    agentId,
    healthStatus: last.online ? "online" : "offline",
    uptimePercent: computeUptime(agentId),
    lastCheckedAt: last.timestamp,
  };
}

async function pingEndpoint(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, {
      method: "HEAD",
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return resp.ok || resp.status === 402;
  } catch {
    return false;
  }
}

async function checkAllAgents(
  vectorStore: VectorStore,
): Promise<void> {
  const dummyVector = new Array(1024).fill(0);
  const agents = await vectorStore.query(dummyVector, 10000);

  console.log(`[health] Checking ${agents.length} agent(s)...`);
  let onlineCount = 0;

  await Promise.all(
    agents.map(async (agent: VectorQueryResult) => {
      const id = agent.id;
      const endpoint = agent.metadata.endpoints?.[0];
      let isOnline = false;

      if (endpoint) {
        isOnline = await pingEndpoint(endpoint);
      }

      pushCheck(id, isOnline);
      if (isOnline) onlineCount++;

      const health = getAgentHealth(id);
      try {
        await vectorStore.upsert({
          id,
          values: [], // empty values triggers metadata-only update in most vector DBs
          metadata: {
            ...agent.metadata,
            healthStatus: health.healthStatus,
            lastCheckedAt: health.lastCheckedAt,
            uptimePercent: health.uptimePercent,
          },
        });
      } catch (err) {
        console.warn(`[health] Failed to update metadata for agent #${id}:`, err);
      }
    }),
  );

  console.log(
    `[health] Check complete: ${onlineCount}/${agents.length} online`,
  );
}

let intervalHandle: ReturnType<typeof setInterval> | null = null;

export function startHealthChecker(
  config: ConciergeConfig,
  vectorStore: VectorStore,
): void {
  if (!config.healthCheckEnabled) {
    console.log("[health] Health checker disabled.");
    return;
  }

  console.log(
    `[health] Starting health checker (interval: ${config.healthCheckIntervalMs}ms)`,
  );

  checkAllAgents(vectorStore).catch((err) =>
    console.error("[health] Initial check failed:", err),
  );

  intervalHandle = setInterval(() => {
    checkAllAgents(vectorStore).catch((err) =>
      console.error("[health] Check failed:", err),
    );
  }, config.healthCheckIntervalMs);
}

export function stopHealthChecker(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

export function getOfflineAgents(): string[] {
  const offline: string[] = [];
  for (const [agentId, ring] of ringBuffers) {
    if (ring.length > 0 && !ring[ring.length - 1].online) {
      offline.push(agentId);
    }
  }
  return offline;
}
