import React, { useState } from "react";
import {
  Key,
  ShieldCheck,
  ShieldAlert,
  PlusCircle,
  Copy,
  Check,
  ExternalLink,
  Lock,
  Layers,
  Cpu,
  RefreshCw,
  Search,
  Wallet,
  Network,
  CheckCircle2,
  AlertCircle
} from "lucide-react";
import { bufferToHex } from "../crypto/cryptoEngine";
import { blockchainService } from "../services/blockchainService";

export default function KeyRegistryView({
  users = {},
  currentUser,
  onRegisterKeyOnChain,
  onGenerateNewIdentity,
  isRegisteringKey,
  blockchainStatus
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [selectedUser, setSelectedUser] = useState(currentUser);
  const [queryAddress, setQueryAddress] = useState("");
  const [queryResult, setQueryResult] = useState(null);
  const [isQuerying, setIsQuerying] = useState(false);
  const [queryError, setQueryError] = useState("");

  const activeUser = selectedUser || currentUser || Object.values(users)[0] || {
    id: "self",
    name: "Sovereign Node",
    role: "Cryptographer",
    wallet: "0x0000000000000000000000000000000000000001",
    publicKeyBytes: new Uint8Array(32),
    registeredOnChain: false,
    avatar: "🛡️"
  };

  const handleCopy = (id, hex) => {
    navigator.clipboard.writeText(hex);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleConnectWallet = async () => {
    try {
      await blockchainService.requestWalletConnect();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleConnectLocal = async () => {
    try {
      await blockchainService.connectLocalNode();
      alert("Connected to Localhost Hardhat Node at http://127.0.0.1:8545!");
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSwitchAmoy = async () => {
    try {
      await blockchainService.switchToPolygonAmoy();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleQueryOnChainKey = async (e) => {
    e.preventDefault();
    setQueryError("");
    setQueryResult(null);
    if (!queryAddress.trim()) {
      setQueryError("Please enter an EVM address (0x...)");
      return;
    }

    setIsQuerying(true);
    try {
      const keyBytes = await blockchainService.getPublicKey(queryAddress.trim());
      if (keyBytes && keyBytes.length > 0) {
        setQueryResult({
          address: queryAddress.trim(),
          keyBytes,
          hex: bufferToHex(keyBytes),
          size: keyBytes.length
        });
      } else {
        setQueryError(`No Curve25519 public key registered on KeyRegistry.sol for ${queryAddress.trim()}`);
      }
    } catch (err) {
      setQueryError(err.message || "Failed to query KeyRegistry contract");
    } finally {
      setIsQuerying(false);
    }
  };

  const isConnected = blockchainStatus?.connected;
  const isMetamask = blockchainStatus?.mode === "metamask";
  const isReadOnly = blockchainStatus?.mode === "readonly";
  const explorerContractUrl = blockchainStatus?.explorerContractUrl;

  return (
    <div className="vault-view-container animate-slide-up">
      {/* Header */}
      <div className="vault-header-row">
        <div className="vault-header-title">
          <div style={styles.iconBox}>
            <Key size={22} color="#8b5cf6" />
          </div>
          <div style={{ minWidth: 0 }}>
            <h2 style={styles.title}>PKI Key Lifecycle Management</h2>
            <p style={styles.subtitle}>
              Decentralized Curve25519 (X25519) public keys anchored to KeyRegistry.sol
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="vault-header-actions">
          <button style={styles.actionBtnSecondary} onClick={onGenerateNewIdentity}>
            <PlusCircle size={14} color="#00f2fe" />
            <span>Generate New Identity</span>
          </button>
          <button
            style={styles.actionBtnPrimary}
            onClick={onRegisterKeyOnChain}
            disabled={isRegisteringKey}
          >
            <Layers size={14} />
            <span>{isRegisteringKey ? "Broadcasting Tx..." : "Register Key On-Chain"}</span>
          </button>
        </div>
      </div>

      {/* Web3 / EVM Blockchain Connection Banner */}
      <div className="vault-evm-card">
        <div className="vault-evm-left">
          <div style={{
            ...styles.evmStatusIndicator,
            background: isConnected ? "rgba(16, 185, 129, 0.2)" : "rgba(245, 158, 11, 0.2)",
            borderColor: isConnected ? "#10b981" : "#f59e0b",
            flexShrink: 0
          }}>
            <Layers size={18} color={isConnected ? "#10b981" : "#f59e0b"} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={styles.evmHeadingRow}>
              <span style={styles.evmTitle} className="vault-wrap-anywhere">
                Smart Contract: KeyRegistry.sol ({isConnected ? `${blockchainStatus.networkName} Chain #${blockchainStatus.chainId}` : "Standby / Offline"})
              </span>
              <span style={{
                ...styles.evmBadge,
                background: isConnected ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)",
                color: isConnected ? "#10b981" : "#f59e0b"
              }}>
                {isConnected ? (isMetamask ? "MetaMask Live" : isReadOnly ? "Public RPC (Read-Only)" : "Local Node Live") : "Offline / Local Standby"}
              </span>
            </div>
            <div style={styles.evmSubtext} className="vault-wrap-anywhere">
              Contract: <code style={styles.monoCode}>{blockchainStatus?.contractAddress || "0x5FbDB2315678afecb367f032d93F642f64180aa3"}</code>
              {explorerContractUrl && (
                <>
                  {" "}
                  <a
                    href={explorerContractUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "#10b981", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "3px", marginLeft: "4px" }}
                  >
                    <span>Explorer</span>
                    <ExternalLink size={11} />
                  </a>
                </>
              )}
              {blockchainStatus?.account && (
                <> • Connected Signer: <code style={styles.monoCode}>{blockchainStatus.account.slice(0, 8)}...{blockchainStatus.account.slice(-6)}</code></>
              )}
            </div>
          </div>
        </div>

        <div className="vault-evm-right">
          {!isConnected || isReadOnly ? (
            <>
              <button style={styles.connectMetaBtn} onClick={handleConnectWallet}>
                <Wallet size={13} />
                <span>{isReadOnly ? "Connect Wallet to Write" : "Connect MetaMask"}</span>
              </button>
              {!isReadOnly && (
                <button style={styles.connectLocalBtn} onClick={handleConnectLocal} title="Connect to local Hardhat node on port 8545">
                  <Network size={13} />
                  <span>Connect Local Node (8545)</span>
                </button>
              )}
              {isReadOnly && (
                <button style={styles.refreshBtn} onClick={() => blockchainService.init()}>
                  <RefreshCw size={13} />
                  <span>Refresh RPC</span>
                </button>
              )}
            </>
          ) : (
            <>
              {isMetamask && (
                <button style={styles.amoyBtn} onClick={handleSwitchAmoy} title="Switch network to Polygon Amoy Testnet">
                  <Network size={13} />
                  <span>Polygon Amoy</span>
                </button>
              )}
              <button style={styles.refreshBtn} onClick={() => blockchainService.init()}>
                <RefreshCw size={13} />
                <span>Refresh RPC</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Contract Key Query Tool */}
      <div style={styles.queryCard}>
        <div style={styles.queryHeader}>
          <Search size={15} color="#00f2fe" style={{ flexShrink: 0 }} />
          <span style={styles.queryTitle} className="vault-wrap-anywhere">Live On-Chain Public Key Verifier (KeyRegistry.getPublicKey)</span>
        </div>
        <form onSubmit={handleQueryOnChainKey} className="vault-query-form">
          <input
            type="text"
            placeholder="Enter EVM wallet address (0x...)"
            value={queryAddress}
            onChange={(e) => setQueryAddress(e.target.value)}
            className="vault-query-input"
          />
          <button type="submit" disabled={isQuerying} style={styles.queryBtn}>
            {isQuerying ? "Querying..." : "Query Smart Contract"}
          </button>
          {blockchainStatus?.account && (
            <button
              type="button"
              onClick={() => setQueryAddress(blockchainStatus.account)}
              style={{ ...styles.useMyWalletBtn, background: "rgba(0, 240, 255, 0.15)", color: "#00f0ff", borderColor: "rgba(0, 240, 255, 0.3)" }}
              title="Use the EVM wallet that signed the on-chain transaction"
            >
              Use Connected Signer ({blockchainStatus.account.slice(0, 6)}...)
            </button>
          )}
          <button
            type="button"
            onClick={() => setQueryAddress(activeUser.wallet)}
            style={styles.useMyWalletBtn}
            title="Use your persona's sovereign ID address"
          >
            Use Persona ({activeUser.wallet.slice(0, 6)}...)
          </button>
        </form>

        {queryError && (
          <div style={styles.queryErrorBox}>
            <AlertCircle size={14} color="#f43f5e" />
            <span>{queryError}</span>
          </div>
        )}

        {queryResult && (
          <div style={styles.querySuccessBox}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
              <CheckCircle2 size={16} color="#10b981" />
              <strong style={{ color: "#10b981", fontSize: "13px" }}>
                Verified On-Chain in KeyRegistry.sol!
              </strong>
              <span style={{ color: "#94a3b8", fontSize: "12px" }}>({queryResult.size} Bytes • Curve25519 (X25519))</span>
            </div>
            <div style={styles.queryHexPreview}>
              <code>{queryResult.hex.slice(0, 64)} ({queryResult.size} Bytes confirmed)</code>
            </div>
          </div>
        )}
      </div>

      {/* Key Registry Grid */}
      <div className="vault-key-grid">
        {/* Left Col: Peers List */}
        <div style={styles.peersCol}>
          <h3 style={styles.colHeading}>Registered Personas & Keys ({Object.keys(users).length || 1})</h3>
          <div style={styles.peersList}>
            {(Object.keys(users).length > 0 ? Object.values(users) : [activeUser]).map((user) => {
              const isSelected = activeUser.id === user.id;
              const isCurrent = currentUser?.id === user.id;
              return (
                <div
                  key={user.id}
                  style={{
                    ...styles.peerCard,
                    borderColor: isSelected ? "#8b5cf6" : "rgba(255, 255, 255, 0.08)",
                    background: isSelected ? "rgba(139, 92, 246, 0.12)" : "rgba(15, 23, 42, 0.6)"
                  }}
                  onClick={() => setSelectedUser(user)}
                >
                  <div style={styles.peerAvatar}>{user.avatar || "🛡️"}</div>
                  <div style={styles.peerInfo}>
                    <div style={styles.peerNameRow}>
                      <span style={styles.peerName}>{user.name}</span>
                      {isCurrent && <span style={styles.youBadge}>You</span>}
                    </div>
                    <span style={styles.peerRole}>{user.role || "Node"}</span>
                    <span style={styles.peerWallet}>
                      {user.wallet ? `${user.wallet.slice(0, 10)}...${user.wallet.slice(-6)}` : "No EVM Wallet"}
                    </span>
                  </div>
                  <div style={styles.peerStatus}>
                    {user.registeredOnChain ? (
                      <span style={styles.verifiedTag}>
                        <ShieldCheck size={11} color="#10b981" />
                        <span>Block #{user.contractBlock || 1}</span>
                      </span>
                    ) : (
                      <span style={styles.standbyTag}>
                        <ShieldAlert size={11} color="#f59e0b" />
                        <span>Pending</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Col: Deep Key Inspector */}
        <div style={{ ...styles.inspectorCol, minWidth: 0 }}>
          <div style={styles.inspectorCard}>
            <div style={styles.inspectorHeader}>
              <div style={{ ...styles.inspectAvatar, flexShrink: 0 }}>{activeUser.avatar || "🛡️"}</div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h4 style={styles.inspectName}>{activeUser.name}</h4>
                <p style={styles.inspectRole} className="vault-wrap-anywhere">{activeUser.role} • EVM Address: {activeUser.wallet}</p>
              </div>
            </div>

            {/* Spec Specs Strip */}
            <div className="vault-specs-grid">
              <div style={styles.specItem}>
                <span style={styles.specLabel}>Algorithm</span>
                <span style={styles.specVal}>Curve25519 (X25519)</span>
              </div>
              <div style={styles.specItem}>
                <span style={styles.specLabel}>Public Key Size</span>
                <span style={styles.specVal}>32 Bytes (64 Hex Chars)</span>
              </div>
              <div style={styles.specItem}>
                <span style={styles.specLabel}>Private Key Size</span>
                <span style={styles.specVal}>32 Bytes (64 Hex Chars)</span>
              </div>
              <div style={styles.specItem}>
                <span style={styles.specLabel}>On-Chain Mapping</span>
                <span style={{ ...styles.specVal, color: activeUser.registeredOnChain ? "#10b981" : "#f59e0b" }}>
                  {activeUser.registeredOnChain ? "Verified in KeyRegistry.sol" : "Local Memory / Ready to Register"}
                </span>
              </div>
            </div>

            {/* Hex Dump of Public Key */}
            <div style={styles.hexSection}>
              <div className="vault-hex-header">
                <span style={styles.hexLabel}>Encapsulation Key (Public Key) Raw Bytes (Hex View):</span>
                <button
                  style={styles.copyBtn}
                  onClick={() => handleCopy(activeUser.id, bufferToHex(activeUser.publicKeyBytes))}
                >
                  {copiedKey === activeUser.id ? (
                    <>
                      <Check size={12} color="#10b981" />
                      <span style={{ color: "#10b981" }}>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} />
                      <span>Copy Full 32-Byte Key</span>
                    </>
                  )}
                </button>
              </div>
              <div style={styles.hexBox}>
                <code>
                  {activeUser.publicKeyBytes && bufferToHex(activeUser.publicKeyBytes).match(/.{1,32}/g)?.map((chunk, i) => (
                    <div key={i} style={styles.hexLine}>
                      <span style={styles.hexOffset}>0x{(i * 16).toString(16).padStart(4, "0")}: </span>
                      <span style={styles.hexData}>{chunk}</span>
                    </div>
                  ))}
                </code>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: {
    padding: "24px 28px 48px 28px",
    display: "flex",
    flexDirection: "column",
    gap: "20px",
    maxWidth: "1400px",
    margin: "0 auto",
    width: "100%"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "16px"
  },
  headerTitleRow: {
    display: "flex",
    alignItems: "center",
    gap: "14px"
  },
  iconBox: {
    width: "42px",
    height: "42px",
    borderRadius: "12px",
    background: "rgba(139, 92, 246, 0.12)",
    border: "1px solid rgba(139, 92, 246, 0.3)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0
  },
  title: {
    fontSize: "20px",
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: "-0.01em"
  },
  subtitle: {
    fontSize: "13px",
    color: "#94a3b8",
    marginTop: "2px"
  },
  headerActions: {
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  actionBtnSecondary: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "rgba(255, 255, 255, 0.05)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "8px",
    padding: "8px 14px",
    color: "#f8fafc",
    fontSize: "12.5px",
    fontWeight: "600",
    cursor: "pointer"
  },
  actionBtnPrimary: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "linear-gradient(135deg, #8b5cf6, #6d28d9)",
    border: "none",
    borderRadius: "8px",
    padding: "8px 16px",
    color: "#ffffff",
    fontSize: "12.5px",
    fontWeight: "700",
    cursor: "pointer",
    boxShadow: "0 4px 14px rgba(139, 92, 246, 0.35)"
  },
  evmCard: {
    background: "rgba(15, 23, 42, 0.7)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "14px",
    padding: "16px 20px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "14px"
  },
  evmCardLeft: {
    display: "flex",
    alignItems: "center",
    gap: "14px"
  },
  evmStatusIndicator: {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    border: "1.5px solid",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  evmHeadingRow: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap"
  },
  evmTitle: {
    fontSize: "14px",
    fontWeight: "700",
    color: "#f8fafc"
  },
  evmBadge: {
    fontSize: "11px",
    fontWeight: "700",
    padding: "3px 8px",
    borderRadius: "6px",
    textTransform: "uppercase",
    letterSpacing: "0.04em"
  },
  evmSubtext: {
    fontSize: "12px",
    color: "#94a3b8",
    marginTop: "4px"
  },
  monoCode: {
    fontFamily: "'JetBrains Mono', monospace",
    color: "#00f0ff"
  },
  evmCardRight: {
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },
  connectMetaBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "linear-gradient(135deg, #f59e0b, #d97706)",
    border: "none",
    borderRadius: "8px",
    padding: "8px 14px",
    color: "#000",
    fontSize: "12px",
    fontWeight: "700",
    cursor: "pointer"
  },
  connectLocalBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "rgba(255, 255, 255, 0.08)",
    border: "1px solid rgba(255, 255, 255, 0.15)",
    borderRadius: "8px",
    padding: "8px 14px",
    color: "#f8fafc",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer"
  },
  amoyBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "rgba(139, 92, 246, 0.15)",
    border: "1px solid #8b5cf6",
    borderRadius: "8px",
    padding: "7px 12px",
    color: "#a78bfa",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer"
  },
  refreshBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "transparent",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "8px",
    padding: "7px 12px",
    color: "#94a3b8",
    fontSize: "12px",
    cursor: "pointer"
  },
  queryCard: {
    background: "rgba(10, 18, 30, 0.8)",
    border: "1px solid rgba(0, 240, 255, 0.2)",
    borderRadius: "14px",
    padding: "16px 20px"
  },
  queryHeader: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    marginBottom: "12px"
  },
  queryTitle: {
    fontSize: "13px",
    fontWeight: "700",
    color: "#00f0ff",
    textTransform: "uppercase",
    letterSpacing: "0.03em"
  },
  queryForm: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap"
  },
  queryInput: {
    flex: 1,
    minWidth: "260px",
    background: "rgba(0, 0, 0, 0.4)",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "8px",
    padding: "8px 12px",
    color: "#ffffff",
    fontSize: "12.5px",
    fontFamily: "'JetBrains Mono', monospace"
  },
  queryBtn: {
    background: "#00f0ff",
    border: "none",
    borderRadius: "8px",
    padding: "8px 16px",
    color: "#05131e",
    fontWeight: "700",
    fontSize: "12.5px",
    cursor: "pointer"
  },
  useMyWalletBtn: {
    background: "rgba(255, 255, 255, 0.06)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "8px",
    padding: "8px 12px",
    color: "#94a3b8",
    fontSize: "12px",
    cursor: "pointer"
  },
  queryErrorBox: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    marginTop: "10px",
    padding: "8px 12px",
    background: "rgba(244, 63, 94, 0.1)",
    border: "1px solid rgba(244, 63, 94, 0.2)",
    borderRadius: "8px",
    fontSize: "12px",
    color: "#fb7185"
  },
  querySuccessBox: {
    marginTop: "12px",
    padding: "12px 14px",
    background: "rgba(16, 185, 129, 0.1)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    borderRadius: "8px"
  },
  queryHexPreview: {
    background: "rgba(0, 0, 0, 0.5)",
    padding: "8px 10px",
    borderRadius: "6px",
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: "11.5px",
    color: "#34d399",
    wordBreak: "break-all"
  },
  mainGrid: {
    display: "grid",
    gridTemplateColumns: "340px 1fr",
    gap: "20px"
  },
  peersCol: {
    display: "flex",
    flexDirection: "column",
    gap: "12px"
  },
  colHeading: {
    fontSize: "12px",
    fontWeight: "700",
    color: "#94a3b8",
    textTransform: "uppercase",
    letterSpacing: "0.05em"
  },
  peersList: {
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },
  peerCard: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "12px 14px",
    borderRadius: "12px",
    border: "1px solid",
    cursor: "pointer",
    transition: "all 0.15s ease"
  },
  peerAvatar: {
    fontSize: "22px"
  },
  peerInfo: {
    flex: 1,
    minWidth: 0
  },
  peerNameRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  peerName: {
    fontSize: "13.5px",
    fontWeight: "600",
    color: "#f8fafc"
  },
  youBadge: {
    background: "rgba(0, 240, 255, 0.15)",
    color: "#00f0ff",
    fontSize: "10px",
    fontWeight: "700",
    padding: "1px 5px",
    borderRadius: "4px"
  },
  peerRole: {
    display: "block",
    fontSize: "11.5px",
    color: "#94a3b8"
  },
  peerWallet: {
    display: "block",
    fontSize: "11px",
    fontFamily: "'JetBrains Mono', monospace",
    color: "#64748b",
    marginTop: "2px"
  },
  peerStatus: {},
  verifiedTag: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    background: "rgba(16, 185, 129, 0.12)",
    color: "#10b981",
    fontSize: "10.5px",
    fontWeight: "600",
    padding: "2px 6px",
    borderRadius: "4px"
  },
  standbyTag: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    background: "rgba(245, 158, 11, 0.12)",
    color: "#f59e0b",
    fontSize: "10.5px",
    fontWeight: "600",
    padding: "2px 6px",
    borderRadius: "4px"
  },
  inspectorCol: {
    display: "flex",
    flexDirection: "column"
  },
  inspectorCard: {
    background: "rgba(15, 23, 42, 0.7)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "14px",
    padding: "20px 24px"
  },
  inspectorHeader: {
    display: "flex",
    alignItems: "center",
    gap: "14px",
    paddingBottom: "16px",
    borderBottom: "1px solid rgba(255, 255, 255, 0.07)"
  },
  inspectAvatar: {
    fontSize: "28px"
  },
  inspectName: {
    fontSize: "16px",
    fontWeight: "700",
    color: "#ffffff"
  },
  inspectRole: {
    fontSize: "12.5px",
    color: "#94a3b8",
    marginTop: "2px"
  },
  specsRow: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: "12px",
    padding: "16px 0",
    borderBottom: "1px solid rgba(255, 255, 255, 0.07)"
  },
  specItem: {
    display: "flex",
    flexDirection: "column",
    gap: "3px"
  },
  specLabel: {
    fontSize: "11px",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: "0.04em"
  },
  specVal: {
    fontSize: "12.5px",
    fontWeight: "600",
    color: "#f8fafc"
  },
  hexSection: {
    marginTop: "16px"
  },
  hexHeaderRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "10px"
  },
  hexLabel: {
    fontSize: "12px",
    color: "#94a3b8",
    fontWeight: "600"
  },
  copyBtn: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    background: "rgba(255, 255, 255, 0.06)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    borderRadius: "6px",
    padding: "5px 10px",
    color: "#f8fafc",
    fontSize: "11.5px",
    cursor: "pointer"
  },
  hexBox: {
    background: "rgba(5, 10, 20, 0.8)",
    border: "1px solid rgba(255, 255, 255, 0.06)",
    borderRadius: "10px",
    padding: "12px 14px",
    maxHeight: "320px",
    overflowY: "auto",
    overflowX: "auto",
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: "11px"
  },
  hexLine: {
    lineHeight: "1.6",
    display: "flex",
    gap: "8px",
    minWidth: 0
  },
  hexOffset: {
    color: "#64748b",
    userSelect: "none",
    flexShrink: 0
  },
  hexData: {
    color: "#a78bfa",
    overflowWrap: "anywhere"
  }
};
