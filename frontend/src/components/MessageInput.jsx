import React, { useState } from "react";
import { Send, Lock, Hash, ShieldCheck, Cpu } from "lucide-react";

export default function MessageInput({
  onSendMessage,
  activeContact,
  isSending
}) {
  const [text, setText] = useState("");
  const [auditLogEnabled, setAuditLogEnabled] = useState(true);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!text.trim() || isSending) return;
    onSendMessage(text.trim(), auditLogEnabled);
    setText("");
  };

  return (
    <div style={styles.container}>
      {/* Controls Bar: On-Chain Audit Toggle & Cryptography Indicators */}
      <div style={styles.controlsRow}>
        <div style={styles.cryptoIndicators}>
          <span style={styles.indicatorBadge}>
            <Cpu size={10} color="#10b981" />
            Curve25519
          </span>
          <span style={styles.indicatorBadge}>
            <Lock size={10} color="#06b6d4" />
            AES-256-GCM
          </span>
        </div>

        {/* Audit Log Switch */}
        <label style={styles.auditToggleLabel}>
          <input
            type="checkbox"
            checked={auditLogEnabled}
            onChange={(e) => setAuditLogEnabled(e.target.checked)}
            style={styles.checkbox}
          />
          <Hash size={11} color={auditLogEnabled ? "#f59e0b" : "#64748b"} />
          <span style={{
            ...styles.auditText,
            color: auditLogEnabled ? "#f59e0b" : "#64748b"
          }}>
            On-Chain Audit Log
          </span>
        </label>
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} style={styles.form}>
        <input
          type="text"
          style={styles.input}
          placeholder={`Encrypted message to ${activeContact.name.split(" ")[0]}...`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={isSending}
        />

        <button
          type="submit"
          style={{
            ...styles.sendBtn,
            opacity: text.trim() && !isSending ? 1 : 0.45,
            cursor: text.trim() && !isSending ? "pointer" : "not-allowed"
          }}
          disabled={!text.trim() || isSending}
        >
          {isSending ? (
            <span style={styles.sendingSpinner}>🔒 Encrypting...</span>
          ) : (
            <>
              <span>Send</span>
              <Send size={14} />
            </>
          )}
        </button>
      </form>
    </div>
  );
}

const styles = {
  container: {
    padding: "10px 14px 14px 14px",
    background: "rgba(13, 18, 31, 0.95)",
    borderTop: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },
  controlsRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },
  cryptoIndicators: {
    display: "flex",
    gap: "6px"
  },
  indicatorBadge: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "9.5px",
    fontFamily: "var(--font-mono)",
    color: "#94a3b8",
    background: "rgba(255, 255, 255, 0.05)",
    padding: "2px 6px",
    borderRadius: "6px"
  },
  auditToggleLabel: {
    display: "flex",
    alignItems: "center",
    gap: "5px",
    fontSize: "10px",
    cursor: "pointer",
    userSelect: "none"
  },
  checkbox: {
    accentColor: "#f59e0b",
    cursor: "pointer"
  },
  auditText: {
    fontWeight: "500",
    fontFamily: "var(--font-mono)"
  },
  form: {
    display: "flex",
    gap: "8px"
  },
  input: {
    flex: 1,
    background: "rgba(18, 26, 43, 0.8)",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "14px",
    padding: "10px 14px",
    fontSize: "13px",
    color: "#f8fafc",
    outline: "none",
    transition: "border-color 0.2s ease"
  },
  sendBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "0 16px",
    borderRadius: "14px",
    border: "none",
    background: "linear-gradient(135deg, #06b6d4 0%, #10b981 100%)",
    color: "#000",
    fontWeight: "700",
    fontSize: "12.5px",
    transition: "all 0.2s ease"
  },
  sendingSpinner: {
    fontSize: "11px",
    fontWeight: "600"
  }
};
