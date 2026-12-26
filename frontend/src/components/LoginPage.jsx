import React, { useState, useEffect } from "react";
import {
  Eye,
  EyeOff,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Info,
  X,
  Lock,
  ShieldCheck,
  Flame,
  Server,
  Smartphone,
  Fingerprint
} from "lucide-react";
import {
  isBiometricAvailable,
  hasBiometricEnabled,
  promptBiometric,
  readBiometricPassphrase,
  disableBiometricForProfile
} from "../utils/biometric";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  base64ToBuffer,
  bufferToHex,
  deriveQueueId,
  getSubtleCrypto
} from "../crypto/cryptoEngine";
import { getRelayBaseUrl } from "../services/relayConfig";
import { isAppAlreadyInstalled } from "../services/platform";
import SekurexLogo from "./SekurexLogo";

const STORAGE_KEY = "sekurex_sovereign_profiles";

export default function LoginPage({
  initialAlias = "",
  registeredSuccessMsg = "",
  onLoginSuccess,
  onGoToRegister,
  onGoToRestore,
  onOpenInstallModal,
  onOpenNetworkModal,
  relayStatus
}) {
  const [alias, setAlias] = useState(initialAlias);
  const [passphrase, setPassphrase] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState(registeredSuccessMsg);
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);

  const getRelayDisplay = () => {
    const url = getRelayBaseUrl();
    if (!url) return "Cloud Relay";
    try {
      return new URL(url).host;
    } catch {
      return url.replace(/^https?:\/\//, "");
    }
  };

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        setSavedProfiles(parsed);
        if (parsed.length > 0) {
          const match = initialAlias
            ? parsed.find((p) => p.alias?.toLowerCase() === initialAlias.toLowerCase()) || parsed[0]
            : parsed[0];
          setSelectedProfile(match);
          setAlias(match.alias || "");
        }
      }
    } catch {}
  }, [initialAlias]);

  const deriveEnclaveKey = async (pass, saltBytes) => {
    const subtle = getSubtleCrypto();
    const enc = new TextEncoder();
    const keyMaterial = await subtle.importKey(
      "raw",
      enc.encode(pass),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );
    return subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: saltBytes,
        iterations: 100000,
        hash: "SHA-256"
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  };

  const handleDeleteProfile = (profileAlias, e) => {
    e.stopPropagation();
    const target = savedProfiles.find((p) => p.alias === profileAlias);
    if (!window.confirm(`Remove "${target?.name || profileAlias}" from this device?`)) return;
    const updated = savedProfiles.filter((p) => p.alias !== profileAlias);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    disableBiometricForProfile(profileAlias);
    setSavedProfiles(updated);
    if (selectedProfile?.alias === profileAlias || alias === profileAlias) {
      if (updated.length > 0) {
        setSelectedProfile(updated[0]);
        setAlias(updated[0].alias);
      } else {
        setSelectedProfile(null);
        setAlias("");
        onGoToRegister();
      }
    }
  };

  const unlockWithPassphrase = async (passToUse) => {
    const cleanAlias = alias.trim().replace(/^@/, "").toLowerCase();
    const prof =
      selectedProfile ||
      savedProfiles.find((p) => (p.alias || "").toLowerCase() === cleanAlias) ||
      savedProfiles[0];

    if (!prof) {
      setErrorMsg("No account found on this device. Create a new one below.");
      return;
    }
    if (!passToUse) {
      setErrorMsg("Enter your password.");
      return;
    }

    setIsLoading(true);
    try {
      const salt = base64ToBuffer(prof.vault.salt);
      const iv = base64ToBuffer(prof.vault.iv);
      const encryptedBytes = base64ToBuffer(prof.vault.encryptedKey);
      const subtle = getSubtleCrypto();

      let privateKeyBytes;
      if (subtle) {
        const aesKey = await deriveEnclaveKey(passToUse, salt);
        const decryptedBuffer = await subtle.decrypt(
          { name: "AES-GCM", iv },
          aesKey,
          encryptedBytes
        );
        privateKeyBytes = new Uint8Array(decryptedBuffer);
      } else {
        const enc = new TextEncoder();
        const aesKey = pbkdf2(nobleSha256, enc.encode(passToUse), salt, { c: 100000, dkLen: 32 });
        privateKeyBytes = gcm(aesKey, iv).decrypt(encryptedBytes);
      }

      const publicKeyBytes = base64ToBuffer(prof.publicKeyBase64);
      const pubHex = bufferToHex(publicKeyBytes);
      const sovereignId = prof.sovereignId || `sek${pubHex.substring(0, 10)}`;

      const unlockedIdentity = {
        id: sovereignId,
        sovereignId,
        alias: prof.alias || cleanAlias,
        name: prof.name || cleanAlias,
        role: prof.role || "Member",
        wallet: prof.wallet,
        avatar: prof.avatar || (prof.name || "S")[0].toUpperCase(),
        avatarUrl: prof.avatarUrl || "",
        publicKeyBytes,
        privateKeyBytes: privateKeyBytes.subarray(0, 32),
        publicKeyHex: pubHex,
        privateKeyHex: bufferToHex(privateKeyBytes.subarray(0, 32)),
        publicKeyBase64: prof.publicKeyBase64,
        queueId: deriveQueueId(publicKeyBytes),
        registeredOnChain: false,
        contractBlock: null
      };

      setIsLoading(false);
      onLoginSuccess(unlockedIdentity);
    } catch {
      setIsLoading(false);
      if (/^[0-9a-fA-F]{64}$/.test(passToUse.trim())) {
        setErrorMsg("That looks like a 64-character Recovery Key, not your password. Tap 'Restore' below to use a Recovery Key.");
      } else {
        setErrorMsg("Incorrect password. Please try again.");
      }
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    await unlockWithPassphrase(passphrase);
  };

  const activeAlias = selectedProfile?.alias || alias || "";
  const canUseBio = isBiometricAvailable() && hasBiometricEnabled(activeAlias);

  const handleFingerprintUnlock = async () => {
    setErrorMsg("");
    setSuccessMsg("");
    const bioRes = await promptBiometric(
      "Unlock SekureX",
      `Verify fingerprint for ${selectedProfile?.name || activeAlias}`
    );
    if (!bioRes.success) {
      if (bioRes.error && bioRes.error !== "Cancelled") {
        setErrorMsg(bioRes.error);
      }
      return;
    }
    const savedPass = readBiometricPassphrase(activeAlias);
    if (!savedPass) {
      setErrorMsg("Fingerprint data missing. Enter your password and re-enable fingerprint in Settings.");
      return;
    }
    await unlockWithPassphrase(savedPass);
  };

  return (
    <div style={styles.page}>
      {/* Subtle Top-Right Info / Privacy Sidebar Trigger */}
      <button
        type="button"
        onClick={() => setShowInfoDrawer(true)}
        aria-label="Privacy and info"
        title="Privacy & Info"
        style={styles.infoButton}
      >
        <Info size={18} />
      </button>

      {/* Main Clean Centered Card */}
      <div style={styles.card}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: "18px" }}>
          <SekurexLogo size={64} withText textPosition="below" />
        </div>

        <p style={styles.subtitle}>Welcome back</p>

        {successMsg && (
          <div style={styles.successBox}>
            <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
            <span>{successMsg}</span>
          </div>
        )}

        {savedProfiles.length > 0 && (
          <div style={styles.profileList}>
            {savedProfiles.map((p) => {
              const active = selectedProfile?.alias === p.alias || (!selectedProfile && alias === p.alias);
              return (
                <button
                  key={p.alias}
                  type="button"
                  onClick={() => {
                    setSelectedProfile(p);
                    setAlias(p.alias || "");
                    setErrorMsg("");
                  }}
                  style={{
                    ...styles.profilePill,
                    borderColor: active ? "rgba(24, 201, 115, 0.55)" : "rgba(255, 255, 255, 0.1)",
                    background: active ? "rgba(24, 201, 115, 0.1)" : "#090c10",
                    color: active ? "#f8fafc" : "#8b949e"
                  }}
                >
                  <span style={styles.avatarDot}>
                    {p.avatarUrl ? (
                      <img
                        src={p.avatarUrl}
                        alt={p.name || p.alias}
                        style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
                      />
                    ) : (
                      (p.name || p.alias || "S")[0].toUpperCase()
                    )}
                  </span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.name || p.alias}
                  </span>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => handleDeleteProfile(p.alias, e)}
                    onKeyDown={(e) => e.key === "Enter" && handleDeleteProfile(p.alias, e)}
                    title="Remove account from this device"
                    style={styles.removeProfile}
                  >
                    <X size={12} />
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {savedProfiles.length === 0 ? (
          <div style={{ textAlign: "center", padding: "8px 0 4px 0" }}>
            <div style={{ ...styles.errorBox, marginBottom: "16px", textAlign: "left", background: "rgba(245, 158, 11, 0.08)", borderColor: "rgba(245, 158, 11, 0.3)", color: "#fcd34d" }}>
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>
                No account is saved on this device. Uninstalling clears local data because SekureX stores no passwords on any server. Create a new account or restore with your Recovery Key.
              </span>
            </div>
            <button type="button" onClick={onGoToRegister} style={styles.primaryBtn}>
              <span>Create or Restore Account</span>
              <ArrowRight size={16} />
            </button>
          </div>
        ) : (
        <form onSubmit={handleLogin} style={styles.form}>
          <div style={styles.field}>
            <label style={styles.label}>Password</label>
            <div style={styles.passwordWrap}>
              <input
                type={showPass ? "text" : "password"}
                value={passphrase}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  setErrorMsg("");
                }}
                placeholder="Enter your password"
                style={{ ...styles.input, paddingRight: "42px" }}
                autoComplete="current-password"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                style={styles.eyeBtn}
                aria-label={showPass ? "Hide password" : "Show password"}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div style={styles.errorBox}>
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            style={{ ...styles.primaryBtn, opacity: isLoading ? 0.7 : 1 }}
          >
            <span>{isLoading ? "Logging in..." : "Log in"}</span>
            {!isLoading && <ArrowRight size={16} />}
          </button>

          {canUseBio && (
            <button
              type="button"
              onClick={handleFingerprintUnlock}
              style={{
                width: "100%",
                minHeight: "46px",
                padding: "11px 16px",
                borderRadius: "10px",
                border: "1px solid rgba(24, 201, 115, 0.35)",
                background: "rgba(24, 201, 115, 0.1)",
                color: "#18c973",
                fontSize: "14px",
                fontWeight: "600",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px"
              }}
            >
              <Fingerprint size={18} />
              <span>Unlock with Fingerprint</span>
            </button>
          )}
        </form>
        )}

        <div style={styles.footerRow}>
          <span style={{ color: "#8b949e" }}>New here?</span>{" "}
          <button type="button" onClick={onGoToRegister} style={styles.linkBtn}>
            Create account
          </button>
          {onGoToRestore && (
            <>
              <span style={{ color: "#4b5563" }}> · </span>
              <button type="button" onClick={onGoToRestore} style={{ ...styles.linkBtn, color: "#9ca3af", fontWeight: "500" }}>
                Restore
              </button>
            </>
          )}
        </div>
        <div style={{ fontSize: "11px", color: "#64748b", textAlign: "center", marginTop: "8px", lineHeight: 1.4 }}>
          Reinstalled the app? Use <strong>Restore</strong> with your <code>.sekurex</code> backup or Recovery Key.
        </div>
      </div>

      {/* Right-Side Privacy & Info Drawer */}
      {showInfoDrawer && (
        <div style={styles.drawerBackdrop} onClick={() => setShowInfoDrawer(false)}>
          <div style={styles.drawer} onClick={(e) => e.stopPropagation()}>
            <div style={styles.drawerHeader}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <SekurexLogo size={28} />
                <span style={{ fontWeight: "700", fontSize: "15px", color: "#f8fafc" }}>
                  Privacy & Info
                </span>
              </div>
              <button type="button" onClick={() => setShowInfoDrawer(false)} style={styles.closeBtn}>
                <X size={18} />
              </button>
            </div>

            <div style={styles.drawerBody}>
              <div style={styles.infoCard}>
                <div style={styles.infoTitle}>
                  <Lock size={14} color="#18c973" /> Local encrypted vault
                </div>
                <p style={styles.infoText}>
                  Your private key stays encrypted on this device and unlocks only with your password.
                </p>
              </div>

              <div style={styles.infoCard}>
                <div style={styles.infoTitle}>
                  <ShieldCheck size={14} color="#18c973" /> End-to-end encrypted
                </div>
                <p style={styles.infoText}>
                  Authenticated X25519 Double Ratchet (v3) with AES-256-GCM.
                </p>
              </div>

              <div style={styles.infoCard}>
                <div style={styles.infoTitle}>
                  <Flame size={14} color="#18c973" /> Burn-on-fetch relay
                </div>
                <p style={styles.infoText}>
                  Messages are deleted from the relay immediately once delivered.
                </p>
              </div>

              <div style={styles.infoCard}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
                  <div style={styles.infoTitle}>
                    <Server size={14} color={relayStatus?.online ? "#18c973" : "#f59e0b"} />
                    Relay server
                  </div>
                  <span style={{ fontSize: "11px", color: relayStatus?.online ? "#18c973" : "#f59e0b", fontWeight: "600" }}>
                    {relayStatus?.online ? "Online" : "Checking"}
                  </span>
                </div>
                <p style={{ ...styles.infoText, fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", marginBottom: "10px" }}>
                  {getRelayDisplay()}
                </p>
                {onOpenNetworkModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowInfoDrawer(false);
                      onOpenNetworkModal();
                    }}
                    style={styles.drawerActionBtn}
                  >
                    Manage relay nodes
                  </button>
                )}
              </div>

              {!isAppAlreadyInstalled() && onOpenInstallModal && (
                <button
                  type="button"
                  onClick={() => {
                    setShowInfoDrawer(false);
                    onOpenInstallModal();
                  }}
                  style={{ ...styles.drawerActionBtn, width: "100%", justifyContent: "center", gap: "8px", display: "flex", alignItems: "center" }}
                >
                  <Smartphone size={14} />
                  <span>Install app on phone</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100%",
    width: "100%",
    background: "#090c10",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px 16px",
    position: "relative",
    overflowY: "auto",
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    color: "#f8fafc"
  },
  infoButton: {
    position: "absolute",
    top: "14px",
    right: "14px",
    width: "38px",
    height: "38px",
    borderRadius: "10px",
    background: "rgba(255, 255, 255, 0.04)",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    color: "#9ca3af",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    zIndex: 20
  },
  card: {
    width: "100%",
    maxWidth: "380px",
    padding: "32px 28px",
    background: "#11161d",
    border: "1px solid rgba(255, 255, 255, 0.08)",
    borderRadius: "20px",
    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.55)"
  },
  subtitle: {
    textAlign: "center",
    color: "#8b949e",
    fontSize: "14px",
    margin: "-8px 0 22px 0"
  },
  successBox: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 12px",
    borderRadius: "10px",
    background: "rgba(24, 201, 115, 0.1)",
    border: "1px solid rgba(24, 201, 115, 0.3)",
    color: "#6ee7b7",
    fontSize: "12.5px",
    marginBottom: "14px"
  },
  profileList: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "18px",
    justifyContent: "center"
  },
  profilePill: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 10px 6px 6px",
    borderRadius: "9999px",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    maxWidth: "100%"
  },
  avatarDot: {
    width: "24px",
    height: "24px",
    borderRadius: "50%",
    background: "rgba(24, 201, 115, 0.18)",
    color: "#18c973",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "12px",
    fontWeight: "700",
    flexShrink: 0
  },
  removeProfile: {
    color: "#6e7681",
    display: "inline-flex",
    alignItems: "center",
    padding: "2px"
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "14px"
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "6px"
  },
  label: {
    fontSize: "12.5px",
    fontWeight: "600",
    color: "#c9d1d9"
  },
  passwordWrap: {
    position: "relative",
    display: "flex",
    alignItems: "center"
  },
  input: {
    width: "100%",
    minHeight: "46px",
    padding: "12px 14px",
    background: "#090c10",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "10px",
    color: "#f8fafc",
    fontSize: "16px",
    outline: "none",
    boxSizing: "border-box",
    WebkitAppearance: "none",
    touchAction: "manipulation"
  },
  eyeBtn: {
    position: "absolute",
    right: "10px",
    background: "transparent",
    border: "none",
    color: "#6e7681",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    padding: "4px"
  },
  errorBox: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 12px",
    borderRadius: "10px",
    background: "rgba(244, 63, 94, 0.1)",
    border: "1px solid rgba(244, 63, 94, 0.35)",
    color: "#fda4af",
    fontSize: "12.5px"
  },
  primaryBtn: {
    marginTop: "6px",
    width: "100%",
    padding: "12px 16px",
    borderRadius: "10px",
    border: "none",
    background: "#18c973",
    color: "#06140d",
    fontSize: "14.5px",
    fontWeight: "700",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px"
  },
  footerRow: {
    marginTop: "20px",
    textAlign: "center",
    fontSize: "13px"
  },
  linkBtn: {
    background: "transparent",
    border: "none",
    color: "#18c973",
    fontWeight: "600",
    fontSize: "13px",
    cursor: "pointer",
    padding: 0
  },
  drawerBackdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.6)",
    zIndex: 100,
    display: "flex",
    justifyContent: "flex-end"
  },
  drawer: {
    width: "100%",
    maxWidth: "320px",
    height: "100%",
    background: "#11161d",
    borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
    display: "flex",
    flexDirection: "column",
    padding: "18px"
  },
  drawerHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: "14px",
    borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
    marginBottom: "16px"
  },
  closeBtn: {
    background: "transparent",
    border: "none",
    color: "#9ca3af",
    cursor: "pointer",
    display: "flex",
    padding: "4px"
  },
  drawerBody: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    overflowY: "auto"
  },
  infoCard: {
    background: "#090c10",
    border: "1px solid rgba(255, 255, 255, 0.07)",
    borderRadius: "12px",
    padding: "12px 14px"
  },
  infoTitle: {
    display: "flex",
    alignItems: "center",
    gap: "7px",
    fontSize: "12.5px",
    fontWeight: "700",
    color: "#f8fafc",
    marginBottom: "4px"
  },
  infoText: {
    margin: 0,
    fontSize: "12px",
    color: "#8b949e",
    lineHeight: 1.5
  },
  drawerActionBtn: {
    background: "rgba(255, 255, 255, 0.06)",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "8px",
    padding: "8px 12px",
    color: "#f8fafc",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer"
  }
};
