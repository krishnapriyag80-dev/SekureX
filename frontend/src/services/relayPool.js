/**
 * relayPool.js - Sekurex Relay Pool Manager
 * Supports a configurable list of independent blind relay nodes with automatic
 * failover, optional dual-deposit redundancy, and resilient WebSocket streams.
 *
 * Note: By default only the primary cloud relay is configured; add additional
 * node URLs via VITE_RELAY_POOL (comma-separated) or the Network Switcher UI
 * to enable multi-node redundancy.
 */

const ENV_POOL =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_RELAY_POOL
    ? import.meta.env.VITE_RELAY_POOL.split(",")
        .map((u) => u.trim().replace(/\/+$/, ""))
        .filter(Boolean)
    : [];

export const DEFAULT_RELAY_POOL =
  ENV_POOL.length > 0 ? ENV_POOL : ["https://sekurex.onrender.com"];

const POOL_STORAGE_KEY = "sekurex_relay_pool_nodes";
// Generous timeout to tolerate free-tier Render cold starts (~30-50s spin-up).
const FAILOVER_TIMEOUT_MS = 45000;

export class RelayPoolManager {
  constructor(defaultNodes = DEFAULT_RELAY_POOL) {
    this.nodes = this._loadNodes(defaultNodes);
    this.nodeHealth = new Map(); // nodeUrl -> { online: bool, latency: ms, lastCheck: ts }
    this.activeWs = null;
    this.activeWsNode = null;
    this.subscribedQueueId = null;
    this.reconnectTimer = null;
  }

