import React from "react";
import {
  Menu,
  Radio,
  Layers,
  Bell,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Lock
} from "lucide-react";

import { getNetworkMode } from "../services/relayConfig";

export default function TopBar({
  activeTabTitle,
  relayStatus,
  onRefreshRelay,
  blockchainStatus,
  onRefreshBlockchain,
  currentUser,
  onToggleMobileMenu,
  onLockEnclave,
  onOpenNetworkModal
}) {
  const isEvmConnected = blockchainStatus?.connected;
  const relayMode = getNetworkMode();

  return (
    <header className="topbar" style={styles.topbar}>
      {/* Left: Mobile Menu Toggle & Section Title */}
      <div style={styles.leftGroup}>
        {onToggleMobileMenu && (
          <button style={styles.menuBtn} onClick={onToggleMobileMenu} title="Toggle Menu">
            <Menu size={18} color="#94a3b8" />
          </button>
        )}
        <div className="title-group" style={styles.titleGroup}>
          <div className="breadcrumb" style={styles.breadcrumb}>
            <span>Sekurex</span>
            <span style={styles.breadcrumbSep}>/</span>
            <span style={styles.activeBreadcrumb}>{activeTabTitle}</span>
          </div>
          <h1 className="heading" style={styles.heading}>{activeTabTitle}</h1>
        </div>
      </div>

      {/* Right: Network & Relay Telemetry Pills */}
      <div style={styles.rightGroup}>
        {/* EVM / Polygon Amoy / Localhost Badge */}
        <div
          className="badge-evm"
          style={{
            ...styles.badge,
            borderColor: isEvmConnected ? "rgba(16, 185, 129, 0.4)" : "rgba(245, 158, 11, 0.4)",
            background: isEvmConnected ? "rgba(16, 185, 129, 0.08)" : "rgba(245, 158, 11, 0.08)"
          }}
          onClick={onRefreshBlockchain}
          title={isEvmConnected ? `Connected: ${blockchainStatus.networkName} (Chain #${blockchainStatus.chainId})` : "Click to connect / refresh EVM node (Polygon Amoy / Localhost)"}
        >
          <Layers size={13} color={isEvmConnected ? "#10b981" : "#f59e0b"} />
          <span style={{
            ...styles.badgeText,
            color: isEvmConnected ? "#10b981" : "#f59e0b"
          }}>
            {isEvmConnected ? "Polygon Amoy / EVM" : "EVM Standby"}
          </span>
        </div>

        {/* FastAPI Relay Health & Network Switcher Badge */}
        <div
          style={{
            ...styles.badge,
            borderColor: relayStatus.online ? "rgba(0, 242, 254, 0.4)" : "rgba(244, 63, 94, 0.4)",
            background: relayStatus.online ? "rgba(0, 242, 254, 0.08)" : "rgba(244, 63, 94, 0.08)",
            cursor: "pointer"
          }}
          onClick={onOpenNetworkModal || onRefreshRelay}
          title="Click to switch Network Mode (Global Internet vs Local Hotspot Mesh)"
        >
          <Radio
            size={12}
            color={relayStatus.online ? "#00f2fe" : "#f43f5e"}
            className={relayStatus.online ? "animate-pulse-glow" : ""}
          />
          <span style={{
            ...styles.badgeText,
            color: relayStatus.online ? "#00f2fe" : "#f43f5e"
          }}>
            {relayStatus.online ? (relayMode === "hotspot" ? "Hotspot Mesh" : "Global Relay") : "Relay Offline"}
          </span>
          <RefreshCw size={11} color="#64748b" />
        </div>

        {/* Notification / Security Indicator */}
        <div className="bell-btn" style={styles.bellBtn} title="System Security: Curve25519 Level 3 Active">
          <Bell size={15} color="#94a3b8" />
          <span style={styles.bellDot} />
        </div>

        {/* Current Identity Avatar & Lock Enclave Button */}
        <div className="identity-mini-pill" style={styles.identityMiniPill} title={`Active Persona: ${currentUser?.name || "Operative"}`}>
          <span style={styles.miniAvatar}>{currentUser?.avatar || "🛡️"}</span>
          <div className="mini-text-group" style={styles.miniTextGroup}>
            <span style={styles.miniName}>{currentUser?.name ? currentUser.name.split(" ")[0] : "Operative"}</span>
            <span style={styles.miniStatus}>Verified</span>
          </div>
        </div>

        {onLockEnclave && (
          <button
            type="button"
            className="lock-enclave-btn"
            style={styles.lockEnclaveBtn}
            onClick={onLockEnclave}
            title="Lock Enclave / Switch Sovereign Profile"
          >
            <Lock size={12} color="#00f2fe" />
            <span className="lock-text" style={styles.lockBtnText}>Lock Enclave</span>
          </button>
        )}
      </div>
    </header>
  );
}

const styles = {
  topbar: {
    padding: "14px 36px",
    background: "#080c16",
    borderBottom: "1px solid rgba(255, 255, 255, 0.07)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    position: "sticky",
    top: 0,
    zIndex: 30
  },
  leftGroup: {
    display: "flex",
    alignItems: "center",
    gap: "14px"
  },
  menuBtn: {
    background: "rgba(255, 255, 255, 0.05)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "10px",
    width: "36px",
    height: "36px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer"
  },
  titleGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "2px"
  },
  breadcrumb: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "11px",
    color: "#64748b"
  },
  breadcrumbSep: {
    color: "#475569"
  },
  activeBreadcrumb: {
    color: "#00f2fe",
    fontWeight: "500"
  },
  heading: {
    fontSize: "18px",
    fontWeight: "700",
    color: "#f8fafc",
    letterSpacing: "0.2px"
  },
  rightGroup: {
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  badge: {
    display: "flex",
    alignItems: "center",
    gap: "7px",
    fontSize: "11px",
    padding: "6px 12px",
    borderRadius: "20px",
    border: "1px solid",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  badgeText: {
    fontWeight: "600",
    fontFamily: "var(--font-mono)"
  },
  bellBtn: {
    width: "36px",
    height: "36px",
    borderRadius: "10px",
    background: "rgba(255, 255, 255, 0.04)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    cursor: "pointer"
  },
  bellDot: {
    position: "absolute",
    top: "8px",
    right: "8px",
    width: "6px",
    height: "6px",
    background: "#00f2fe",
    borderRadius: "50%",
    boxShadow: "0 0 8px #00f2fe"
  },
  identityMiniPill: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "rgba(15, 23, 42, 0.7)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "20px",
    padding: "4px 10px"
  },
  miniAvatar: {
    fontSize: "16px"
  },
  miniTextGroup: {
    display: "flex",
    flexDirection: "column"
  },
  miniName: {
    fontSize: "11px",
    fontWeight: "600",
    color: "#f8fafc"
  },
  miniStatus: {
    fontSize: "9px",
    color: "#10b981",
    fontWeight: "600"
  },
  lockEnclaveBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "rgba(0, 242, 254, 0.08)",
    border: "1px solid rgba(0, 242, 254, 0.25)",
    borderRadius: "16px",
    padding: "6px 12px",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  lockBtnText: {
    fontSize: "11px",
    fontWeight: "600",
    color: "#00f2fe",
    fontFamily: "var(--font-mono)"
  }
};
