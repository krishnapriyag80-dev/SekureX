import React from "react";
import {
  ShieldCheck,
  Home,
  MessageSquare,
  Shield,
  FlaskConical,
  Key,
  FileText,
  Activity,
  ChevronLeft,
  ChevronRight,
  Lock,
  UserPlus
} from "lucide-react";

export default function Sidebar({
  activeTab,
  onSelectTab,
  currentUser,
  onSwitchUser,
  users,
  isCollapsed,
  onToggleCollapse,
  isOpen,
  onCloseMobile,
  onLockEnclave
}) {
  const navItems = [
    { id: "dashboard", label: "Home", icon: Home },
    { id: "chat", label: "Secure Messenger", icon: MessageSquare },
    { id: "inspector", label: "Trust Inspector", icon: Shield },
    { id: "lab", label: "Attack Lab", icon: FlaskConical },
    { id: "keys", label: "Key Registry", icon: Key },
    { id: "audit", label: "On-Chain Ledger", icon: FileText },
    { id: "telemetry", label: "Telemetry", icon: Activity },
    { id: "register", label: "Register Enclave", icon: UserPlus }
  ];

  const displayName = currentUser?.name ? currentUser.name.split(" ")[0] : "Operative";
  const displayWallet = currentUser?.wallet
    ? `${currentUser.wallet.slice(0, 6)}...${currentUser.wallet.slice(-4)}`
    : (currentUser?.sovereignId ? `${currentUser.sovereignId.slice(0, 10)}...` : "0x0000...0000");
  const displayAvatar = currentUser?.avatar || "🛡️";

  return (
    <aside
      className={`console-sidebar ${isCollapsed ? "collapsed" : ""} ${isOpen ? "open" : ""}`}
    >
      {/* Top Header: Logo + Collapse Icon */}
      <div>
        <div style={isCollapsed ? styles.headerCollapsed : styles.headerExpanded}>
          <div style={styles.brandGroup} onClick={() => onSelectTab("dashboard")}>
            <div style={styles.shieldIconWrapper}>
              <ShieldCheck size={18} color="#00f2fe" />
            </div>
            {!isCollapsed && <span style={styles.brandText}>Sekurex</span>}
          </div>

          <button
            style={styles.collapseBtn}
            onClick={onToggleCollapse}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <ChevronRight size={14} color="#94a3b8" />
            ) : (
              <ChevronLeft size={14} color="#94a3b8" />
            )}
          </button>
        </div>

        {/* Clean Navigation List */}
        <nav style={styles.nav}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                style={{
                  ...styles.navItem,
                  background: isActive ? "rgba(0, 242, 254, 0.08)" : "transparent",
                  border: isActive ? "1px solid rgba(0, 242, 254, 0.3)" : "1px solid transparent",
                  color: isActive ? "#00f2fe" : "#94a3b8",
                  justifyContent: isCollapsed ? "center" : "flex-start",
                  padding: isCollapsed ? "10px 0" : "9px 12px"
                }}
                onClick={() => {
                  onSelectTab(item.id);
                  if (onCloseMobile) onCloseMobile();
                }}
                title={isCollapsed ? item.label : undefined}
              >
                <div style={{ ...styles.iconBox, color: isActive ? "#00f2fe" : "#94a3b8" }}>
                  <Icon size={16} />
                </div>
                {!isCollapsed && <span style={styles.navLabel}>{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Compact User Profile Pill */}
      <div style={isCollapsed ? styles.profilePillCollapsed : styles.profilePillExpanded}>
        {!isCollapsed ? (
          <>
            <div style={styles.profileRow}>
              <div style={styles.avatarBox}>{displayAvatar}</div>
              <div style={styles.userMeta}>
                <span style={styles.userName}>{displayName}</span>
                <span style={styles.walletSnippet}>{displayWallet}</span>
              </div>
            </div>
            {users && Object.keys(users).length > 1 && (
              <div style={styles.switchRow}>
                <select
                  style={styles.personaSelect}
                  value={currentUser?.id || ""}
                  onChange={(e) => onSwitchUser(e.target.value)}
                >
                  {Object.values(users).map((u) => (
                    <option key={u.id} value={u.id}>
                      Switch: {(u.name || u.alias || "User").split(" ")[0]} ({(u.role || "Node").split(" ")[0]})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {onLockEnclave && (
              <button
                type="button"
                style={styles.lockSidebarBtn}
                onClick={onLockEnclave}
                title="Lock Enclave / Switch Sovereign Profile"
              >
                <Lock size={12} color="#00f2fe" />
                <span>Lock / Switch Profile</span>
              </button>
            )}
          </>
        ) : (
          <div
            style={styles.avatarBoxCollapsed}
            title={`Lock / Switch Persona (${currentUser?.name || "Operative"})`}
            onClick={onLockEnclave || (() => {
              const allUsers = Object.values(users || {});
              if (allUsers.length > 1) {
                const nextIndex = (allUsers.findIndex((u) => u.id === currentUser?.id) + 1) % allUsers.length;
                onSwitchUser(allUsers[nextIndex].id);
              }
            })}
          >
            {displayAvatar}
          </div>
        )}
      </div>
    </aside>
  );
}

const styles = {
  sidebar: {
    height: "100vh",
    position: "sticky",
    top: 0
  },
  headerExpanded: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: "26px",
    padding: "0 4px"
  },
  headerCollapsed: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "12px",
    marginBottom: "26px"
  },
  brandGroup: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    cursor: "pointer"
  },
  shieldIconWrapper: {
    width: "30px",
    height: "30px",
    borderRadius: "8px",
    background: "rgba(0, 242, 254, 0.1)",
    border: "1px solid rgba(0, 242, 254, 0.25)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  brandText: {
    fontSize: "17px",
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: "0.2px"
  },
  collapseBtn: {
    width: "28px",
    height: "28px",
    borderRadius: "8px",
    background: "rgba(255, 255, 255, 0.04)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    transition: "background 0.2s ease"
  },
  nav: {
    display: "flex",
    flexDirection: "column",
    gap: "5px"
  },
  navItem: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    borderRadius: "10px",
    cursor: "pointer",
    transition: "all 0.18s ease",
    fontSize: "13px",
    fontWeight: "500",
    textAlign: "left",
    width: "100%"
  },
  iconBox: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0
  },
  navLabel: {
    letterSpacing: "0.1px",
    whiteSpace: "nowrap"
  },
  profilePillExpanded: {
    background: "#0c1322",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "14px",
    padding: "12px",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },
  profileRow: {
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  avatarBox: {
    fontSize: "20px",
    width: "34px",
    height: "34px",
    borderRadius: "50%",
    background: "rgba(255, 255, 255, 0.05)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "1px solid rgba(0, 242, 254, 0.25)"
  },
  avatarBoxCollapsed: {
    fontSize: "20px",
    width: "38px",
    height: "38px",
    borderRadius: "50%",
    background: "#0c1322",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "1px solid rgba(0, 242, 254, 0.3)",
    cursor: "pointer",
    margin: "0 auto"
  },
  userMeta: {
    display: "flex",
    flexDirection: "column",
    overflow: "hidden"
  },
  userName: {
    fontSize: "12.5px",
    fontWeight: "600",
    color: "#ffffff"
  },
  walletSnippet: {
    fontSize: "10px",
    fontFamily: "var(--font-mono)",
    color: "#64748b"
  },
  switchRow: {
    borderTop: "1px solid rgba(255, 255, 255, 0.06)",
    paddingTop: "6px"
  },
  personaSelect: {
    width: "100%",
    background: "transparent",
    color: "#00f2fe",
    border: "none",
    fontSize: "10.5px",
    fontFamily: "var(--font-sans)",
    outline: "none",
    cursor: "pointer",
    fontWeight: "500"
  },
  lockSidebarBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "6px",
    background: "rgba(0, 242, 254, 0.05)",
    border: "1px solid rgba(0, 242, 254, 0.2)",
    borderRadius: "8px",
    padding: "6px 0",
    color: "#00f2fe",
    fontSize: "11px",
    fontWeight: "600",
    fontFamily: "var(--font-sans)",
    cursor: "pointer",
    width: "100%",
    marginTop: "4px",
    transition: "all 0.2s ease"
  }
};
