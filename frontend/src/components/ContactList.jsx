import React from "react";
import { CheckCircle2, ShieldCheck, Lock } from "lucide-react";

export default function ContactList({
  currentUser,
  contacts,
  activeContact,
  onSelectContact
}) {
  return (
    <div style={styles.container}>
      <div style={styles.headerRow}>
        <span style={styles.title}>Secure Peers (EVM Verified)</span>
        <span style={styles.countBadge}>{contacts.length} Available</span>
      </div>

      <div style={styles.list}>
        {contacts.map((contact) => {
          const isSelected = activeContact && activeContact.id === contact.id;
          return (
            <div
              key={contact.id}
              style={{
                ...styles.contactCard,
                borderColor: isSelected ? "var(--cyber-cyan)" : "rgba(255, 255, 255, 0.08)",
                background: isSelected ? "rgba(6, 182, 212, 0.12)" : "rgba(19, 27, 46, 0.6)"
              }}
              onClick={() => onSelectContact(contact)}
            >
              <div style={styles.avatarWrapper}>
                <span style={styles.avatar}>{contact.avatar}</span>
                <span style={styles.onlineDot} />
              </div>

              <div style={styles.info}>
                <div style={styles.nameRow}>
                  <span style={styles.name}>{contact.name}</span>
                  {isSelected && <span style={styles.activeTag}>Chatting</span>}
                </div>

                <div style={styles.metaRow}>
                  <span style={styles.keyTag}>
                    <Lock size={10} color="#06b6d4" />
                    Curve25519
                  </span>
                  <span style={styles.blockTag}>
                    Block #{contact.contractBlock}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const styles = {
  container: {
    padding: "8px 14px",
    background: "rgba(10, 14, 24, 0.7)",
    borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
    display: "flex",
    flexDirection: "column",
    gap: "6px"
  },
  headerRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center"
  },
  title: {
    fontSize: "10px",
    textTransform: "uppercase",
    letterSpacing: "0.6px",
    color: "#64748b",
    fontWeight: "600"
  },
  countBadge: {
    fontSize: "10px",
    color: "#06b6d4",
    fontFamily: "var(--font-mono)"
  },
  list: {
    display: "flex",
    gap: "8px",
    overflowX: "auto",
    paddingBottom: "4px"
  },
  contactCard: {
    minWidth: "180px",
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    gap: "10px",
    padding: "8px 12px",
    borderRadius: "14px",
    border: "1px solid",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  avatarWrapper: {
    position: "relative"
  },
  avatar: {
    fontSize: "20px"
  },
  onlineDot: {
    position: "absolute",
    bottom: "-2px",
    right: "-2px",
    width: "8px",
    height: "8px",
    background: "#10b981",
    borderRadius: "50%",
    border: "2px solid #0d121f"
  },
  info: {
    display: "flex",
    flexDirection: "column",
    gap: "2px",
    overflow: "hidden"
  },
  nameRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "4px"
  },
  name: {
    fontSize: "12px",
    fontWeight: "600",
    color: "#f8fafc",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis"
  },
  activeTag: {
    fontSize: "9px",
    color: "#06b6d4",
    fontWeight: "600"
  },
  metaRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "10px",
    fontFamily: "var(--font-mono)"
  },
  keyTag: {
    display: "inline-flex",
    alignItems: "center",
    gap: "2px",
    color: "#06b6d4"
  },
  blockTag: {
    color: "#64748b"
  }
};
