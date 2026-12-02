import React, { useState, useEffect } from "react";
import {
  Globe,
  Wifi,
  Sliders,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Radio,
  ExternalLink,
  ShieldCheck,
  Zap
} from "lucide-react";
import {
  DEFAULT_PUBLIC_RELAY,
  DEFAULT_HOTSPOT_RELAY,
  getNetworkMode,
  setNetworkMode,
  getCustomRelayUrl,
  getRelayBaseUrl,
  checkRelayEndpointHealth
} from "../services/relayConfig";

export default function NetworkSwitcherModal({ isOpen, onClose }) {
  const [selectedMode, setSelectedMode] = useState("internet");
  const [customUrl, setCustomUrl] = useState("");
  const [healthStatus, setHealthStatus] = useState({ state: "testing", latency: 0, error: null });
  const [isApplying, setIsApplying] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const mode = getNetworkMode();
      setSelectedMode(mode);
      setCustomUrl(getCustomRelayUrl());
      testActiveRelay();
    }
  }, [isOpen]);

  const testActiveRelay = async (targetMode = selectedMode, targetCustom = customUrl) => {
    setHealthStatus({ state: "testing", latency: 0, error: null });
    let urlToTest = DEFAULT_PUBLIC_RELAY;
    if (targetMode === "hotspot") {
      urlToTest = DEFAULT_HOTSPOT_RELAY;
    } else if (targetMode === "custom") {
      urlToTest = targetCustom || DEFAULT_PUBLIC_RELAY;
    }
    const result = await checkRelayEndpointHealth(urlToTest);
    if (result.online) {
      setHealthStatus({ state: "online", latency: result.latency, error: null });
    } else {
      setHealthStatus({ state: "offline", latency: 0, error: result.error });
    }
  };

  const handleApply = () => {
    setIsApplying(true);
    setNetworkMode(selectedMode, customUrl);
    setTimeout(() => {
      setIsApplying(false);
      onClose();
      window.location.reload();
    }, 400);
  };

  if (!isOpen) return null;

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={styles.header}>
          <div style={styles.titleGroup}>
            <div style={styles.iconBadge}>
              <Radio size={20} color="#00f0ff" />
            </div>
            <div>
              <h2 style={styles.title}>Network & Relay Mode</h2>
              <p style={styles.subtitle}>Configure how devices connect across the globe or offline</p>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose} title="Close">
            <X size={18} color="#94a3b8" />
          </button>
        </div>

        {/* Live Connectivity Ping Banner */}
        <div
          style={{
            ...styles.pingBanner,
            borderColor:
              healthStatus.state === "online"
                ? "rgba(16, 185, 129, 0.4)"
                : healthStatus.state === "testing"
                ? "rgba(0, 240, 255, 0.4)"
                : "rgba(239, 68, 68, 0.4)",
            background:
              healthStatus.state === "online"
                ? "rgba(16, 185, 129, 0.08)"
                : healthStatus.state === "testing"
                ? "rgba(0, 240, 255, 0.08)"
                : "rgba(239, 68, 68, 0.08)"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background:
                  healthStatus.state === "online"
                    ? "#10b981"
                    : healthStatus.state === "testing"
                    ? "#00f0ff"
                    : "#ef4444",
                boxShadow: `0 0 10px ${
                  healthStatus.state === "online"
                    ? "#10b981"
                    : healthStatus.state === "testing"
                    ? "#00f0ff"
                    : "#ef4444"
                }`
              }}
            />
            <span style={{ fontSize: "13px", fontWeight: "600", color: "#ffffff" }}>
              {healthStatus.state === "online" && `Connected (${healthStatus.latency}ms latency)`}
              {healthStatus.state === "testing" && "Measuring relay latency..."}
              {healthStatus.state === "offline" && "Relay unreachable on this network"}
            </span>
          </div>
          <button
            onClick={() => testActiveRelay(selectedMode, customUrl)}
            style={styles.refreshBtn}
            title="Re-test latency"
          >
            <RefreshCw size={13} color="#94a3b8" />
            <span style={{ fontSize: "11px", color: "#94a3b8" }}>Test</span>
          </button>
        </div>

        {/* Mode Selector Cards */}
        <div style={styles.cardList}>
          {/* Option 1: Global Internet */}
          <div
            style={{
              ...styles.card,
              borderColor: selectedMode === "internet" ? "#00f0ff" : "rgba(255, 255, 255, 0.08)",
              background: selectedMode === "internet" ? "rgba(0, 240, 255, 0.06)" : "#0c1524"
            }}
            onClick={() => {
              setSelectedMode("internet");
              testActiveRelay("internet");
            }}
          >
            <div style={styles.cardHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ ...styles.cardIcon, color: "#00f0ff", borderColor: "rgba(0, 240, 255, 0.3)" }}>
                  <Globe size={18} />
                </div>
                <div>
                  <div style={styles.cardTitle}>Global Internet Mode (WhatsApp Style)</div>
                  <div style={styles.cardSubtitle}>
                    Works on <strong>4G/5G mobile data</strong>, home Wi-Fi, or anywhere worldwide
                  </div>
                </div>
              </div>
              <input
                type="radio"
                name="networkMode"
                checked={selectedMode === "internet"}
                onChange={() => {}}
                style={styles.radioInput}
              />
            </div>
            <div style={styles.endpointBox}>
              <span style={{ color: "#64748b" }}>Relay Endpoint: </span>
              <span style={{ color: "#38bdf8", fontFamily: "monospace" }}>{DEFAULT_PUBLIC_RELAY}</span>
            </div>
          </div>

          {/* Option 2: Local Hotspot / Mesh */}
          <div
            style={{
              ...styles.card,
              borderColor: selectedMode === "hotspot" ? "#10b981" : "rgba(255, 255, 255, 0.08)",
              background: selectedMode === "hotspot" ? "rgba(16, 185, 129, 0.06)" : "#0c1524"
            }}
            onClick={() => {
              setSelectedMode("hotspot");
              testActiveRelay("hotspot");
            }}
          >
            <div style={styles.cardHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ ...styles.cardIcon, color: "#10b981", borderColor: "rgba(16, 185, 129, 0.3)" }}>
                  <Wifi size={18} />
                </div>
                <div>
                  <div style={styles.cardTitle}>Local Hotspot / Mesh Mode</div>
                  <div style={styles.cardSubtitle}>
                    Direct connection via phone hotspot or local Wi-Fi router (works offline)
                  </div>
                </div>
              </div>
              <input
                type="radio"
                name="networkMode"
                checked={selectedMode === "hotspot"}
                onChange={() => {}}
                style={styles.radioInput}
              />
            </div>
            <div style={styles.endpointBox}>
              <span style={{ color: "#64748b" }}>Relay Endpoint: </span>
              <span style={{ color: "#10b981", fontFamily: "monospace" }}>{DEFAULT_HOTSPOT_RELAY}</span>
            </div>
          </div>

          {/* Option 3: Custom Node */}
          <div
            style={{
              ...styles.card,
              borderColor: selectedMode === "custom" ? "#f59e0b" : "rgba(255, 255, 255, 0.08)",
              background: selectedMode === "custom" ? "rgba(245, 158, 11, 0.06)" : "#0c1524"
            }}
            onClick={() => {
              setSelectedMode("custom");
              testActiveRelay("custom", customUrl);
            }}
          >
            <div style={styles.cardHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ ...styles.cardIcon, color: "#f59e0b", borderColor: "rgba(245, 158, 11, 0.3)" }}>
                  <Sliders size={18} />
                </div>
                <div>
                  <div style={styles.cardTitle}>Custom Self-Hosted Relay</div>
                  <div style={styles.cardSubtitle}>
                    Deploy your own server on Render, Railway, AWS, or local machine
                  </div>
                </div>
              </div>
              <input
                type="radio"
                name="networkMode"
                checked={selectedMode === "custom"}
                onChange={() => {}}
                style={styles.radioInput}
              />
            </div>
            {selectedMode === "custom" && (
              <div style={{ marginTop: "12px" }}>
                <input
                  type="text"
                  placeholder="https://your-custom-relay.onrender.com"
                  value={customUrl}
                  onChange={(e) => {
                    setCustomUrl(e.target.value);
                    testActiveRelay("custom", e.target.value);
                  }}
                  style={styles.urlInput}
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div style={styles.footer}>
          <button style={styles.cancelBtn} onClick={onClose}>
            Cancel
          </button>
          <button style={styles.applyBtn} onClick={handleApply} disabled={isApplying}>
            <Zap size={15} style={{ marginRight: "6px" }} />
            {isApplying ? "Switching..." : "Apply & Switch Network"}
          </button>
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(4, 8, 16, 0.8)",
    backdropFilter: "blur(6px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px",
    zIndex: 1000
  },
  modal: {
    width: "100%",
    maxWidth: "540px",
    background: "#080e18",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "18px",
    padding: "24px",
    boxShadow: "0 25px 60px rgba(0, 0, 0, 0.9)",
    display: "flex",
    flexDirection: "column",
    gap: "18px"
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
    paddingBottom: "14px"
  },
  titleGroup: {
    display: "flex",
    alignItems: "center",
    gap: "12px"
  },
  iconBadge: {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    background: "rgba(0, 240, 255, 0.12)",
    border: "1px solid rgba(0, 240, 255, 0.3)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  title: {
    fontSize: "17px",
    fontWeight: "700",
    color: "#ffffff",
    margin: 0
  },
  subtitle: {
    fontSize: "12px",
    color: "#94a3b8",
    margin: "3px 0 0 0"
  },
  closeBtn: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: "6px"
  },
  pingBanner: {
    border: "1px solid",
    borderRadius: "10px",
    padding: "10px 14px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between"
  },
  refreshBtn: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    background: "rgba(255, 255, 255, 0.06)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "6px",
    padding: "4px 8px",
    cursor: "pointer"
  },
  cardList: {
    display: "flex",
    flexDirection: "column",
    gap: "12px"
  },
  card: {
    border: "1px solid",
    borderRadius: "12px",
    padding: "14px",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  cardHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between"
  },
  cardIcon: {
    width: "36px",
    height: "36px",
    borderRadius: "8px",
    background: "rgba(0, 0, 0, 0.3)",
    border: "1px solid",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  cardTitle: {
    fontSize: "14px",
    fontWeight: "700",
    color: "#ffffff"
  },
  cardSubtitle: {
    fontSize: "12px",
    color: "#94a3b8",
    marginTop: "2px",
    lineHeight: "1.35"
  },
  radioInput: {
    accentColor: "#00f0ff",
    cursor: "pointer",
    transform: "scale(1.2)"
  },
  endpointBox: {
    marginTop: "10px",
    paddingTop: "8px",
    borderTop: "1px solid rgba(255, 255, 255, 0.05)",
    fontSize: "11.5px"
  },
  urlInput: {
    width: "100%",
    background: "#050b12",
    border: "1px solid rgba(245, 158, 11, 0.4)",
    borderRadius: "8px",
    padding: "9px 12px",
    color: "#ffffff",
    fontSize: "13px",
    fontFamily: "monospace",
    outline: "none",
    boxSizing: "border-box"
  },
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: "12px",
    borderTop: "1px solid rgba(255, 255, 255, 0.08)",
    paddingTop: "14px"
  },
  cancelBtn: {
    padding: "9px 18px",
    background: "transparent",
    border: "1px solid rgba(255, 255, 255, 0.15)",
    borderRadius: "8px",
    color: "#94a3b8",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer"
  },
  applyBtn: {
    padding: "9px 20px",
    background: "#00f0ff",
    border: "none",
    borderRadius: "8px",
    color: "#05111d",
    fontSize: "13px",
    fontWeight: "700",
    cursor: "pointer",
    display: "flex",
    alignItems: "center"
  }
};
