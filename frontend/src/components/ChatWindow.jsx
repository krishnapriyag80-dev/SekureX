import React, { useEffect, useRef } from "react";
import {
  ShieldCheck,
  Check,
  CheckCheck,
  Lock,
  Cpu,
  Clock,
  ExternalLink,
  Sparkles
} from "lucide-react";

export default function ChatWindow({
  currentUser,
  activeContact,
  messages,
  onInspectMessage
}) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div style={styles.container}>
      {/* Encryption Banner */}
      <div style={styles.banner}>
        <div style={styles.bannerIcon}>
          <Cpu size={14} color="#10b981" />
        </div>
        <div style={styles.bannerText}>
          <strong>Curve25519 End-to-End Encrypted:</strong> Messages between {currentUser.name.split(" ")[0]} and {activeContact.name.split(" ")[0]} are encrypted client-side using Curve25519 + AES-256-GCM.
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div style={styles.messagesList}>
        {messages.length === 0 ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyIconWrapper}>
              <ShieldCheck size={32} color="#06b6d4" />
            </div>
            <h4 style={styles.emptyTitle}>Zero-Knowledge Session Ready</h4>
            <p style={styles.emptyDesc}>
              No messages exchanged yet. Send your first end-to-end encrypted message to {activeContact.name.split(" ")[0]}!
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isMine = msg.senderId === currentUser.id;

            return (
              <div
                key={msg.id || idx}
                style={{
                  ...styles.bubbleRow,
                  justifyContent: isMine ? "flex-end" : "flex-start"
                }}
                className="animate-slide-up"
              >
                <div
                  style={{
                    ...styles.bubble,
                    background: isMine
                      ? "linear-gradient(135deg, rgba(6, 182, 212, 0.22) 0%, rgba(16, 185, 129, 0.22) 100%)"
                      : "rgba(19, 27, 46, 0.85)",
                    borderColor: isMine ? "rgba(6, 182, 212, 0.4)" : "rgba(255, 255, 255, 0.1)"
                  }}
                >
                  {/* Sender Name for Received */}
                  {!isMine && (
                    <div style={styles.senderHeader}>
                      <span style={styles.senderName}>{activeContact.name}</span>
                      <span style={styles.senderRole}>• Verified EVM Key</span>
                    </div>
                  )}

                  {/* Plaintext Message Body */}
                  <div style={styles.messageText}>
                    {msg.plaintext}
                  </div>

                  {/* Metadata & Trust Inspector Button */}
                  <div style={styles.metaRow}>
                    <button
                      style={styles.trustBtn}
                      onClick={() => onInspectMessage(msg)}
                      title="Inspect 5-Stage Cryptographic Envelope"
                    >
                      <ShieldCheck size={12} color="#10b981" />
                      <span>Trust Inspector</span>
                      <ExternalLink size={10} color="#10b981" />
                    </button>

                    <div style={styles.timeAndStatus}>
                      <span style={styles.time}>
                        {new Date((msg.timestamp || Date.now() / 1000) * 1000).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit"
                        })}
                      </span>
                      {isMine && (
                        <CheckCheck size={13} color="#10b981" title="Delivered via FastAPI Relay" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

const styles = {
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    background: "rgba(9, 13, 22, 0.4)",
    position: "relative"
  },
  banner: {
    margin: "10px 14px 4px 14px",
    padding: "8px 12px",
    background: "rgba(16, 185, 129, 0.08)",
    border: "1px solid rgba(16, 185, 129, 0.2)",
    borderRadius: "12px",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontSize: "10.5px",
    color: "#cbd5e1",
    lineHeight: "1.4"
  },
  bannerIcon: {
    flexShrink: 0
  },
  bannerText: {
    flex: 1
  },
  messagesList: {
    flex: 1,
    overflowY: "auto",
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: "10px"
  },
  emptyState: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    padding: "40px 20px",
    gap: "8px"
  },
  emptyIconWrapper: {
    width: "56px",
    height: "56px",
    borderRadius: "50%",
    background: "rgba(6, 182, 212, 0.1)",
    border: "1px solid rgba(6, 182, 212, 0.3)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: "4px"
  },
  emptyTitle: {
    fontSize: "14px",
    fontWeight: "600",
    color: "#f8fafc"
  },
  emptyDesc: {
    fontSize: "12px",
    color: "#94a3b8",
    maxWidth: "280px",
    lineHeight: "1.4"
  },
  bubbleRow: {
    display: "flex",
    width: "100%"
  },
  bubble: {
    maxWidth: "85%",
    borderRadius: "16px",
    padding: "10px 14px",
    border: "1px solid",
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    boxShadow: "0 4px 15px rgba(0, 0, 0, 0.3)"
  },
  senderHeader: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "10.5px"
  },
  senderName: {
    color: "#38bdf8",
    fontWeight: "600"
  },
  senderRole: {
    color: "#64748b"
  },
  messageText: {
    fontSize: "13.5px",
    color: "#f8fafc",
    lineHeight: "1.45",
    wordBreak: "break-word"
  },
  metaRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    paddingTop: "4px",
    borderTop: "1px solid rgba(255, 255, 255, 0.06)"
  },
  trustBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    background: "rgba(16, 185, 129, 0.15)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    borderRadius: "8px",
    padding: "2px 7px",
    fontSize: "10px",
    color: "#10b981",
    cursor: "pointer",
    fontWeight: "600",
    transition: "all 0.2s ease"
  },
  timeAndStatus: {
    display: "flex",
    alignItems: "center",
    gap: "4px"
  },
  time: {
    fontSize: "10px",
    color: "#94a3b8",
    fontFamily: "var(--font-mono)"
  }
};
