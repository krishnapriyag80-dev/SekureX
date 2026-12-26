import React, { useState, useRef } from "react";
import {
  FileText,
  Lock,
  Unlock,
  ShieldCheck,
  Upload,
  Download,
  Trash2,
  Check,
  AlertTriangle,
  X,
  Layers,
  Sparkles,
  ExternalLink
} from "lucide-react";
import {
  encryptFileIn64KBChunks,
  decryptFileFrom64KBChunks,
  CHUNK_SIZE
} from "../crypto/cryptoEngine";
import { blockchainService, getExplorerTxUrl } from "../services/blockchainService";

const STORAGE_VAULT_KEY = "sekurex_file_vault";

export default function EncryptedFileVaultModal({ currentUser, onClose }) {
  const [vaultFiles, setVaultFiles] = useState(() => {
    try {
      const stored = localStorage.getItem(STORAGE_VAULT_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [isProcessing, setIsProcessing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [anchoringId, setAnchoringId] = useState(null);
  const fileInputRef = useRef(null);

  const saveVault = (updated) => {
    try {
      localStorage.setItem(STORAGE_VAULT_KEY, JSON.stringify(updated));
      setVaultFiles(updated);
      return true;
    } catch (e) {
      setFeedback(`Storage error: browser localStorage quota exceeded (~5 MB limit). Remove old vault files first.`);
      console.warn("Storage quota warning:", e);
      return false;
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setFeedback(`Partitioning "${file.name}" into 64 KB streaming chunks...`);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const fileBytes = new Uint8Array(reader.result);
        const encryptedPackage = encryptFileIn64KBChunks(
          fileBytes,
          file.name,
          file.type || "application/octet-stream"
        );

        const newEntry = {
          id: `vault_${Date.now()}`,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || "application/octet-stream",
          totalChunks: encryptedPackage.totalChunks,
          merkleRootHash: encryptedPackage.merkleRootHash,
          encryptedPackage,
          anchoredOnChain: false,
          txHash: null,
          createdAt: Date.now()
        };

        const updated = [newEntry, ...vaultFiles];
        const saved = saveVault(updated);
        if (saved) {
          setFeedback(`Encrypted ${encryptedPackage.totalChunks} chunks using ChaCha20-Poly1305. Merkle Root Hash: ${encryptedPackage.merkleRootHash.slice(0, 18)}...`);
          setTimeout(() => setFeedback(""), 4000);
        }
      } catch (err) {
        setFeedback(`Encryption failed: ${err.message}`);
      } finally {
        setIsProcessing(false);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDecryptAndDownload = (entry) => {
    try {
      setFeedback(`Verifying Merkle-tree root hash for "${entry.fileName}"...`);
      const decryptedBytes = decryptFileFrom64KBChunks(entry.encryptedPackage);

      // Trigger browser file download
      const blob = new Blob([decryptedBytes], { type: entry.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = entry.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setFeedback(`Verified 100% Merkle integrity! "${entry.fileName}" downloaded.`);
      setTimeout(() => setFeedback(""), 3500);
    } catch (err) {
      alert(`Tamper Alert: ${err.message}`);
    }
  };

  const handleAnchorToLedger = async (entry) => {
    setAnchoringId(entry.id);
    try {
      const res = await blockchainService.logMessageHash(
        entry.merkleRootHash,
        currentUser?.wallet || "0x0000000000000000000000000000000000000001"
      );
      if (res.logged) {
        const updated = vaultFiles.map((f) =>
          f.id === entry.id ? { ...f, anchoredOnChain: true, txHash: res.txHash } : f
        );
        saveVault(updated);
        setFeedback(`Merkle Root anchored to KeyRegistry.sol! Tx: ${res.txHash.slice(0, 16)}...`);
      } else {
        setFeedback(`Blockchain notice: ${res.reason || "Logged to off-chain audit mirror"}`);
      }
    } catch (err) {
      setFeedback(`Anchoring notice: ${err.message}`);
    } finally {
      setAnchoringId(null);
      setTimeout(() => setFeedback(""), 4000);
    }
  };

  const handleDelete = (id) => {
    const updated = vaultFiles.filter((f) => f.id !== id);
    saveVault(updated);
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
          maxWidth: "760px",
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
              <Layers size={20} color="#10b981" />
            </div>
            <div>
              <h3 style={{ fontSize: "16px", fontWeight: "800", color: "#ffffff", letterSpacing: "0.5px" }}>
                ENCRYPTED FILE VAULT
              </h3>
              <p style={{ fontSize: "11px", color: "#64748b", margin: 0, fontFamily: "'JetBrains Mono', monospace" }}>
                64 KB Streaming AEAD (ChaCha20-Poly1305) & Merkle Tree • Paper Section III.C
              </p>
            </div>
          </div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}>
            <X size={20} />
          </button>
        </div>

        {/* Blueprint Specification Banner (Matching Report Figure 5.2.5 & 5.2.6) */}
        <div style={{ background: "rgba(16, 185, 129, 0.05)", border: "1px solid rgba(16, 185, 129, 0.2)", borderRadius: "12px", padding: "14px", marginBottom: "20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
            <Lock size={14} color="#10b981" />
            <span style={{ fontSize: "11px", fontWeight: "800", color: "#10b981", textTransform: "uppercase", letterSpacing: "0.5px" }}>
              ZERO-KNOWLEDGE ATTACHMENT VAULT
            </span>
          </div>
          <p style={{ fontSize: "11px", color: "#94a3b8", lineHeight: "1.5", margin: "0 0 10px 0" }}>
            Files are partitioned into <strong style={{ color: "#ffffff" }}>64 KB streaming AEAD chunks</strong> and encrypted with <strong style={{ color: "#ffffff" }}>ChaCha20-Poly1305</strong>. Cryptographic <strong style={{ color: "#ffffff" }}>Merkle-Tree roots</strong> are computed across chunk ciphertexts and anchored to the transparency ledger for integrity verification. <strong style={{ color: "#f59e0b" }}>Local demo note:</strong> chunk keys are stored alongside ciphertext in browser localStorage (~5 MB quota).
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ background: "rgba(16, 185, 129, 0.12)", color: "#10b981", padding: "3px 8px", borderRadius: "6px", fontSize: "10px", fontWeight: "700" }}>
              ⚡ 64 KB CHUNKS
            </span>
            <span style={{ background: "rgba(16, 185, 129, 0.12)", color: "#10b981", padding: "3px 8px", borderRadius: "6px", fontSize: "10px", fontWeight: "700" }}>
              🛡️ CHACHA20-POLY1305
            </span>
            <span style={{ background: "rgba(168, 85, 247, 0.12)", color: "#a855f7", padding: "3px 8px", borderRadius: "6px", fontSize: "10px", fontWeight: "700" }}>
              🌳 MERKLE INTEGRITY
            </span>
          </div>
        </div>

        {/* Action Button: Encrypt Document */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            style={{ display: "none" }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            style={{
              background: "linear-gradient(135deg, #10b981, #0088ff)",
              border: "none",
              borderRadius: "10px",
              padding: "10px 20px",
              color: "#05131e",
              fontWeight: "800",
              fontSize: "12px",
              cursor: isProcessing ? "wait" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              boxShadow: "0 4px 15px rgba(16, 185, 129, 0.25)"
            }}
          >
            <Upload size={14} />
            {isProcessing ? "Encrypting Chunks..." : "+ ENCRYPT DOCUMENT (64 KB MERKLE VAULT)"}
          </button>
          <span style={{ fontSize: "11px", color: "#64748b" }}>
            {vaultFiles.length} Vault Items Protected
          </span>
        </div>

        {feedback && (
          <div style={{ background: "#060d16", border: "1px solid rgba(16, 185, 129, 0.3)", borderRadius: "8px", padding: "10px 14px", marginBottom: "16px", color: "#10b981", fontSize: "11px", fontFamily: "'JetBrains Mono', monospace" }}>
            {feedback}
          </div>
        )}

        {/* Vault Files List */}
        {vaultFiles.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 20px", background: "#060d16", borderRadius: "12px", border: "1px dashed rgba(255, 255, 255, 0.1)" }}>
            <FileText size={36} color="#64748b" style={{ margin: "0 auto 12px" }} />
            <h4 style={{ fontSize: "14px", fontWeight: "700", color: "#ffffff", marginBottom: "6px" }}>
              No Vault Documents Yet
            </h4>
            <p style={{ fontSize: "12px", color: "#64748b", margin: 0 }}>
              Click "+ ENCRYPT DOCUMENT" to upload a PDF, image, or file. It will be sliced into 64 KB ChaCha20-Poly1305 chunks with Merkle root hash verification.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {vaultFiles.map((entry) => (
              <div
                key={entry.id}
                style={{
                  background: "#0c1522",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: "12px",
                  padding: "14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <FileText size={16} color="#10b981" />
                    <span style={{ fontSize: "13px", fontWeight: "700", color: "#ffffff" }}>
                      {entry.fileName}
                    </span>
                    <span style={{ fontSize: "10px", color: "#64748b", background: "#162838", padding: "2px 6px", borderRadius: "4px" }}>
                      {(entry.fileSize / 1024).toFixed(1)} KB • {entry.totalChunks} Chunks
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    style={{ background: "transparent", border: "none", color: "#f43f5e", cursor: "pointer", opacity: 0.7 }}
                    title="Remove from vault"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", fontFamily: "'JetBrains Mono', monospace", color: "#94a3b8" }}>
                  <span style={{ color: "#64748b" }}>Merkle Root:</span>
                  <span style={{ color: "#10b981" }}>{entry.merkleRootHash.slice(0, 30)}...</span>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px", paddingTop: "8px", borderTop: "1px solid rgba(255, 255, 255, 0.04)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {entry.anchoredOnChain ? (
                      <span style={{ fontSize: "11px", color: "#10b981", display: "flex", alignItems: "center", gap: "6px", fontWeight: "700" }}>
                        <ShieldCheck size={12} /> Anchored On-Chain
                        {entry.txHash && getExplorerTxUrl(blockchainService.status?.chainId, entry.txHash) && (
                          <a
                            href={getExplorerTxUrl(blockchainService.status.chainId, entry.txHash)}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: "#34d399", display: "inline-flex", alignItems: "center", gap: "2px", textDecoration: "none" }}
                          >
                            <span>View Tx</span>
                            <ExternalLink size={10} />
                          </a>
                        )}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAnchorToLedger(entry)}
                        disabled={anchoringId === entry.id}
                        style={{
                          background: "transparent",
                          border: "1px solid rgba(168, 85, 247, 0.4)",
                          borderRadius: "6px",
                          padding: "4px 10px",
                          color: "#a855f7",
                          fontSize: "11px",
                          fontWeight: "700",
                          cursor: "pointer"
                        }}
                      >
                        {anchoringId === entry.id ? "Anchoring..." : "Anchor Root On-Chain"}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDecryptAndDownload(entry)}
                    style={{
                      background: "#10b981",
                      border: "none",
                      borderRadius: "6px",
                      padding: "5px 14px",
                      color: "#05131e",
                      fontWeight: "800",
                      fontSize: "11px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px"
                    }}
                  >
                    <Download size={12} />
                    Verify & Download
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
