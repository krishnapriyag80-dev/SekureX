/**
 * relayPool.js - Sekurex Relay Pool Manager
 * Supports a configurable list of independent blind relay nodes with automatic
 * failover, optional dual-deposit redundancy, parallel burn-on-fetch polling,
 * and concurrent WebSocket streams across all configured relays.
 *
 * Default pool: Primary (Singapore) + Backup (Relay #2, separate region).
 * Override via VITE_RELAY_POOL (comma-separated) or the Network Switcher UI.
 */

const ENV_POOL =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_RELAY_POOL
    ? import.meta.env.VITE_RELAY_POOL.split(",")
        .map((u) => u.trim().replace(/\/+$/, ""))
        .filter(Boolean)
    : [];

export const DEFAULT_RELAY_POOL =
  ENV_POOL.length > 0
    ? ENV_POOL
    : [
        "https://sekurex.onrender.com",
        "https://sekurex-relay-2.onrender.com",
      ];

const POOL_STORAGE_KEY = "sekurex_relay_pool_nodes";
// Per-node timeout for send failover (tolerates cold starts while failing over promptly).
const FAILOVER_TIMEOUT_MS = 20000;
// Faster parallel timeout for multi-relay fetch/presence/count checks.
const PARALLEL_QUERY_TIMEOUT_MS = 12000;
const PRESENCE_TIMEOUT_MS = 8000;

