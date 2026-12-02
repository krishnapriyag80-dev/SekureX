import React from "react";
import {
  MessageSquare,
  ShieldCheck,
  FlaskConical,
  Key,
  FileText,
  Activity,
  ArrowRight,
  Sparkles
} from "lucide-react";

export default function Dashboard({
  onNavigate,
  onOpenTrustInspector
}) {
  const cards = [
    {
      id: "chat",
      icon: MessageSquare,
      title: "Secure Messenger",
      badge: "REAL-TIME E2EE",
      badgeColor: "#00f2fe",
      description: "Client-side hybrid encryption (Curve25519 + AES-256-GCM) with zero-knowledge relay storage.",
      action: () => onNavigate("chat")
    },
    {
      id: "inspector",
      icon: ShieldCheck,
      title: "Trust Inspector",
      badge: "5-STAGE AUDIT",
      badgeColor: "#10b981",
      description: "Step-by-step cryptographic verification of public keys, 12-byte nonces, auth tags, and on-chain digests.",
      action: onOpenTrustInspector
    },
    {
      id: "lab",
      icon: FlaskConical,
      title: "Attack Simulation Lab",
      badge: "THREAT LAB",
      badgeColor: "#f43f5e",
      description: "Interactive sandbox testing defenses against payload bit-flipping, rogue key MITM, and replay attacks.",
      action: () => onNavigate("lab")
    },
    {
      id: "keys",
      icon: Key,
      title: "Public Key Registry",
      badge: "Curve25519",
      badgeColor: "#8b5cf6",
      description: "View 1,184-byte Curve25519 public keys, rotate keypairs, and verify identities on KeyRegistry.sol.",
      action: () => onNavigate("keys")
    },
    {
      id: "audit",
      icon: FileText,
      title: "On-Chain Audit Ledger",
      badge: "NON-REPUDIATION",
      badgeColor: "#f59e0b",
      description: "Inspect immutable 32-byte SHA-256 message digests anchored to the smart contract with block timestamps.",
      action: () => onNavigate("audit")
    },
    {
      id: "telemetry",
      icon: Activity,
      title: "Crypto Telemetry",
      badge: "BENCHMARK",
      badgeColor: "#38bdf8",
      description: "Run 25-cycle Curve25519 encapsulation benchmarks and inspect live relay queue performance.",
      action: () => onNavigate("telemetry")
    }
  ];

  return (
    <div style={styles.container} className="dashboard-container animate-slide-up">
      {/* 1. Centered Hero Section */}
      <section style={styles.heroSection} className="dashboard-hero">
        <div style={styles.heroBadge}>
          <Sparkles size={11} color="#00f2fe" />
          <span>NEXT-GEN END-TO-END PLATFORM</span>
        </div>

        <h1 style={styles.heroHeadline} className="dashboard-hero-title">
          End-to-End Sovereign{" "}
          <span style={styles.gradientText}>Communication</span>
        </h1>

        <p style={styles.heroSubtitle} className="dashboard-hero-desc">
          End-to-end zero-knowledge end-to-end encryption with client-side Curve25519 and tamper-proof blockchain audit trails.
        </p>

        <div style={styles.heroActions} className="dashboard-hero-actions">
          <button
            style={styles.heroPrimaryBtn}
            onClick={() => onNavigate("register")}
          >
            <Sparkles size={14} />
            <span>Register Sovereign Enclave</span>
          </button>
          <button
            style={styles.heroSecondaryBtn}
            onClick={() => onNavigate("chat")}
          >
            <MessageSquare size={14} />
            <span>Launch Messenger</span>
          </button>
        </div>
      </section>

      {/* 2. Section Subheader */}
      <div style={styles.subHeaderRow}>
        <span style={styles.subHeaderText}>CRYPTOGRAPHIC MODULES & OPERATIONS</span>
      </div>

      {/* 3. 3-Column Card Grid (Matching Figure 5.2.2) */}
      <div className="cards-grid-3col">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.id}
              style={styles.card}
              onClick={card.action}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "rgba(0, 242, 254, 0.35)";
                e.currentTarget.style.transform = "translateY(-2px)";
                e.currentTarget.style.background = "#101a2f";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.08)";
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.background = "#0c1322";
              }}
            >
              {/* Top Row: Left Icon in dark-glass + Right Mini-Pill Badge */}
              <div style={styles.cardTopRow}>
                <div style={styles.iconBox}>
                  <Icon size={17} color={card.badgeColor} />
                </div>
                <span
                  style={{
                    ...styles.miniBadge,
                    color: card.badgeColor,
                    borderColor: `${card.badgeColor}35`,
                    background: `${card.badgeColor}12`
                  }}
                >
                  {card.badge}
                </span>
              </div>

              {/* Title & Concise Description */}
              <div style={styles.cardContent}>
                <h3 style={styles.cardTitle}>{card.title}</h3>
                <p style={styles.cardDesc}>{card.description}</p>
              </div>

              {/* Bottom Footer: Left "EXPLORE MODULE", Right Arrow Button */}
              <div style={styles.cardFooter}>
                <span style={styles.exploreText}>EXPLORE MODULE</span>
                <div style={styles.arrowBox}>
                  <ArrowRight size={13} color="#ffffff" />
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
    padding: "36px 48px 60px 48px",
    display: "flex",
    flexDirection: "column",
    maxWidth: "1360px",
    margin: "0 auto",
    width: "100%"
  },
  heroSection: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    padding: "44px 20px 48px 20px",
    maxWidth: "800px",
    margin: "0 auto"
  },
  heroBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "11px",
    fontWeight: "700",
    fontFamily: "var(--font-mono)",
    color: "#00f2fe",
    background: "rgba(0, 242, 254, 0.06)",
    border: "1px solid rgba(0, 242, 254, 0.28)",
    padding: "4px 12px",
    borderRadius: "20px",
    letterSpacing: "0.8px",
    marginBottom: "18px",
    boxShadow: "0 0 16px rgba(0, 242, 254, 0.12)"
  },
  heroHeadline: {
    fontSize: "44px",
    fontWeight: "800",
    color: "#ffffff",
    lineHeight: "1.15",
    letterSpacing: "-0.8px",
    marginBottom: "14px"
  },
  gradientText: {
    background: "linear-gradient(135deg, #00f2fe 0%, #38bdf8 100%)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent"
  },
  heroSubtitle: {
    fontSize: "15px",
    color: "#94a3b8",
    lineHeight: "1.6",
    maxWidth: "600px",
    marginBottom: "24px"
  },
  heroActions: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
    justifyContent: "center"
  },
  heroPrimaryBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    background: "#00f2fe",
    color: "#06080f",
    border: "none",
    borderRadius: "12px",
    padding: "10px 20px",
    fontSize: "12.5px",
    fontWeight: "700",
    letterSpacing: "0.3px",
    cursor: "pointer",
    boxShadow: "0 0 20px rgba(0, 242, 254, 0.25)",
    transition: "all 0.2s ease"
  },
  heroSecondaryBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    background: "rgba(255, 255, 255, 0.05)",
    color: "#ffffff",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "12px",
    padding: "10px 18px",
    fontSize: "12.5px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "all 0.2s ease"
  },
  subHeaderRow: {
    marginBottom: "18px",
    paddingLeft: "2px"
  },
  subHeaderText: {
    fontSize: "11.5px",
    fontWeight: "700",
    fontFamily: "var(--font-mono)",
    color: "#00f2fe",
    letterSpacing: "1.2px",
    textTransform: "uppercase"
  },
  card: {
    background: "#0c1322",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "16px",
    padding: "24px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    minHeight: "216px",
    cursor: "pointer",
    transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
    position: "relative"
  },
  cardTopRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "16px"
  },
  iconBox: {
    width: "38px",
    height: "38px",
    borderRadius: "10px",
    background: "#111a2e",
    border: "1px solid rgba(255, 255, 255, 0.07)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  miniBadge: {
    fontSize: "9px",
    fontWeight: "700",
    fontFamily: "var(--font-mono)",
    padding: "3px 8px",
    borderRadius: "6px",
    border: "1px solid",
    letterSpacing: "0.4px"
  },
  cardContent: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    marginBottom: "20px"
  },
  cardTitle: {
    fontSize: "18px",
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: "0.1px"
  },
  cardDesc: {
    fontSize: "13px",
    color: "#94a3b8",
    lineHeight: "1.5"
  },
  cardFooter: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    borderTop: "1px solid rgba(255, 255, 255, 0.05)",
    paddingTop: "14px",
    marginTop: "auto"
  },
  exploreText: {
    fontSize: "10.5px",
    fontWeight: "700",
    fontFamily: "var(--font-mono)",
    color: "#64748b",
    letterSpacing: "0.8px"
  },
  arrowBox: {
    width: "28px",
    height: "28px",
    borderRadius: "8px",
    background: "rgba(255, 255, 255, 0.04)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "background 0.2s ease"
  }
};
