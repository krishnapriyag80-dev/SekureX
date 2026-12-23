import React, { useState } from "react";
import {
  Shield,
  ShieldCheck,
  KeyRound,
  Sliders,
  Copy,
  Check,
  Plus,
  Trash2,
  X,
  AlertTriangle,
  Sparkles,
  Download
} from "lucide-react";
import { splitSecretShamir, recoverSecretShamir } from "../crypto/cryptoEngine";

export default function GuardianRecoveryModal({ currentUser, onClose, onIdentityRestored }) {
  const [activeTab, setActiveTab] = useState("split"); // "split" | "reconstruct"
  const [thresholdM, setThresholdM] = useState(3);
  const [totalSharesN, setTotalSharesN] = useState(5);
  const [generatedShares, setGeneratedShares] = useState([]);
  const [copiedIndex, setCopiedIndex] = useState(null);

  // Reconstruction state
  const [sharesToRecover, setSharesToRecover] = useState(["", "", ""]);
  const [reconstructResult, setReconstructResult] = useState(null);
  const [reconstructError, setReconstructError] = useState("");

  const [splitError, setSplitError] = useState("");

  const handleGenerateShares = () => {
    setSplitError("");
    try {
      // Split the user's actual 32-byte private key (never fall back to public ID or dummy seed)
      const privateKeySecret =
        currentUser?.privateKeyHex ||
        currentUser?.privateKeyBase64 ||
        "";
      if (!privateKeySecret) {
        setSplitError("Private key is not unlocked in memory. Please unlock your enclave first.");
        return;
      }
      const shares = splitSecretShamir(privateKeySecret, thresholdM, totalSharesN);
      setGeneratedShares(shares);
    } catch (err) {
      setSplitError(err.message || "Failed to generate Shamir shares.");
      console.error("Shamir split error:", err);
    }
  };

  const copyShare = (shareText, idx) => {
    navigator.clipboard?.writeText(shareText);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleAddShareField = () => {
    setSharesToRecover((prev) => [...prev, ""]);
  };

  const handleRemoveShareField = (index) => {
    setSharesToRecover((prev) => prev.filter((_, i) => i !== index));
  };

  const handleShareChange = (index, value) => {
    setSharesToRecover((prev) => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
    setReconstructError("");
    setReconstructResult(null);
  };

  const validPastedShares = sharesToRecover.filter((s) => s.trim().startsWith("CYP-SHARE-") || s.trim().startsWith("SEK-SHARE-"));

  const handleReconstruct = () => {
    setReconstructError("");
    setReconstructResult(null);
    try {
      if (validPastedShares.length < thresholdM) {
        throw new Error(`Threshold not reached: You provided ${validPastedShares.length} valid share(s), but threshold requires at least ${thresholdM}.`);
      }
      const restored = recoverSecretShamir(validPastedShares, thresholdM);
      setReconstructResult(restored);
      if (onIdentityRestored) {
        onIdentityRestored(restored);
      }
    } catch (err) {
      setReconstructError(err.message || "Failed to reconstruct secret identity.");
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.85)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 130,
        padding: "20px"
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "680px",
          background: "#0a131f",
          border: "1px solid rgba(16, 185, 129, 0.35)",
          borderRadius: "20px",
          padding: "26px",
          boxShadow: "0 20px 50px rgba(0,0,0,0.6)",
          maxHeight: "90vh",
          overflowY: "auto"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: "rgba(16, 185, 129, 0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ShieldCheck size={20} color="#10b981" />
            </div>
            <div>
              <h3 style={{ fontSize: "16px", fontWeight: "800", color: "#ffffff", letterSpacing: "0.5px" }}>
                GUARDIAN SOCIAL RECOVERY
              </h3>
              <p style={{ fontSize: "11px", color: "#64748b", margin: 0, fontFamily: "'JetBrains Mono', monospace" }}>
                (M, N) Threshold Shamir Secret Sharing over GF(257) • Paper Section III.D
              </p>
            </div>
          </div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}>
            <X size={20} />
          </button>
        </div>

        {/* Info Banner */}
        <div style={{ background: "rgba(16, 185, 129, 0.05)", border: "1px solid rgba(16, 185, 129, 0.2)", borderRadius: "10px", padding: "10px 14px", marginBottom: "18px", fontSize: "11px", color: "#94a3b8", lineHeight: "1.5" }}>
          <strong style={{ color: "#10b981" }}>Zero-Custody Identity Resilience:</strong> Partition your sovereign master hardware identity root into <span style={{ color: "#ffffff" }}>N guardian shares</span>. Once the threshold <span style={{ color: "#ffffff" }}>M</span> is met, your identity root is mathematically reconstructed in memory without backdoors.
        </div>

        {/* Tab Navigation (Matching Report Figure 5.2.7 & Figure 5.8) */}
        <div style={{ display: "flex", background: "#060d16", borderRadius: "10px", padding: "4px", marginBottom: "20px" }}>
          <button
            type="button"
            onClick={() => setActiveTab("split")}
            style={{
              flex: 1,
              padding: "10px",
              borderRadius: "8px",
              border: "none",
              background: activeTab === "split" ? "#10b981" : "transparent",
              color: activeTab === "split" ? "#05131e" : "#94a3b8",
              fontSize: "12px",
              fontWeight: "800",
              cursor: "pointer",
              transition: "all 0.2s ease"
            }}
          >
            SPLIT ROOT IDENTITY
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("reconstruct")}
            style={{
              flex: 1,
              padding: "10px",
              borderRadius: "8px",
              border: "none",
              background: activeTab === "reconstruct" ? "#10b981" : "transparent",
              color: activeTab === "reconstruct" ? "#05131e" : "#94a3b8",
              fontSize: "12px",
              fontWeight: "800",
              cursor: "pointer",
              transition: "all 0.2s ease"
            }}
          >
            RECONSTRUCT IDENTITY
          </button>
        </div>

        {/* TAB 1: SPLIT ROOT IDENTITY (Figure 5.2.7) */}
        {activeTab === "split" && (
          <div>
            <div style={{ marginBottom: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                <span style={{ fontSize: "12px", color: "#94a3b8", fontWeight: "600" }}>Required Threshold (M)</span>
                <span style={{ fontSize: "12px", color: "#10b981", fontWeight: "800", fontFamily: "'JetBrains Mono', monospace" }}>
                  {thresholdM} Guardians
                </span>
              </div>
              <input
                type="range"
                min="2"
                max={Math.min(7, totalSharesN)}
                value={thresholdM}
                onChange={(e) => setThresholdM(parseInt(e.target.value, 10))}
                style={{ width: "100%", accentColor: "#10b981", cursor: "pointer" }}
              />
            </div>

            <div style={{ marginBottom: "20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                <span style={{ fontSize: "12px", color: "#94a3b8", fontWeight: "600" }}>Total Guardian Shares (N)</span>
                <span style={{ fontSize: "12px", color: "#10b981", fontWeight: "800", fontFamily: "'JetBrains Mono', monospace" }}>
                  {totalSharesN} Shares
                </span>
              </div>
              <input
                type="range"
                min={thresholdM}
                max="10"
                value={totalSharesN}
                onChange={(e) => setTotalSharesN(parseInt(e.target.value, 10))}
                style={{ width: "100%", accentColor: "#10b981", cursor: "pointer" }}
              />
            </div>

            <button
              type="button"
              onClick={handleGenerateShares}
              style={{
                width: "100%",
                padding: "14px",
                borderRadius: "12px",
                border: "none",
                background: "linear-gradient(135deg, #10b981, #0088ff)",
                color: "#05131e",
                fontWeight: "900",
                fontSize: "13px",
                cursor: "pointer",
                marginBottom: "20px",
                letterSpacing: "0.5px"
              }}
            >
              &lt; GENERATE {thresholdM} OF {totalSharesN} GUARDIAN SHARES &gt;
            </button>

            {splitError && (
              <div style={{ marginBottom: "16px", background: "rgba(244, 63, 94, 0.1)", border: "1px solid #f43f5e", borderRadius: "8px", padding: "10px", color: "#f43f5e", fontSize: "12px" }}>
                {splitError}
              </div>
            )}

            {/* Generated Armored Shares */}
            {generatedShares.length > 0 && (
              <div style={{ background: "#060d16", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: "12px", padding: "16px" }}>
                <div style={{ fontSize: "12px", fontWeight: "700", color: "#10b981", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <ShieldCheck size={14} /> {totalSharesN} Armored Shares Derived (Distribute 1 share to each trusted guardian)
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "200px", overflowY: "auto" }}>
                  {generatedShares.map((share, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "8px 12px",
                        background: "#0c1522",
                        border: "1px solid rgba(16, 185, 129, 0.15)",
                        borderRadius: "8px"
                      }}
                    >
                      <span style={{ fontSize: "11px", fontFamily: "'JetBrains Mono', monospace", color: "#10b981", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "480px" }}>
                        {share}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyShare(share, idx)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: copiedIndex === idx ? "#10b981" : "#94a3b8",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "11px"
                        }}
                      >
                        {copiedIndex === idx ? <Check size={13} /> : <Copy size={13} />}
                        {copiedIndex === idx ? "Copied" : "Copy"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: RECONSTRUCT IDENTITY (Figure 5.8) */}
        {activeTab === "reconstruct" && (
          <div>
            <div style={{ background: "rgba(16, 185, 129, 0.05)", border: "1px solid rgba(16, 185, 129, 0.2)", borderRadius: "10px", padding: "12px", marginBottom: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <span style={{ fontSize: "12px", fontWeight: "700", color: "#10b981" }}>
                  SOVEREIGN IDENTITY RECONSTRUCTION
                </span>
                <span style={{ fontSize: "11px", fontWeight: "800", color: validPastedShares.length >= thresholdM ? "#10b981" : "#f59e0b", fontFamily: "'JetBrains Mono', monospace" }}>
                  Collected Shares: {validPastedShares.length} / {thresholdM}
                </span>
              </div>
              <p style={{ fontSize: "11px", color: "#94a3b8", margin: 0 }}>
                Collect and enter any {thresholdM} guardian shares. The identity root is mathematically reconstructed in memory only.
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "16px" }}>
              {sharesToRecover.map((share, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <input
                    type="text"
                    value={share}
                    onChange={(e) => handleShareChange(idx, e.target.value)}
                    placeholder={`Paste Armored Share (SEK-SHARE-${idx + 1}-${thresholdM}-...)...`}
                    style={{
                      flex: 1,
                      background: "#060d16",
                      border: "1px solid rgba(16, 185, 129, 0.25)",
                      borderRadius: "8px",
                      padding: "10px 12px",
                      color: "#10b981",
                      fontSize: "11px",
                      fontFamily: "'JetBrains Mono', monospace",
                      outline: "none"
                    }}
                  />
                  {sharesToRecover.length > 2 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveShareField(idx)}
                      style={{ background: "transparent", border: "none", color: "#f43f5e", cursor: "pointer" }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <button
                type="button"
                onClick={handleAddShareField}
                style={{
                  background: "transparent",
                  border: "1px dashed rgba(16, 185, 129, 0.4)",
                  borderRadius: "8px",
                  padding: "8px 14px",
                  color: "#10b981",
                  fontSize: "11px",
                  fontWeight: "700",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <Plus size={14} /> Add Another Share Slot
              </button>
            </div>

            <button
              type="button"
              onClick={handleReconstruct}
              disabled={validPastedShares.length < thresholdM}
              style={{
                width: "100%",
                padding: "14px",
                borderRadius: "12px",
                border: "none",
                background: validPastedShares.length >= thresholdM ? "#10b981" : "#1e293b",
                color: validPastedShares.length >= thresholdM ? "#05131e" : "#64748b",
                fontWeight: "900",
                fontSize: "13px",
                cursor: validPastedShares.length >= thresholdM ? "pointer" : "not-allowed"
              }}
            >
              RECONSTRUCT MASTER IDENTITY
            </button>

            {reconstructError && (
              <div style={{ marginTop: "14px", background: "rgba(244, 63, 94, 0.1)", border: "1px solid #f43f5e", borderRadius: "8px", padding: "10px", color: "#f43f5e", fontSize: "12px" }}>
                {reconstructError}
              </div>
            )}

            {reconstructResult && (
              <div style={{ marginTop: "14px", background: "rgba(16, 185, 129, 0.12)", border: "1px solid #10b981", borderRadius: "10px", padding: "14px" }}>
                <div style={{ color: "#10b981", fontWeight: "800", fontSize: "13px", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <ShieldCheck size={16} /> Sovereign Identity Restored Successfully!
                </div>
                <div style={{ fontSize: "11px", color: "#94a3b8", fontFamily: "'JetBrains Mono', monospace" }}>
                  Identity Root: <span style={{ color: "#ffffff" }}>{reconstructResult}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