export function getWsUrlForNode(nodeUrl, queueId) {
  const clean = nodeUrl.replace(/\/+$/, "");
  const protocol = clean.startsWith("https://") ? "wss:" : "ws:";
  const cleanHost = clean.replace(/^https?:\/\//, "");
  return `${protocol}//${cleanHost}/ws/queue/${queueId}`;
}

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
            const cleaned = parsed
              .map((n) => String(n).trim().replace(/\/+$/, ""))
              .filter(Boolean);
            const hasLegacyPlaceholder = cleaned.some((n) => n.includes("sekurex.net"));
            if (!hasLegacyPlaceholder) {
              // Merge in any newly added default relay nodes so upgrading clients keep custom nodes
              // AND automatically receive Relay #2 for failover.
              const merged = [...cleaned];
              for (const def of fallbackNodes) {
                if (!merged.includes(def)) merged.push(def);
              }
              return merged;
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

        const start = performance.now();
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
        const latency = Math.round(performance.now() - start);

        if (res.ok) {
          this.nodeHealth.set(node, { online: true, latency, lastCheck: Date.now() });
          const data = await res.json();
          return {
            success: true,
            node,
            failoverCount: i,
            data,
          };
        }
        this.nodeHealth.set(node, { online: false, latency, lastCheck: Date.now(), error: `HTTP ${res.status}` });
        lastError = new Error(`HTTP ${res.status} from ${node}`);
      } catch (err) {
        this.nodeHealth.set(node, { online: false, latency: 9999, lastCheck: Date.now(), error: err.message });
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
   * Fetches & atomically burns envelopes from ALL pool nodes in parallel.
   * Because each blind relay keeps its own ephemeral queue, querying every
   * node guarantees messages deposited during a failover are always delivered.
   */
  async fetchEnvelopes(queueId) {
    const candidateNodes = this.getPrioritizedNodes();
    if (candidateNodes.length === 0) {
      return { success: false, nodes: [], envelopes: [], count: 0, error: "No relay nodes configured" };
    }

    let lastError = null;
    const results = await Promise.allSettled(
      candidateNodes.map(async (node) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), PARALLEL_QUERY_TIMEOUT_MS);
        const start = performance.now();
        try {
          const res = await fetch(`${node}/api/v2/blind/fetch/${queueId}`, {
            method: "GET",
            signal: controller.signal,
          });
          clearTimeout(timeout);
          const latency = Math.round(performance.now() - start);
          if (res.ok) {
            this.nodeHealth.set(node, { online: true, latency, lastCheck: Date.now() });
            const data = await res.json();
            return { ok: true, node, envelopes: data.envelopes || [] };
          }
          this.nodeHealth.set(node, { online: false, latency, lastCheck: Date.now(), error: `HTTP ${res.status}` });
          return { ok: false, node, error: `HTTP ${res.status}` };
        } catch (err) {
          clearTimeout(timeout);
          this.nodeHealth.set(node, { online: false, latency: 9999, lastCheck: Date.now(), error: err.message });
          return { ok: false, node, error: err.message };
        }
      })
    );

    const respondingNodes = [];
    const mergedEnvelopes = [];
    for (const r of results) {
      if (r.status === "fulfilled" && r.value.ok) {
        respondingNodes.push(r.value.node);
        for (const env of r.value.envelopes) {
          mergedEnvelopes.push({ ...env, _relayNode: r.value.node });
        }
      } else if (r.status === "fulfilled" && r.value.error) {
        lastError = new Error(r.value.error);
      } else if (r.status === "rejected") {
        lastError = r.reason;
      }
    }

    return {
      success: respondingNodes.length > 0,
      node: respondingNodes[0] || null,
      nodes: respondingNodes,
      envelopes: mergedEnvelopes,
      count: mergedEnvelopes.length,
      error: respondingNodes.length > 0 ? undefined : lastError?.message,
    };
  }

  /**
   * Checks whether a blind queue has an active WebSocket listener on ANY relay.
   * Returns true (online on >=1 relay), false (reachable & offline), or null (no relay reachable).
   */
  async checkPeerOnline(queueId, nodesOverride = null) {
    const candidateNodes = Array.isArray(nodesOverride) && nodesOverride.length > 0
      ? nodesOverride
      : this.getPrioritizedNodes();
    if (candidateNodes.length === 0) return null;

    const results = await Promise.allSettled(
      candidateNodes.map(async (node) => {
        const clean = node.replace(/\/+$/, "");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), PRESENCE_TIMEOUT_MS);
        try {
          const res = await fetch(`${clean}/api/v2/blind/online/${queueId}`, {
            method: "GET",
            signal: controller.signal,
          });
          clearTimeout(timeout);
          if (!res.ok) return { ok: false, online: false };
          const data = await res.json();
          return { ok: true, online: Boolean(data.online) };
        } catch {
          clearTimeout(timeout);
          return { ok: false, online: false };
        }
      })
    );

    let anyReachable = false;
    for (const r of results) {
      if (r.status === "fulfilled" && r.value.ok) {
        anyReachable = true;
        if (r.value.online) return true;
      }
    }
    return anyReachable ? false : null;
  }

  /**
   * Sums queued encrypted envelope counts across ALL pool relays.
   */
  async getQueueCount(queueId, nodesOverride = null) {
    const candidateNodes = Array.isArray(nodesOverride) && nodesOverride.length > 0
      ? nodesOverride
      : this.getPrioritizedNodes();
    if (candidateNodes.length === 0) return null;

    const results = await Promise.allSettled(
      candidateNodes.map(async (node) => {
        const clean = node.replace(/\/+$/, "");
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), PRESENCE_TIMEOUT_MS);
        try {
          const res = await fetch(`${clean}/api/v2/blind/count/${queueId}`, {
            method: "GET",
            signal: controller.signal,
          });
          clearTimeout(timeout);
          if (!res.ok) return null;
          const data = await res.json();
          return Number(data.count || 0);
        } catch {
          clearTimeout(timeout);
          return null;
        }
      })
    );

    let anyReachable = false;
    let total = 0;
    for (const r of results) {
      if (r.status === "fulfilled" && typeof r.value === "number") {
        anyReachable = true;
        total += r.value;
      }
    }
    return anyReachable ? total : null;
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
    const wsUrl = getWsUrlForNode(targetNode, queueId);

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