  _loadNodes(fallbackNodes) {
    try {
      if (typeof localStorage !== "undefined") {
        const stored = localStorage.getItem(POOL_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleaned = parsed.map((n) => n.replace(/\/+$/, ""));
            const hasLegacyPlaceholder = cleaned.some((n) => n.includes("sekurex.net"));
            if (!hasLegacyPlaceholder) {
              return cleaned;
            }
          }
        }
      }
    } catch {}
    return [...fallbackNodes];
  }

  saveNodes(nodes) {
    this.nodes = nodes.map((n) => n.replace(/\/+$/, ""));
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(this.nodes));
      }
    } catch {}
  }

  getNodes() {
    return [...this.nodes];
  }

  addNode(url) {
    const clean = url.trim().replace(/\/+$/, "");
    if (clean && !this.nodes.includes(clean)) {
      this.nodes.push(clean);
      this.saveNodes(this.nodes);
    }
  }

  removeNode(url) {
    const clean = url.trim().replace(/\/+$/, "");
    this.nodes = this.nodes.filter((n) => n !== clean);
    this.saveNodes(this.nodes);
  }

  /**
   * Pings a specific node to assess health and round-trip latency.
   */
  async checkNode(nodeUrl) {
    const cleanUrl = nodeUrl.replace(/\/+$/, "");
    const healthUrl = `${cleanUrl}/health`;
    const start = performance.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(healthUrl, { signal: controller.signal });
      clearTimeout(timeout);
      const latency = Math.round(performance.now() - start);

      if (res.ok) {
        const data = await res.json();
        const info = { online: true, latency, lastCheck: Date.now(), data };
        this.nodeHealth.set(cleanUrl, info);
        return info;
      }
      const failInfo = { online: false, latency, lastCheck: Date.now(), error: `HTTP ${res.status}` };
      this.nodeHealth.set(cleanUrl, failInfo);
      return failInfo;
    } catch (err) {
      const failInfo = { online: false, latency: 9999, lastCheck: Date.now(), error: err.message };
      this.nodeHealth.set(cleanUrl, failInfo);
      return failInfo;
    }
  }

  /**
   * Probes all nodes in the pool in parallel.
   */
  async checkAllNodes() {
    const checks = this.nodes.map((n) => this.checkNode(n));
    await Promise.allSettled(checks);
    return this.nodes.map((n) => ({
      url: n,
      ...(this.nodeHealth.get(n) || { online: false, latency: 9999 }),
    }));
  }

  /**
   * Returns healthy nodes prioritized by lowest latency.
   */
  getPrioritizedNodes() {
    const pool = [...this.nodes];
    pool.sort((a, b) => {
      const hA = this.nodeHealth.get(a);
      const hB = this.nodeHealth.get(b);
      const latA = hA && hA.online ? hA.latency : 99999;
      const latB = hB && hB.online ? hB.latency : 99999;
      return latA - latB;
    });
    return pool;
  }

  /**
   * Dispatches an encrypted envelope to the relay pool.
   * Reroutes automatically to the next node if the current node fails or times out.
   */
  async depositEnvelope(queueId, cipherBlob, ttl = 86400) {
    const candidateNodes = this.getPrioritizedNodes();
    let lastError = null;

    for (let i = 0; i < candidateNodes.length; i++) {
      const node = candidateNodes[i];
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), FAILOVER_TIMEOUT_MS);

        const res = await fetch(`${node}/api/v2/blind/deposit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            queue_id: queueId,
            cipher_blob: cipherBlob,
            ttl,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (res.ok) {
          const data = await res.json();
          return {
            success: true,
            node,
            failoverCount: i,
            data,
          };
        }
        lastError = new Error(`HTTP ${res.status} from ${node}`);
      } catch (err) {
        lastError = err;
        console.warn(`[RelayPool] Node ${node} failed or timed out (${FAILOVER_TIMEOUT_MS}ms): ${err.message}. Failing over...`);
      }
    }

    throw new Error(`All relay swarm nodes failed: ${lastError?.message || "Timeout"}`);
  }

  /**
   * Dual-deposits to top 2 independent nodes simultaneously for mission-critical redundancy.
   */
  async dualDepositEnvelope(queueId, cipherBlob, ttl = 86400) {
    const candidateNodes = this.getPrioritizedNodes().slice(0, 2);
    const promises = candidateNodes.map(async (node) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 45000);
        const res = await fetch(`${node}/api/v2/blind/deposit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            queue_id: queueId,
            cipher_blob: cipherBlob,
            ttl,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        return { node, success: res.ok };
      } catch {
        return { node, success: false };
      }
    });

    const results = await Promise.allSettled(promises);
    const delivered = results
      .filter((r) => r.status === "fulfilled" && r.value.success)
      .map((r) => r.value.node);

    return {
      success: delivered.length > 0,
      deliveredNodes: delivered,
    };
  }

  /**
   * Fetches envelopes from the blind queue with automatic failover across pool nodes.
   * Atomically burns envelopes on the responding node.
   */
  async fetchEnvelopes(queueId) {
    const candidateNodes = this.getPrioritizedNodes();
    let lastError = null;

    for (const node of candidateNodes) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), FAILOVER_TIMEOUT_MS);

        const res = await fetch(`${node}/api/v2/blind/fetch/${queueId}`, {
          method: "GET",
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (res.ok) {
          const data = await res.json();
          return {
            success: true,
            node,
            envelopes: data.envelopes || [],
            count: data.count || 0,
          };
        }
        lastError = new Error(`HTTP ${res.status}`);
      } catch (err) {
        lastError = err;
      }
    }

    return { success: false, envelopes: [], count: 0, error: lastError?.message };
  }

  /**
   * Subscribes to a real-time blind queue stream with resilient auto-failover.
   */
  subscribeQueue(queueId, onEnvelope, onStatusChange) {
    this.subscribedQueueId = queueId;
    this._connectWs(queueId, onEnvelope, onStatusChange, 0);

    return () => {
      this.subscribedQueueId = null;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      if (this.activeWs) {
        try {
          this.activeWs.close();
        } catch {}
        this.activeWs = null;
      }
    };
  }

  _connectWs(queueId, onEnvelope, onStatusChange, nodeIndex = 0) {
    if (!this.subscribedQueueId) return;

    const candidateNodes = this.getPrioritizedNodes();
    if (candidateNodes.length === 0) return;

    const targetNode = candidateNodes[nodeIndex % candidateNodes.length];
    const wsProto = targetNode.startsWith("https://") ? "wss:" : "ws:";
    const cleanHost = targetNode.replace(/^https?:\/\//, "");
    const wsUrl = `${wsProto}//${cleanHost}/ws/queue/${queueId}`;

    try {
      if (this.activeWs) {
        this.activeWs.close();
      }

      onStatusChange?.({ status: "connecting", node: targetNode });
      const ws = new WebSocket(wsUrl);
      this.activeWs = ws;
      this.activeWsNode = targetNode;

      ws.onopen = () => {
        onStatusChange?.({ status: "connected", node: targetNode });
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "incoming_envelope" && data.cipher_blob) {
            onEnvelope?.(data);
          }
        } catch (e) {
          console.warn("[RelayPool] Error processing WS packet:", e);
        }
      };

      ws.onerror = () => {
        onStatusChange?.({ status: "error", node: targetNode });
      };

      ws.onclose = () => {
        onStatusChange?.({ status: "disconnected", node: targetNode });
        // Fail over to next node in the pool after 1 second
        if (this.subscribedQueueId) {
          this.reconnectTimer = setTimeout(() => {
            this._connectWs(queueId, onEnvelope, onStatusChange, nodeIndex + 1);
          }, 1000);
        }
      };
    } catch {
      if (this.subscribedQueueId) {
        this.reconnectTimer = setTimeout(() => {
          this._connectWs(queueId, onEnvelope, onStatusChange, nodeIndex + 1);
        }, 1000);
      }
    }
  }
}

// Global Singleton Instance
export const relayPool = new RelayPoolManager();
