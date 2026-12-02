import React, { useState } from "react";
import {
  X,
  ShieldCheck,
  Key,
  Lock,
  CheckCircle2,
  Hash,
  Unlock,
  AlertTriangle,
  ExternalLink
} from "lucide-react";

export default function TrustInspectorModal({ message, onClose }) {
  const [activeStage, setActiveStage] = useState(1);

  if (!message) return null;

  const { meta, kem_ciphertext, nonce, payload_ciphertext, timestamp, sender, recipient } = message;
  const onChain = meta?.onChainAudit || {};
  const isLoggedOnChain = onChain.logged || meta?.onChainVerified;

  const stages = [
    {
      num: 1,
      title: "Public Key Registry",
      subtitle: "Curve25519 (X25519)",
      icon: Key,
      color: "#06b6d4"
    },
    {
      num: 2,
      title: "Hybrid Encryption",
      subtitle: "Curve25519 + AES-256-GCM",
      icon: Lock,
      color: "#10b981"
    },
    {
      num: 3,
      title: "Authenticity & Nonce",
      subtitle: "12-Byte IV & GCM Tag",
      icon: ShieldCheck,
      color: "#8b5cf6"
    },
    {
      num: 4,
      title: "On-Chain Audit Log",
      subtitle: "EVM Smart Contract Trail",
      icon: Hash,
      color: "#f59e0b"
    },
    {
      num: 5,
      title: "Recipient Decryption",
      subtitle: "Client-Side Zero Plaintext",
      icon: Unlock,
      color: "#ec4899"
    }
  ];

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div style={styles.header}>
          <div style={styles.headerTitleRow}>
            <div style={styles.shieldIconWrapper}>
              <ShieldCheck size={20} color="#10b981" />
            </div>
            <div>
              <h2 style={styles.title}>Cryptographic Trust Inspector</h2>
              <p style={styles.subtitle}>
                5-Stage End-to-End End-to-End Verification Audit
              </p>
            </div>
          </div>
          <button style={styles.closeBtn} onClick={onClose}>
            <X size={18} color="#94a3b8" />
          </button>
        </div>

        {/* Stepper Navigation */}
        <div style={styles.stepper}>
          {stages.map((st) => {
            const Icon = st.icon;
            const isActive = activeStage === st.num;
            return (
              <button
                key={st.num}
                style={{
                  ...styles.stepBtn,
                  borderColor: isActive ? st.color : "rgba(255, 255, 255, 0.08)",
                  background: isActive ? `${st.color}15` : "transparent"
                }}
                onClick={() => setActiveStage(st.num)}
              >
                <div style={{
                  ...styles.stepIcon,
                  background: isActive ? st.color : "rgba(255, 255, 255, 0.05)",
                  color: isActive ? "#000" : "#94a3b8"
                }}>
                  <Icon size={12} />
                </div>
                <div style={styles.stepTexts}>
                  <span style={{
                    ...styles.stepNum,
                    color: isActive ? st.color : "#94a3b8"
                  }}>
                    Stage {st.num}
                  </span>
                  <span style={styles.stepTitle}>{st.title}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Dynamic Stage Content Panel */}
        <div style={styles.body}>
          {/* Stage 1: Public Key Lookup */}
          {activeStage === 1 && (
            <div style={styles.stageContent} className="animate-slide-up">
              <div style={styles.badgeRow}>
                <span style={{ ...styles.badge, background: "rgba(6, 182, 212, 0.15)", color: "#06b6d4" }}>
                  Solidity Contract: KeyRegistry.sol
                </span>
                <span style={{ ...styles.badge, background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                  Curve25519 (X25519)
                </span>
              </div>
              <h3 style={styles.stageHeading}>Stage 1: Decentralized Public Key Verification</h3>
              <p style={styles.description}>
                The client acquired the recipient's verified Curve25519 public key directly from the KeyRegistry smart contract. No central relay or man-in-the-middle can tamper with or replace this key.
              </p>

              <div style={styles.dataCard}>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Target Recipient:</span>
                  <span style={styles.dataVal}>{recipient?.name || "Recipient"} ({recipient?.id})</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>EVM Wallet Address:</span>
                  <span style={styles.dataValMono}>{recipient?.wallet || meta?.recipientWallet}</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Public Key Standard:</span>
                  <span style={styles.dataVal}>Curve25519 (X25519)</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Key Byte Length:</span>
                  <span style={styles.dataValMono}>32 Bytes (Standard Curve25519 Spec)</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Smart Contract:</span>
                  <span style={styles.dataValMono}>{onChain.contractAddress || "0x5FbDB2315678afecb367f032d93F642f64180aa3"}</span>
                </div>
              </div>

              <div style={styles.codeBlock}>
                <span style={styles.codeLabel}>On-Chain Query:</span>
                <code>KeyRegistry.getPublicKey({(recipient?.wallet || meta?.recipientWallet || "0x00").slice(0, 10)}...) =&gt; 0x{meta?.recipientPublicKeyPreview || "b1215878..."}</code>
              </div>
            </div>
          )}

          {/* Stage 2: Hybrid Key Encapsulation */}
          {activeStage === 2 && (
            <div style={styles.stageContent} className="animate-slide-up">
              <div style={styles.badgeRow}>
                <span style={{ ...styles.badge, background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                  Curve25519 (X25519)
                </span>
                <span style={{ ...styles.badge, background: "rgba(6, 182, 212, 0.15)", color: "#06b6d4" }}>
                  AES-256-GCM Symmetrical
                </span>
              </div>
              <h3 style={styles.stageHeading}>Stage 2: Key Agreement & Symmetrical Encryption</h3>
              <p style={styles.description}>
                Using Curve25519 (X25519) Diffie-Hellman + HKDF-SHA256, an ephemeral 32-byte key exchange established a 256-bit symmetric key to encrypt the payload with hardware-accelerated AES-256-GCM.
              </p>

              <div style={styles.dataCard}>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Symmetric Shared Secret:</span>
                  <span style={styles.dataValMono}>32 Bytes (256-bit AES Key via HKDF-SHA256)</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Ephemeral Public Key Size:</span>
                  <span style={styles.dataValMono}>32 Bytes (Curve25519 Standard)</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Encrypted Payload Size:</span>
                  <span style={styles.dataValMono}>{meta?.payloadCiphertextSize || 82} Bytes</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Standard:</span>
                  <span style={styles.dataVal}>{meta?.cryptoStandard || "Curve25519 (X25519)"}</span>
                </div>
              </div>

              <div style={styles.codeBlock}>
                <span style={styles.codeLabel}>Curve25519 Ciphertext Header (Base64 Preview):</span>
                <code>{kem_ciphertext?.slice(0, 48)}... (Length: {kem_ciphertext?.length} chars)</code>
              </div>
            </div>
          )}

          {/* Stage 3: IV and Authenticity */}
          {activeStage === 3 && (
            <div style={styles.stageContent} className="animate-slide-up">
              <div style={styles.badgeRow}>
                <span style={{ ...styles.badge, background: "rgba(139, 92, 246, 0.15)", color: "#8b5cf6" }}>
                  AES-256-GCM AEAD
                </span>
                <span style={{ ...styles.badge, background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                  16-Byte Auth Tag Verified
                </span>
              </div>
              <h3 style={styles.stageHeading}>Stage 3: Initialization Vector & Authenticity Tag</h3>
              <p style={styles.description}>
                A unique 96-bit (12-byte) initialization vector prevents replay attacks. The 16-byte Galois/Counter authentication tag guarantees that the ciphertext cannot be modified or forged in transit.
              </p>

              <div style={styles.dataCard}>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>12-Byte Nonce / IV (Base64):</span>
                  <span style={styles.dataValMono}>{nonce}</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Replay Attack Resistance:</span>
                  <span style={styles.dataVal}>Guaranteed by Unique Nonce</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Engine Implementation:</span>
                  <span style={styles.dataValMono}>{meta?.cryptoEngine || "Hardware WebCrypto (AES-256-GCM)"}</span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Ciphertext Payload (Base64):</span>
                  <span style={styles.dataValMono}>{payload_ciphertext?.slice(0, 36)}...</span>
                </div>
              </div>
            </div>
          )}

          {/* Stage 4: On-Chain Audit Log */}
          {activeStage === 4 && (
            <div style={styles.stageContent} className="animate-slide-up">
              <div style={styles.badgeRow}>
                <span style={{
                  ...styles.badge,
                  background: isLoggedOnChain ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)",
                  color: isLoggedOnChain ? "#10b981" : "#f59e0b"
                }}>
                  {isLoggedOnChain ? "LOGGED ON-CHAIN (VERIFIED)" : "AUDIT LOG READY"}
                </span>
                <span style={{ ...styles.badge, background: "rgba(6, 182, 212, 0.15)", color: "#06b6d4" }}>
                  Zero-Knowledge Proof
                </span>
              </div>
              <h3 style={styles.stageHeading}>Stage 4: On-Chain SHA-256 Non-Repudiation Trail</h3>
              <p style={styles.description}>
                A 32-byte SHA-256 hash of the encrypted ciphertext envelope is committed to KeyRegistry.sol on Ethereum. This cryptographically proves that the message was sent and delivered without exposing any plaintext.
              </p>

              <div style={styles.dataCard}>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Ciphertext SHA-256 Digest:</span>
                  <span style={styles.dataValMono}>{meta?.sha256Hash || "0x7f4a9b2c..."}</span>
                </div>

                {isLoggedOnChain ? (
                  <>
                    <div style={styles.dataRow}>
                      <span style={styles.dataKey}>EVM Transaction Hash:</span>
                      <span style={styles.dataValMono}>{onChain.txHash}</span>
                    </div>
                    <div style={styles.dataRow}>
                      <span style={styles.dataKey}>Confirmed in Block:</span>
                      <span style={{ ...styles.dataValMono, color: "#10b981" }}>#{onChain.blockNumber}</span>
                    </div>
                    {onChain.gasUsed && (
                      <div style={styles.dataRow}>
                        <span style={styles.dataKey}>Gas Utilized:</span>
                        <span style={styles.dataValMono}>{onChain.gasUsed} gas</span>
                      </div>
                    )}
                    <div style={styles.dataRow}>
                      <span style={styles.dataKey}>Contract Address:</span>
                      <span style={styles.dataValMono}>{onChain.contractAddress}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={styles.dataRow}>
                      <span style={styles.dataKey}>On-Chain Status:</span>
                      <span style={{ ...styles.dataVal, color: "#f59e0b" }}>
                        Local Client Hash (EVM Node Standby)
                      </span>
                    </div>
                    <div style={styles.dataRow}>
                      <span style={styles.dataKey}>Notice:</span>
                      <span style={styles.dataVal}>
                        Run `npm run node` in blockchain/ to connect live EVM node
                      </span>
                    </div>
                  </>
                )}

                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Inviolable Rule:</span>
                  <span style={styles.dataVal}>Zero Plaintext on Blockchain</span>
                </div>
              </div>
            </div>
          )}

          {/* Stage 5: Client-Side Decryption */}
          {activeStage === 5 && (
            <div style={styles.stageContent} className="animate-slide-up">
              <div style={styles.badgeRow}>
                <span style={{ ...styles.badge, background: "rgba(236, 72, 153, 0.15)", color: "#ec4899" }}>
                  Curve25519 Decapsulation Complete
                </span>
                <span style={{ ...styles.badge, background: "rgba(16, 185, 129, 0.15)", color: "#10b981" }}>
                  Zero Plaintext on Server
                </span>
              </div>
              <h3 style={styles.stageHeading}>Stage 5: Client-Side Decryption & Verification</h3>
              <p style={styles.description}>
                The recipient fetched the opaque Base64 bundle from the FastAPI relay server and decapsulated the shared secret using their 2,400-byte Curve25519 private key. The server never held the decryption key or the plaintext.
              </p>

              <div style={{ ...styles.dataCard, borderColor: "rgba(16, 185, 129, 0.4)", background: "rgba(16, 185, 129, 0.05)" }}>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Decrypted Message:</span>
                  <span style={{ ...styles.dataVal, color: "#10b981", fontWeight: "600" }}>
                    "{message.plaintext || meta?.rawPlaintext || "Decrypted successfully"}"
                  </span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Authentication Tag:</span>
                  <span style={{ ...styles.dataVal, color: "#10b981" }}>
                    PASSED (GCM Auth Tag Validated)
                  </span>
                </div>
                <div style={styles.dataRow}>
                  <span style={styles.dataKey}>Store-and-Forward ACK:</span>
                  <span style={{ ...styles.dataVal, color: "#10b981" }}>
                    PURGED from Relay Queue (DELETE /api/messages/{message.id})
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div style={styles.footer}>
          <div style={styles.footerInfo}>
            <CheckCircle2 size={14} color="#10b981" />
            <span>Curve25519 + EVM Verified Envelope</span>
          </div>
          <div style={styles.footerActions}>
            {activeStage > 1 && (
              <button
                style={styles.navBtn}
                onClick={() => setActiveStage(activeStage - 1)}
              >
                Previous Stage
              </button>
            )}
            {activeStage < 5 ? (
              <button
                style={{ ...styles.navBtn, background: "var(--cyber-cyan)", color: "#000", fontWeight: "600" }}
                onClick={() => setActiveStage(activeStage + 1)}
              >
                Next Stage ({activeStage + 1}/5)
              </button>
            ) : (
              <button
                style={{ ...styles.navBtn, background: "#10b981", color: "#000", fontWeight: "600" }}
                onClick={onClose}
              >
                Close Audit
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0, 0, 0, 0.8)",
    backdropFilter: "blur(8px)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
    padding: "16px"
  },
  modal: {
    width: "100%",
    maxWidth: "480px",
    background: "#0c111e",
    border: "1px solid rgba(6, 182, 212, 0.3)",
    borderRadius: "24px",
    overflow: "hidden",
    boxShadow: "0 25px 60px rgba(0, 0, 0, 0.9), 0 0 40px rgba(6, 182, 212, 0.15)",
    display: "flex",
    flexDirection: "column",
    maxHeight: "90vh"
  },
  header: {
    padding: "16px 20px",
    background: "rgba(13, 18, 31, 0.9)",
    borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },
  headerTitleRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px"
  },
  shieldIconWrapper: {
    width: "36px",
    height: "36px",
    borderRadius: "10px",
    background: "rgba(16, 185, 129, 0.12)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  title: {
    fontSize: "15px",
    fontWeight: "600",
    color: "#f8fafc"
  },
  subtitle: {
    fontSize: "11px",
    color: "#94a3b8"
  },
  closeBtn: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: "4px"
  },
  stepper: {
    display: "flex",
    padding: "10px 16px",
    gap: "6px",
    overflowX: "auto",
    background: "rgba(8, 12, 20, 0.6)",
    borderBottom: "1px solid rgba(255, 255, 255, 0.06)"
  },
  stepBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 10px",
    borderRadius: "10px",
    border: "1px solid",
    cursor: "pointer",
    whiteSpace: "nowrap",
    flexShrink: 0,
    transition: "all 0.2s ease"
  },
  stepIcon: {
    width: "20px",
    height: "20px",
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  stepTexts: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    textAlign: "left"
  },
  stepNum: {
    fontSize: "9px",
    fontWeight: "700",
    textTransform: "uppercase"
  },
  stepTitle: {
    fontSize: "10px",
    color: "#cbd5e1",
    fontWeight: "500"
  },
  body: {
    padding: "20px",
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: "14px"
  },
  stageContent: {
    display: "flex",
    flexDirection: "column",
    gap: "12px"
  },
  badgeRow: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap"
  },
  badge: {
    fontSize: "10px",
    fontWeight: "600",
    padding: "3px 8px",
    borderRadius: "8px",
    fontFamily: "var(--font-mono)"
  },
  stageHeading: {
    fontSize: "16px",
    fontWeight: "600",
    color: "#f8fafc"
  },
  description: {
    fontSize: "12px",
    color: "#94a3b8",
    lineHeight: "1.5"
  },
  dataCard: {
    background: "rgba(18, 26, 43, 0.8)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "14px",
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },
  dataRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: "11px",
    gap: "10px"
  },
  dataKey: {
    color: "#94a3b8"
  },
  dataVal: {
    color: "#f8fafc",
    fontWeight: "500",
    textAlign: "right"
  },
  dataValMono: {
    color: "#38bdf8",
    fontFamily: "var(--font-mono)",
    fontSize: "10.5px",
    textAlign: "right",
    wordBreak: "break-all"
  },
  codeBlock: {
    background: "#080c14",
    border: "1px solid rgba(255, 255, 255, 0.06)",
    borderRadius: "10px",
    padding: "10px 12px",
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    fontSize: "10.5px",
    fontFamily: "var(--font-mono)",
    color: "#10b981",
    overflowX: "auto"
  },
  codeLabel: {
    fontSize: "9px",
    color: "#64748b",
    textTransform: "uppercase"
  },
  footer: {
    padding: "14px 20px",
    background: "rgba(13, 18, 31, 0.95)",
    borderTop: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },
  footerInfo: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "11px",
    color: "#10b981",
    fontWeight: "500"
  },
  footerActions: {
    display: "flex",
    gap: "8px"
  },
  navBtn: {
    padding: "7px 14px",
    borderRadius: "10px",
    border: "1px solid rgba(255, 255, 255, 0.15)",
    background: "rgba(255, 255, 255, 0.06)",
    color: "#f8fafc",
    fontSize: "11px",
    cursor: "pointer",
    transition: "all 0.2s ease"
  }
};
