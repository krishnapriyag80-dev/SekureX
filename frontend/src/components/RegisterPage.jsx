import React, { useState } from "react";
import {
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowRight,
  Info,
  X,
  Lock,
  ShieldCheck,
  Flame,
  Server,
  Smartphone
} from "lucide-react";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  generateUserIdentity,
  restoreUserIdentity,
  recoverSecretShamir,
  bufferToBase64,
  fillRandomBytes,
  getSubtleCrypto
} from "../crypto/cryptoEngine";
import { getRelayBaseUrl } from "../services/relayConfig";
import { isAppAlreadyInstalled } from "../services/platform";
import SekurexLogo from "./SekurexLogo";

const STORAGE_KEY = "sekurex_sovereign_profiles";

export default function RegisterPage({
  onRegisterSuccess,
  onGoToLogin,
  onOpenInstallModal,
  onOpenNetworkModal,
  relayStatus
}) {
  const [name, setName] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [mode, setMode] = useState("create"); // "create" | "restore"
  const [recoveryInput, setRecoveryInput] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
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

  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    const cleanName = name.trim();
    if (!cleanName || cleanName.length < 2) {
      setErrorMsg("Enter a display name (at least 2 characters).");
      return;
    }
    if (passphrase.length < 4) {
      setErrorMsg("Password must be at least 4 characters.");
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setIsLoading(true);

    try {
      const cleanAlias =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, "_")
          .replace(/_+/g, "_")
          .replace(/^_|_$/g, "") || `user_${Date.now().toString().slice(-4)}`;

      // Generate a fresh Curve25519 identity, OR restore exact same account from Recovery Key / Shamir Shares
      let identity;
      if (mode === "restore") {
        const raw = recoveryInput.trim();
        if (!raw) {
          setIsLoading(false);
          setErrorMsg("Paste your 64-character recovery key or your Shamir guardian shares.");
          return;
        }
        const lines = raw
          .split(/[\r\n,;]+/)
          .map((l) => l.trim())
          .filter(Boolean);
        let recoveredSecret = raw;
        if (lines.some((l) => /^(?:SEK|CYP)-SHARE-/i.test(l))) {
          const shareLines = lines.filter((l) => /^(?:SEK|CYP)-SHARE-/i.test(l));
          recoveredSecret = recoverSecretShamir(shareLines);
        }
        identity = restoreUserIdentity(recoveredSecret, cleanName, "Member", cleanName[0].toUpperCase());
      } else {
        identity = generateUserIdentity(cleanName, "Member", cleanName[0].toUpperCase());
      }

      // Encrypt 32-byte private key into local vault via PBKDF2 + AES-256-GCM
      const salt = new Uint8Array(16);
      fillRandomBytes(salt);
      const iv = new Uint8Array(12);
      fillRandomBytes(iv);

      const subtle = getSubtleCrypto();
      let encryptedVaultPayload = "";

      if (subtle) {
        const aesKey = await deriveEnclaveKey(passphrase, salt);
        const ciphertextBuffer = await subtle.encrypt(
          { name: "AES-GCM", iv },
          aesKey,
          identity.privateKeyBytes
        );
        encryptedVaultPayload = bufferToBase64(ciphertextBuffer);
      } else {
        const enc = new TextEncoder();
        const aesKey = pbkdf2(nobleSha256, enc.encode(passphrase), salt, { c: 100000, dkLen: 32 });
        const ciphertext = gcm(aesKey, iv).encrypt(identity.privateKeyBytes);
        encryptedVaultPayload = bufferToBase64(ciphertext);
      }

      const sovereignId = identity.id;
      const newProfile = {
        id: sovereignId,
        sovereignId,
        alias: cleanAlias,
        name: cleanName,
        role: "Member",
        wallet: identity.wallet,
        avatar: identity.avatar,
        publicKeyBase64: bufferToBase64(identity.publicKeyBytes),
        vault: {
          salt: bufferToBase64(salt),
          iv: bufferToBase64(iv),
          encryptedKey: encryptedVaultPayload,
          passHash: null
        },
        createdAt: Date.now()
      };

      let existingProfiles = [];
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) existingProfiles = JSON.parse(stored);
      } catch {}

      // Ensure unique local alias if someone creates another account with the same name
      if (existingProfiles.some((p) => (p.alias || "").toLowerCase() === newProfile.alias)) {
        newProfile.alias = `${newProfile.alias}_${Math.floor(100 + Math.random() * 900)}`;
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify([newProfile, ...existingProfiles]));

      const hydratedIdentity = {
        ...identity,
        alias: newProfile.alias,
        name: cleanName
      };

      setIsLoading(false);
      onRegisterSuccess(newProfile, hydratedIdentity);
    } catch (err) {
      console.error("Account creation failed:", err);
      setIsLoading(false);
      setErrorMsg("Could not create account: " + err.message);
    }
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

        <p style={styles.subtitle}>
          {mode === "restore" ? "Restore your account" : "Create your account"}
        </p>

        <div style={{ display: "flex", background: "#090c10", borderRadius: "10px", padding: "4px", marginBottom: "18px", border: "1px solid rgba(255,255,255,0.06)" }}>
          <button
            type="button"
            onClick={() => { setMode("create"); setErrorMsg(""); }}
            style={{
              flex: 1,
              padding: "7px 10px",
              borderRadius: "7px",
              border: "none",
              background: mode === "create" ? "rgba(24,201,115,0.16)" : "transparent",
              color: mode === "create" ? "#18c973" : "#8b949e",
              fontSize: "12.5px",
              fontWeight: "600",
              cursor: "pointer"
            }}
          >
            New account
          </button>
          <button
            type="button"
            onClick={() => { setMode("restore"); setErrorMsg(""); }}
            style={{
              flex: 1,
              padding: "7px 10px",
              borderRadius: "7px",
              border: "none",
              background: mode === "restore" ? "rgba(24,201,115,0.16)" : "transparent",
              color: mode === "restore" ? "#18c973" : "#8b949e",
              fontSize: "12.5px",
              fontWeight: "600",
              cursor: "pointer"
            }}
          >
            Restore account
          </button>
        </div>

        <form onSubmit={handleRegister} style={styles.form}>
          {mode === "restore" && (
            <div style={styles.field}>
              <label style={styles.label}>Recovery key or Shamir shares</label>
              <textarea
                value={recoveryInput}
                onChange={(e) => {
                  setRecoveryInput(e.target.value);
                  setErrorMsg("");
                }}
                placeholder="Paste your 64-character recovery key (or paste SEK-SHARE-... lines, one per line)"
                rows={3}
                style={{ ...styles.input, resize: "vertical", fontFamily: "'JetBrains Mono', monospace", fontSize: "11.5px" }}
              />
            </div>
          )}
          <div style={styles.field}>
            <label style={styles.label}>Display name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrorMsg("");
              }}
              placeholder="e.g. Alex"
              style={styles.input}
              autoComplete="name"
              autoFocus
            />
          </div>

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
                placeholder="At least 4 characters"
                style={{ ...styles.input, paddingRight: "42px" }}
                autoComplete="new-password"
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

          <div style={styles.field}>
            <label style={styles.label}>Confirm password</label>
            <input
              type={showPass ? "text" : "password"}
              value={confirmPassphrase}
              onChange={(e) => {
                setConfirmPassphrase(e.target.value);
                setErrorMsg("");
              }}
              placeholder="Re-enter password"
              style={styles.input}
              autoComplete="new-password"
            />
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
            <span>
              {isLoading
                ? mode === "restore"
                  ? "Restoring account..."
                  : "Creating account..."
                : mode === "restore"
                ? "Restore & Continue"
                : "Continue"}
            </span>
            {!isLoading && <ArrowRight size={16} />}
          </button>
        </form>

        <div style={styles.footerRow}>
          <span style={{ color: "#8b949e" }}>Have you already got an account?</span>{" "}
          <button type="button" onClick={onGoToLogin} style={styles.linkBtn}>
            Unlock
          </button>
          <span style={{ color: "#4b5563" }}> · </span>
          <button
            type="button"
            onClick={() => {
              setMode("restore");
              setErrorMsg("");
            }}
            style={styles.linkBtn}
          >
            Restore
          </button>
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
                  <Lock size={14} color="#18c973" /> No phone or email
                </div>
                <p style={styles.infoText}>
                  Your account key is generated directly on this device. No personal details are uploaded.
                </p>
              </div>

              <div style={styles.infoCard}>
                <div style={styles.infoTitle}>
                  <ShieldCheck size={14} color="#18c973" /> End-to-end encrypted
                </div>
                <p style={styles.infoText}>
                  Messages use Authenticated X25519 Double Ratchet (v3) with AES-256-GCM.
                </p>
              </div>

              <div style={styles.infoCard}>
                <div style={styles.infoTitle}>
                  <Flame size={14} color="#18c973" /> Burn-on-fetch relay
                </div>
                <p style={styles.infoText}>
                  Encrypted envelopes are deleted from the relay immediately after delivery.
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
    minHeight: "100dvh",
    width: "100%",
    background: "#090c10",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px 16px",
    position: "relative",
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    color: "#f8fafc"
  },
  infoButton: {
    position: "fixed",
    top: "16px",
    right: "16px",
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
    margin: "-8px 0 24px 0"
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
