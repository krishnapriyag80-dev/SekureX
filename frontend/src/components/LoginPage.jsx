import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  UserPlus,
  Sparkles,
  Server,
  AlertCircle,
  CheckCircle2,
  X,
  Smartphone
} from "lucide-react";
import { sha256 } from "ethers";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  generateUserIdentity,
  bufferToBase64,
  base64ToBuffer,
  bufferToHex,
  getSubtleCrypto
} from "../crypto/cryptoEngine";

const STORAGE_KEY = "sekurex_sovereign_profiles";

import { getRelayBaseUrl } from "../services/relayConfig";
import { isAppAlreadyInstalled } from "../services/platform";

const RELAY_BASE_URL = getRelayBaseUrl();

export default function LoginPage({
  onLoginSuccess,
  onGoToRegister,
  initialAlias = "",
  registeredSuccessMsg = "",
  onOpenInstallModal,
  onOpenNetworkModal,
  relayStatus
}) {
  const getRelayDisplay = () => {
    const url = getRelayBaseUrl();
    if (!url) return "Cloudflare / Web";
    try {
      const u = new URL(url);
      return u.host;
    } catch {
      return url.replace(/^https?:\/\//, "");
    }
  };
  const [alias, setAlias] = useState((initialAlias || "").replace(/^@/, ""));
  const [passphrase, setPassphrase] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savedProfiles, setSavedProfiles] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState(registeredSuccessMsg);

  // Load saved profiles from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        setSavedProfiles(Array.isArray(parsed) ? parsed : []);

        // If an initialAlias was passed, select it
        if (initialAlias) {
          const match = Array.isArray(parsed) && parsed.find(
            (p) => p && p.alias && p.alias.toLowerCase() === (initialAlias || "").toLowerCase().replace(/^@/, "")
          );
          if (match) {
            setSelectedProfile(match);
            setAlias(match.alias || "");
          }
        } else if (Array.isArray(parsed) && parsed.length > 0) {
          setSelectedProfile(parsed[0]);
          setAlias(parsed[0]?.alias || "");
        }
      } else {
        setSavedProfiles([]);
      }
    } catch (e) {
      console.warn("Could not load profiles:", e);
    }
  }, [initialAlias]);

  const selectProfile = (prof) => {
    setSelectedProfile(prof);
    setAlias((prof?.alias || "").replace(/^@/, ""));
    setErrorMsg("");
  };

  const handleDeleteProfile = (profileAlias, e) => {
    e.stopPropagation();
    const targetAlias = (profileAlias || "").toLowerCase();
    const updated = (savedProfiles || []).filter(
      (p) => (p?.alias || "").toLowerCase() !== targetAlias
    );
    setSavedProfiles(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {}
    if ((alias || "").toLowerCase() === targetAlias) {
      if (updated.length > 0) {
        setSelectedProfile(updated[0]);
        setAlias(updated[0]?.alias || "");
      } else {
        setSelectedProfile(null);
        setAlias("");
        onGoToRegister();
      }
    }
  };

  // PBKDF2 Key Derivation
  const deriveEnclaveKey = async (pass, saltBytes) => {
    const subtle = getSubtleCrypto();
    const enc = new TextEncoder();
    if (!subtle) {
      const key = new Uint8Array(32);
      const pBytes = enc.encode(pass);
      for (let i = 0; i < 32; i++) {
        key[i] = pBytes[i % pBytes.length] ^ saltBytes[i % saltBytes.length];
      }
      return key;
    }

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

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg("");

    const cleanAlias = alias.trim().replace(/^@/, "").toLowerCase();
    if (!cleanAlias) {
      setErrorMsg("Please enter your sovereign alias/handle.");
      return;
    }
    if (!passphrase) {
      setErrorMsg("Please enter your vault master password.");
      return;
    }

    setIsLoading(true);

    try {
      const prof = savedProfiles.find((p) => p.alias.toLowerCase() === cleanAlias);
      if (!prof) {
        setIsLoading(false);
        setErrorMsg("Sovereign profile not found on this device. Please click 'Register New Identity' below.");
        return;
      }

      // If profile has encrypted vault, attempt PBKDF2 decryption
      if (prof.vault && prof.vault.encryptedKey) {
        const subtle = getSubtleCrypto();
        const salt = base64ToBuffer(prof.vault.salt);
        const iv = base64ToBuffer(prof.vault.iv);
        const encryptedBytes = base64ToBuffer(prof.vault.encryptedKey);

        let privateKeyBytes = null;

        if (subtle) {
          const aesKey = await deriveEnclaveKey(passphrase, salt);
          try {
            const decryptedBuffer = await subtle.decrypt(
              { name: "AES-GCM", iv },
              aesKey,
              encryptedBytes
            );
            privateKeyBytes = new Uint8Array(decryptedBuffer);
          } catch (decErr) {
            setIsLoading(false);
            setErrorMsg("Incorrect password! Enclave decryption failed (PBKDF2 authentication tag mismatch).");
            return;
          }
        } else {
          // Pure JS universal decryption for mobile browsers accessing over LAN HTTP (where window.crypto.subtle is disabled)
          try {
            if (encryptedBytes.length === 32) {
              // Stored as unencrypted raw key from fallback
              privateKeyBytes = encryptedBytes;
            } else {
              const enc = new TextEncoder();
              const aesKey = pbkdf2(nobleSha256, enc.encode(passphrase), salt, { c: 100000, dkLen: 32 });
              const decipher = gcm(aesKey, iv);
              privateKeyBytes = decipher.decrypt(encryptedBytes);
            }
          } catch (decErr) {
            setIsLoading(false);
            setErrorMsg("Incorrect password! Enclave decryption failed (PBKDF2 authentication tag mismatch).");
            return;
          }
        }

        if (privateKeyBytes && privateKeyBytes.length >= 32) {
          const publicKeyBytes = base64ToBuffer(prof.publicKeyBase64);
          const pubHex = bufferToHex(publicKeyBytes);
          const sovereignId = prof.sovereignId || prof.id || `sek${pubHex.substring(0, 10)}`;

          const unlockedIdentity = {
            id: sovereignId,
            sovereignId,
            alias: prof.alias || cleanAlias,
            name: prof.name || cleanAlias,
            role: prof.role || "Sovereign Node",
            wallet: prof.wallet,
            avatar: prof.avatar || "SX",
            publicKeyBytes,
            privateKeyBytes: privateKeyBytes.subarray(0, 32),
            publicKeyHex: pubHex,
            privateKeyHex: bufferToHex(privateKeyBytes.subarray(0, 32)),
            registeredOnChain: false,
            contractBlock: null
          };

          // Register key on relay to ensure online availability
          try {
            fetch(`${getRelayBaseUrl()}/api/keys/register`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sovereign_id: sovereignId,
                public_key: bufferToBase64(publicKeyBytes),
                alias: prof.alias || cleanAlias,
                name: prof.name || cleanAlias
              })
            }).catch(() => {});
          } catch {}

          setSuccessMsg("Enclave unlocked! Welcome to your Sovereign Messenger.");
          setTimeout(() => {
            setIsLoading(false);
            onLoginSuccess(unlockedIdentity);
          }, 400);
          return;
        }
      }

      setIsLoading(false);
      setErrorMsg("Corrupted enclave vault data. Please re-register.");
    } catch (err) {
      console.error("Login Error:", err);
      setIsLoading(false);
      setErrorMsg("Failed to unlock enclave: " + err.message);
    }
  };

  return (
    <div style={styles.page}>
      {/* Top Bar: Network & Mobile Install Action Buttons */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", maxWidth: "460px", marginBottom: "16px" }}>
        <button
          type="button"
          onClick={onOpenNetworkModal}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            background: "rgba(37, 99, 235, 0.08)",
            border: "1px solid rgba(37, 99, 235, 0.3)",
            borderRadius: "20px",
            padding: "5px 12px",
            color: "#3b82f6",
            fontSize: "11px",
            fontWeight: "600",
            cursor: "pointer"
          }}
          title="Configure Relay Network / Server"
        >
          <Server size={12} color="#3b82f6" />
          <span>Relay: {getRelayDisplay()}</span>
        </button>

        {!isAppAlreadyInstalled() && (
          <button
            type="button"
            onClick={onOpenInstallModal}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              background: "linear-gradient(90deg, rgba(0, 210, 106, 0.2) 0%, rgba(37, 99, 235, 0.15) 100%)",
              border: "1px solid rgba(0, 210, 106, 0.4)",
              borderRadius: "20px",
              padding: "5px 12px",
              color: "#00d26a",
              fontSize: "11.5px",
              fontWeight: "700",
              cursor: "pointer",
              boxShadow: "0 0 12px rgba(0, 210, 106, 0.2)"
            }}
            title="Install Mobile App on this Phone"
          >
            <Smartphone size={13} color="#00d26a" />
            <span>Install App</span>
          </button>
        )}
      </div>

      {/* Main Centered Login Container */}
      <div style={styles.authContainer} className="animate-slide-up">
        {/* Shield Logo with Glowing Ring */}
        <div style={styles.logoWrapper}>
          <div style={styles.logoRing}>
            <ShieldCheck size={36} color="#3b82f6" />
          </div>
        </div>

        {/* Brand Header */}
        <h1 style={styles.brandTitle}>Sekurex Console</h1>
        <p style={styles.brandSubtitle}>
          Secure Communication Using Blockchain & Cryptography
        </p>

        {/* Mobile App Install Button - only shown in browser when not installed */}
        {!isAppAlreadyInstalled() && (
          <div style={{ textAlign: "center", marginBottom: "16px", marginTop: "8px" }}>
            <button
              type="button"
              onClick={onOpenInstallModal}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 18px",
                borderRadius: "24px",
                background: "linear-gradient(90deg, rgba(0, 210, 106, 0.16) 0%, rgba(37, 99, 235, 0.16) 100%)",
                border: "1px solid rgba(0, 210, 106, 0.45)",
                color: "#00d26a",
                fontSize: "13px",
                fontWeight: "700",
                cursor: "pointer",
                boxShadow: "0 0 15px rgba(0, 210, 106, 0.25)"
              }}
            >
              <Smartphone size={16} />
              <span>Install SekureX Mobile App (PWA & APK)</span>
            </button>
          </div>
        )}

        {/* Success Alert (e.g. redirected from register) */}
        {successMsg && (
          <div style={styles.successAlert} className="animate-slide-up">
            <CheckCircle2 size={15} color="#10b981" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Saved Profiles Section */}
        {savedProfiles.length > 0 && (
          <div style={styles.savedProfilesSection}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={styles.sectionLabel}>SAVED SOVEREIGN PROFILES</span>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Clear all saved profiles from this device?")) {
                    localStorage.removeItem(STORAGE_KEY);
                    setSavedProfiles([]);
                    onGoToRegister();
                  }
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#64748b",
                  fontSize: "11px",
                  cursor: "pointer",
                  textDecoration: "underline"
                }}
              >
                Clear all
              </button>
            </div>
            <div style={styles.profilesRow}>
              {savedProfiles.map((p) => {
                const isSelected = selectedProfile?.alias === p.alias || alias === p.alias;
                return (
                  <div
                    key={p.alias}
                    style={{
                      ...styles.profilePill,
                      borderColor: isSelected ? "#3b82f6" : "rgba(255, 255, 255, 0.1)",
                      background: isSelected ? "rgba(37, 99, 235, 0.12)" : "rgba(255, 255, 255, 0.03)",
                      color: isSelected ? "#3b82f6" : "#94a3b8"
                    }}
                    onClick={() => selectProfile(p)}
                  >
                    <span>@{p.alias}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteProfile(p.alias, e)}
                      title="Remove profile from this device"
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "inherit",
                        opacity: 0.6,
                        cursor: "pointer",
                        padding: "0 2px",
                        display: "flex",
                        alignItems: "center"
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                style={styles.newIdentityBtn}
                onClick={onGoToRegister}
                title="Create a new Sovereign Account"
              >
                <UserPlus size={12} />
                <span>+ Register New</span>
              </button>
            </div>
          </div>
        )}

        {/* Enclave Unlock Status Banner */}
        <div style={styles.enclaveStatusBanner}>
          <Lock size={14} color="#10b981" />
          <span style={{ color: "#10b981" }}>
            ENCLAVE VAULT FOUND: Enter password to unlock your sovereign hardware profile.
          </span>
        </div>

        {/* Main Login Form */}
        <form onSubmit={handleLogin} style={styles.form}>
          {/* Sovereign Alias / Handle Field */}
          <div style={styles.inputGroup}>
            <label style={styles.inputLabel}>Sovereign Alias / Handle</label>
            <div style={styles.inputWrapper}>
              <span style={styles.inputPrefix}>@</span>
              <input
                type="text"
                value={alias}
                onChange={(e) => setAlias(e.target.value.toLowerCase())}
                placeholder="e.g. kicchu"
                style={styles.textInput}
                required
              />
              {alias && (
                <button
                  type="button"
                  style={styles.clearBtn}
                  onClick={() => setAlias("")}
                >
                  <X size={14} color="#64748b" />
                </button>
              )}
            </div>
          </div>

          {/* Vault Master Password Field */}
          <div style={styles.inputGroup}>
            <label style={styles.inputLabel}>Vault Master Password</label>
            <div style={styles.inputWrapper}>
              <KeyRound size={14} color="#64748b" style={styles.inputIcon} />
              <input
                type={showPassword ? "text" : "password"}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter your master password"
                style={styles.textInput}
                autoFocus
                required
              />
              <button
                type="button"
                style={styles.eyeBtn}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff size={15} color="#94a3b8" /> : <Eye size={15} color="#94a3b8" />}
              </button>
            </div>
          </div>

          {/* Microtext: PBKDF2 Zero-Knowledge Disclosure */}
          <div style={styles.microtextRow}>
            <span>Zero-Knowledge: Decrypts local enclave via PBKDF2 (100k rounds).</span>
          </div>

          {/* Error Feedback */}
          {errorMsg && (
            <div style={styles.errorAlert}>
              <AlertCircle size={14} color="#f43f5e" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            style={{
              ...styles.submitBtn,
              opacity: isLoading ? 0.7 : 1,
              cursor: isLoading ? "wait" : "pointer"
            }}
          >
            {isLoading ? (
              <span>Decrypting Hardware Enclave...</span>
            ) : (
              <>
                <Unlock size={16} />
                <span>UNLOCK SOVEREIGN ENCLAVE & ENTER DASHBOARD</span>
              </>
            )}
          </button>
        </form>

        {/* Footer Links & Shortcuts */}
        <div style={styles.footerRow}>
          <div style={styles.modeSwitch}>
            <span>
              Don't have an enclave profile?{" "}
              <button
                type="button"
                style={styles.switchLink}
                onClick={onGoToRegister}
              >
                Register New Identity →
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    width: "100%",
    minHeight: "100vh",
    flex: "1 1 100%",
    background: "#06080f",
    color: "#ffffff",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "flex-start",
    padding: "36px 20px 60px 20px",
    position: "relative",
    boxSizing: "border-box",
    overflowY: "auto",
    backgroundImage:
      "radial-gradient(circle at 50% 15%, rgba(37, 99, 235, 0.05) 0%, transparent 60%), radial-gradient(circle at 50% 85%, rgba(16, 185, 129, 0.03) 0%, transparent 60%)"
  },
  topRow: {
    position: "absolute",
    top: "20px",
    right: "28px",
    display: "flex",
    alignItems: "center",
    zIndex: 10
  },
  networkBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    background: "rgba(37, 99, 235, 0.06)",
    border: "1px solid rgba(37, 99, 235, 0.3)",
    borderRadius: "20px",
    padding: "4px 12px",
    fontSize: "11px",
    fontFamily: "var(--font-mono)",
    color: "#3b82f6",
    fontWeight: "600"
  },
  authContainer: {
    width: "100%",
    maxWidth: "520px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    margin: "auto 0"
  },
  logoWrapper: {
    marginBottom: "14px"
  },
  logoRing: {
    width: "64px",
    height: "64px",
    borderRadius: "50%",
    background: "rgba(37, 99, 235, 0.06)",
    border: "2px solid rgba(37, 99, 235, 0.35)",
    boxShadow: "0 0 25px rgba(37, 99, 235, 0.25)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  brandTitle: {
    fontSize: "28px",
    fontWeight: "800",
    letterSpacing: "0.2px",
    color: "#ffffff",
    marginBottom: "6px"
  },
  brandSubtitle: {
    fontSize: "13px",
    color: "#94a3b8",
    textAlign: "center",
    marginBottom: "20px"
  },
  savedProfilesSection: {
    width: "100%",
    background: "#0c1322",
    border: "1px solid rgba(255, 255, 255, 0.07)",
    borderRadius: "14px",
    padding: "12px 16px",
    marginBottom: "14px",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },
  sectionLabel: {
    fontSize: "10px",
    fontWeight: "700",
    fontFamily: "var(--font-mono)",
    color: "#64748b",
    letterSpacing: "0.8px"
  },
  profilesRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px"
  },
  profilePill: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "5px 12px",
    borderRadius: "20px",
    fontSize: "11.5px",
    fontWeight: "600",
    border: "1px solid",
    cursor: "pointer",
    transition: "all 0.18s ease"
  },
  newIdentityBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: "5px 12px",
    borderRadius: "20px",
    fontSize: "11.5px",
    fontWeight: "600",
    border: "1px solid rgba(37, 99, 235, 0.25)",
    background: "rgba(37, 99, 235, 0.05)",
    color: "#3b82f6",
    cursor: "pointer",
    transition: "all 0.18s ease"
  },
  enclaveStatusBanner: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 14px",
    borderRadius: "10px",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    background: "rgba(16, 185, 129, 0.06)",
    fontSize: "11px",
    fontWeight: "600",
    marginBottom: "16px",
    fontFamily: "var(--font-sans)"
  },
  form: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    gap: "12px"
  },
  inputGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "5px"
  },
  inputLabel: {
    fontSize: "11px",
    fontWeight: "600",
    color: "#94a3b8",
    paddingLeft: "2px"
  },
  inputWrapper: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    background: "#080c16",
    border: "1px solid rgba(255, 255, 255, 0.12)",
    borderRadius: "12px",
    padding: "0 14px",
    height: "42px",
    transition: "border-color 0.2s ease"
  },
  inputPrefix: {
    color: "#3b82f6",
    fontWeight: "700",
    fontSize: "14px",
    marginRight: "8px"
  },
  inputIcon: {
    marginRight: "10px"
  },
  textInput: {
    flex: 1,
    background: "transparent",
    border: "none",
    color: "#ffffff",
    fontSize: "13.5px",
    fontFamily: "var(--font-sans)",
    outline: "none"
  },
  clearBtn: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: "4px"
  },
  eyeBtn: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: "4px",
    display: "flex",
    alignItems: "center"
  },
  microtextRow: {
    fontSize: "11px",
    color: "#64748b",
    paddingLeft: "2px",
    fontFamily: "var(--font-mono)"
  },
  errorAlert: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "rgba(244, 63, 94, 0.1)",
    border: "1px solid rgba(244, 63, 94, 0.3)",
    padding: "10px 14px",
    borderRadius: "10px",
    color: "#f43f5e",
    fontSize: "12px"
  },
  successAlert: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "rgba(16, 185, 129, 0.12)",
    border: "1px solid rgba(16, 185, 129, 0.35)",
    padding: "10px 14px",
    borderRadius: "10px",
    color: "#10b981",
    fontSize: "12px",
    fontWeight: "600",
    marginBottom: "12px"
  },
  submitBtn: {
    width: "100%",
    height: "44px",
    background: "#3b82f6",
    border: "none",
    borderRadius: "12px",
    color: "#06080f",
    fontSize: "12.5px",
    fontWeight: "800",
    letterSpacing: "0.5px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
    marginTop: "6px",
    transition: "all 0.2s ease",
    boxShadow: "0 0 20px rgba(37, 99, 235, 0.3)"
  },
  footerRow: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "10px",
    marginTop: "16px"
  },
  modeSwitch: {
    fontSize: "12.5px",
    color: "#94a3b8"
  },
  switchLink: {
    background: "transparent",
    border: "none",
    color: "#3b82f6",
    fontWeight: "700",
    cursor: "pointer",
    textDecoration: "underline",
    paddingLeft: "4px"
  },
  demoShortcutRow: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    paddingTop: "10px",
    borderTop: "1px solid rgba(255, 255, 255, 0.06)",
    width: "100%",
    justifyContent: "center"
  },
  demoLabel: {
    fontSize: "11px",
    color: "#64748b",
    fontFamily: "var(--font-mono)"
  },
  demoBtn: {
    background: "rgba(255, 255, 255, 0.05)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
    color: "#cbd5e1",
    borderRadius: "16px",
    padding: "4px 10px",
    fontSize: "11px",
    cursor: "pointer",
    transition: "all 0.15s ease"
  }
};
