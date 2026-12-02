import React from "react";
import { ShieldCheck, ShieldAlert, Cpu, Radio, RefreshCw, Layers, PlusCircle, CheckCircle2 } from "lucide-react";

export default function Header({
  currentUser,
  onSwitchUser,
  users,
  relayStatus,
  onRefreshRelay,
  blockchainStatus,
  onRefreshBlockchain,
  onRegisterKeyOnChain,
  onGenerateNewIdentity,
  isRegisteringKey
}) {
  const isEvmConnected = blockchainStatus?.connected;

  return (
    <header style={styles.header}>
      {/* Top Bar: Network & Security Status */}
      <div style={styles.topBar}>
        {/* Curve25519 Cryptographic Spec */}
        <div style={styles.networkBadge} title="Genuine Curve25519 (X25519) + AES-256-GCM">
          <Cpu size={12} color="#10b981" />
          <span style={styles.networkText}>Curve25519 (X25519)</span>
        </div>

        <div style={styles.badgesGroup}>
          {/* Blockchain / EVM Smart Contract Badge */}
          <div
            style={{
              ...styles.statusBadge,
              borderColor: isEvmConnected ? "rgba(16, 185, 129, 0.4)" : "rgba(245, 158, 11, 0.4)",
              background: isEvmConnected ? "rgba(16, 185, 129, 0.1)" : "rgba(245, 158, 11, 0.1)"
            }}
            onClick={onRefreshBlockchain}
            title={isEvmConnected ? `Connected: ${blockchainStatus.networkName}` : "Click to connect / refresh local EVM node (http://127.0.0.1:8545)"}
          >
            <Layers size={11} color={isEvmConnected ? "#10b981" : "#f59e0b"} />
            <span style={{
              ...styles.statusText,
              color: isEvmConnected ? "#10b981" : "#f59e0b"
            }}>
              {isEvmConnected ? (blockchainStatus.mode === "metamask" ? "MetaMask" : "Localhost EVM") : "EVM Standby"}
            </span>
          </div>

          {/* FastAPI Relay Health Badge */}
          <div
            style={{
              ...styles.statusBadge,
              borderColor: relayStatus.online ? "rgba(16, 185, 129, 0.4)" : "rgba(244, 63, 94, 0.4)",
              background: relayStatus.online ? "rgba(16, 185, 129, 0.1)" : "rgba(244, 63, 94, 0.1)"
            }}
            onClick={onRefreshRelay}
            title="Click to check FastAPI Relay connectivity (port 8000)"
          >
            <Radio
              size={11}
              color={relayStatus.online ? "#10b981" : "#f43f5e"}
              className={relayStatus.online ? "animate-pulse-glow" : ""}
            />
            <span style={{
              ...styles.statusText,
              color: relayStatus.online ? "#10b981" : "#f43f5e"
            }}>
              {relayStatus.online ? "Relay Online" : "Relay Offline"}
            </span>
            <RefreshCw size={10} color="#94a3b8" />
          </div>
        </div>
      </div>

      {/* Main Bar: Active User Selector & Actions */}
      <div style={styles.mainBar}>
        <div style={styles.userSection}>
          <div style={styles.avatar}>{currentUser.avatar}</div>
          <div>
            <div style={styles.userNameRow}>
              <span style={styles.userName}>{currentUser.name}</span>
              <button
                style={{
                  ...styles.verifiedBadge,
                  background: currentUser.registeredOnChain ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)",
                  color: currentUser.registeredOnChain ? "#10b981" : "#f59e0b",
                  borderColor: currentUser.registeredOnChain ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)"
                }}
                onClick={onRegisterKeyOnChain}
                title="Click to broadcast Curve25519 public key registration to KeyRegistry.sol"
                disabled={isRegisteringKey}
              >
                {currentUser.registeredOnChain ? (
                  <>
                    <ShieldCheck size={12} color="#10b981" />
                    <span>On-Chain Key</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert size={12} color="#f59e0b" />
                    <span>{isRegisteringKey ? "Registering..." : "Register On-Chain"}</span>
                  </>
                )}
              </button>
            </div>
            <div style={styles.walletAddress}>
              {currentUser.wallet.slice(0, 8)}...{currentUser.wallet.slice(-6)}
            </div>
          </div>
        </div>

        {/* Persona Selector & New Identity Action */}
        <div style={styles.switchWrapper}>
          <div style={styles.switchHeaderRow}>
            <span style={styles.switchLabel}>Persona</span>
            {onGenerateNewIdentity && (
              <button
                style={styles.newIdentityBtn}
                onClick={onGenerateNewIdentity}
                title="Generate a brand new Curve25519 user keypair"
              >
                <PlusCircle size={10} />
                <span>New</span>
              </button>
            )}
          </div>
          <select
            style={styles.switchSelect}
            value={currentUser.id}
            onChange={(e) => onSwitchUser(e.target.value)}
          >
            {Object.values(users).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name.split(" ")[0]} ({u.role.split(" ")[0]})
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  );
}

const styles = {
  header: {
    padding: "12px 16px",
    background: "rgba(13, 18, 31, 0.95)",
    backdropFilter: "blur(12px)",
    borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    zIndex: 10
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },
  networkBadge: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    fontSize: "10.5px",
    fontFamily: "var(--font-mono)",
    color: "#10b981",
    background: "rgba(16, 185, 129, 0.08)",
    padding: "3px 8px",
    borderRadius: "12px",
    border: "1px solid rgba(16, 185, 129, 0.25)"
  },
  networkText: {
    fontWeight: "600",
    letterSpacing: "0.4px"
  },
  badgesGroup: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  statusBadge: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    fontSize: "10.5px",
    padding: "3px 8px",
    borderRadius: "12px",
    border: "1px solid",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  statusText: {
    fontWeight: "500",
    fontFamily: "var(--font-mono)"
  },
  mainBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: "4px"
  },
  userSection: {
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  avatar: {
    fontSize: "24px",
    width: "40px",
    height: "40px",
    background: "rgba(255, 255, 255, 0.06)",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "1px solid rgba(16, 185, 129, 0.3)"
  },
  userNameRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  userName: {
    fontWeight: "600",
    fontSize: "14px",
    color: "#f8fafc"
  },
  verifiedBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "9.5px",
    padding: "2px 7px",
    borderRadius: "8px",
    fontWeight: "600",
    border: "1px solid",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  walletAddress: {
    fontSize: "11px",
    fontFamily: "var(--font-mono)",
    color: "#64748b"
  },
  switchWrapper: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: "2px"
  },
  switchHeaderRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  switchLabel: {
    fontSize: "9px",
    color: "#94a3b8",
    textTransform: "uppercase",
    letterSpacing: "0.5px"
  },
  newIdentityBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "3px",
    fontSize: "9px",
    color: "#06b6d4",
    background: "rgba(6, 182, 212, 0.12)",
    border: "1px solid rgba(6, 182, 212, 0.3)",
    borderRadius: "6px",
    padding: "1px 5px",
    cursor: "pointer"
  },
  switchSelect: {
    background: "rgba(255, 255, 255, 0.07)",
    color: "#f8fafc",
    border: "1px solid rgba(255, 255, 255, 0.15)",
    borderRadius: "8px",
    padding: "4px 8px",
    fontSize: "11px",
    fontFamily: "var(--font-sans)",
    outline: "none",
    cursor: "pointer"
  }
};
