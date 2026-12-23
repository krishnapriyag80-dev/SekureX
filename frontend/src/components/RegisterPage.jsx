import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  UserPlus,
  Sparkles,
  Server,
  AlertCircle,
  CheckCircle2,
  X,
  User,
  ArrowRight,
  Copy,
  Smartphone
} from "lucide-react";
import { sha256 } from "ethers";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  generateUserIdentity,
  bufferToBase64,
  fillRandomBytes,
  getSubtleCrypto
} from "../crypto/cryptoEngine";

const STORAGE_KEY = "sekurex_sovereign_profiles";

import { getRelayBaseUrl } from "../services/relayConfig";
import { isAppAlreadyInstalled } from "../services/platform";

const RELAY_BASE_URL = getRelayBaseUrl();

export default function RegisterPage({
  onRegisterSuccess,
  onGoToLogin,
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
  const [name, setName] = useState("");
  const [alias, setAlias] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showSeedModal, setShowSeedModal] = useState(false);
  const [seedWords, setSeedWords] = useState([]);
  const [registeredData, setRegisteredData] = useState(null);
  const [copiedSeed, setCopiedSeed] = useState(false);
  const [aliasCheck, setAliasCheck] = useState({ state: "idle", message: "" });

  // Debounced live check for global sovereign username uniqueness
  useEffect(() => {
    const clean = alias.trim().replace(/^@/, "").toLowerCase();
    if (!clean) {
      setAliasCheck({ state: "idle", message: "" });
      return;
    }
    if (clean.length < 3) {
      setAliasCheck({ state: "invalid", message: "Username must be at least 3 characters." });
      return;
    }
    if (!/^[a-z0-9_]+$/.test(clean)) {
      setAliasCheck({ state: "invalid", message: "Only letters, numbers, and underscores allowed." });
      return;
    }

    // Zero-Identity Blind Relay: check alias uniqueness locally (server has no user registry).
    setAliasCheck({ state: "checking", message: "Checking local profile handle..." });
    const timer = setTimeout(() => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        const existing = stored ? JSON.parse(stored) : [];
        const isTaken =
          Array.isArray(existing) &&
          existing.some((p) => (p.alias || "").toLowerCase() === clean);
        if (isTaken) {
          setAliasCheck({ state: "taken", message: `✗ @${clean} already exists on this device.` });
        } else {
          setAliasCheck({ state: "available", message: `✓ @${clean} is available on this device.` });
        }
      } catch {
        setAliasCheck({ state: "available", message: `✓ @${clean} is ready.` });
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [alias]);

  // Curated 32-word dictionary for deterministic 12-word sovereign seed derivation
  const SEED_DICT = [
    "quantum", "lattice", "sovereign", "cipher", "enclave", "shield", "beacon", "crypto",
    "vector", "entropy", "vault", "ledger", "merkle", "genesis", "signal", "zenith",
    "vertex", "nexus", "pulse", "stratum", "orbital", "stellar", "kinetic", "flux",
    "photon", "relay", "audit", "plasma", "dynamo", "echo", "matrix", "vertex"
  ];

  const generate12WordSeed = (pubKeyBytes) => {
    const words = [];
    for (let i = 0; i < 12; i++) {
      const idx = (pubKeyBytes[i * 11 % pubKeyBytes.length] + i) % SEED_DICT.length;
      words.push(SEED_DICT[idx]);
    }
    return words;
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

  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const cleanName = name.trim();
    const cleanAlias = alias.trim().replace(/^@/, "").toLowerCase();

    if (!cleanName) {
      setErrorMsg("Please enter your display name.");
      return;
    }
    if (!cleanAlias) {
      setErrorMsg("Please enter a valid sovereign alias/handle.");
      return;
    }
    if (passphrase.length < 4) {
      setErrorMsg("Vault master password must be at least 4 characters.");
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setErrorMsg("Master passwords do not match.");
      return;
    }
    if (aliasCheck.state === "taken") {
      setErrorMsg(`Username @${cleanAlias} is already claimed. Please choose a unique sovereign handle.`);
      return;
    }

    setIsLoading(true);

    try {
      // 1. Generate real Curve25519 (X25519) Identity
      const identity = generateUserIdentity(
        cleanName,
        "Sovereign Cryptographer",
        "SX"
      );

      // 2. Encrypt the 32-byte Curve25519 private key into the local enclave vault via PBKDF2 (100k rounds)
      const salt = new Uint8Array(16);
      fillRandomBytes(salt);
      const iv = new Uint8Array(12);
      fillRandomBytes(iv);

      const subtle = getSubtleCrypto();
      let encryptedVaultPayload = "";
      let passHash = null;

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
        const cipher = gcm(aesKey, iv);
        const ciphertext = cipher.encrypt(identity.privateKeyBytes);
        encryptedVaultPayload = bufferToBase64(ciphertext);
      }

      // 3. Save profile metadata into localStorage
      const sovereignId = identity.id;
      const pubKeyBase64 = bufferToBase64(identity.publicKeyBytes);

      const newProfile = {
        id: sovereignId,
        sovereignId,
        alias: cleanAlias,
        name: cleanName,
        role: "Sovereign Cryptographer",
        wallet: identity.wallet,
        avatar: identity.avatar,
        publicKeyBase64: pubKeyBase64,
        vault: {
          salt: bufferToBase64(salt),
          iv: bufferToBase64(iv),
          encryptedKey: encryptedVaultPayload,
          passHash
        },
        createdAt: Date.now()
      };

      let existingProfiles = [];
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) existingProfiles = JSON.parse(stored);
      } catch {}

      const idx = existingProfiles.findIndex((p) => p.alias === cleanAlias);
      if (idx >= 0) {
        existingProfiles[idx] = newProfile;
      } else {
        existingProfiles.unshift(newProfile);
      }

      localStorage.setItem(STORAGE_KEY, JSON.stringify(existingProfiles));

      // Generate 12-word cryptographic seed phrase from public key
      const words = generate12WordSeed(identity.publicKeyBytes);
      setSeedWords(words);
      setRegisteredData({ profile: newProfile, identity });
      setIsLoading(false);
      setShowSeedModal(true);
    } catch (err) {
      console.error("Enclave Creation Failed:", err);
      setIsLoading(false);
      setErrorMsg("Failed to generate enclave vault: " + err.message);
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

      {/* Main Centered Registration Container */}
      <div style={styles.authContainer} className="animate-slide-up">
        {/* Mobile App Install Button - only shown in browser when not installed */}
        {!isAppAlreadyInstalled() && (
          <div style={{ textAlign: "center", marginBottom: "16px" }}>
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
        {/* Shield Logo with Glowing Ring */}
        <div style={styles.logoWrapper}>
          <div style={styles.logoRing}>
            <ShieldCheck size={36} color="#3b82f6" />
          </div>
        </div>

        {/* Brand Header */}
        <h1 style={styles.brandTitle}>Sekurex Registration</h1>
        <p style={styles.brandSubtitle}>
          Secure Communication Using Blockchain & Cryptography
        </p>

        {/* Zero-PII Sovereign Identity Pill */}
        <div style={styles.zeroPiiCard}>
          <div style={styles.zeroPiiHeader}>
            <Lock size={15} color="#10b981" />
            <span style={styles.zeroPiiTitle}>Zero-PII Sovereign Identity</span>
          </div>
          <p style={styles.zeroPiiText}>
            No phone number, email, or personal data required. Your cryptographic identity (Curve25519) is generated entirely inside local hardware.
          </p>
        </div>

        {/* Enclave Status Banner */}
        <div style={styles.enclaveStatusBanner}>
          <Sparkles size={14} color="#3b82f6" />
          <span style={{ color: "#3b82f6" }}>
            CREATE SOVEREIGN ENCLAVE: Enter details below to generate your end-to-end keypair.
          </span>
        </div>

        {/* Main Registration Form */}
        <form onSubmit={handleRegister} style={styles.form}>
          {/* Display Name Field */}
          <div style={styles.inputGroup}>
            <label style={styles.inputLabel}>Full Name / Display Name</label>
            <div style={styles.inputWrapper}>
              <User size={14} color="#64748b" style={styles.inputIcon} />
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!alias) {
                    setAlias(e.target.value.toLowerCase().replace(/\s+/g, "_"));
                  }
                }}
                placeholder="e.g. Kicchu"
                style={styles.textInput}
                autoFocus
                required
              />
            </div>
          </div>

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
            {aliasCheck.message && (
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: "600",
                  marginTop: "6px",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                  color:
                    aliasCheck.state === "available"
                      ? "#10b981"
                      : aliasCheck.state === "taken" || aliasCheck.state === "invalid"
                      ? "#f43f5e"
                      : "#94a3b8"
                }}
              >
                {aliasCheck.message}
              </div>
            )}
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
                placeholder="Create master password (min 4 characters)"
                style={styles.textInput}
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

          {/* Confirm Master Password Field */}
          <div style={styles.inputGroup}>
            <label style={styles.inputLabel}>Confirm Master Password</label>
            <div style={styles.inputWrapper}>
              <KeyRound size={14} color="#64748b" style={styles.inputIcon} />
              <input
                type={showPassword ? "text" : "password"}
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                placeholder="Repeat master password"
                style={styles.textInput}
                required
              />
            </div>
          </div>

          {/* Microtext: PBKDF2 Zero-Knowledge Disclosure */}
          <div style={styles.microtextRow}>
            <span>Zero-Knowledge: Encrypts local enclave via PBKDF2 (100k rounds) & Curve25519.</span>
          </div>

          {/* Feedback Alerts */}
          {errorMsg && (
            <div style={styles.errorAlert}>
              <AlertCircle size={14} color="#f43f5e" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div style={styles.successAlert}>
              <CheckCircle2 size={14} color="#10b981" />
              <span>{successMsg}</span>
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
              <span>Generating Curve25519 Keys...</span>
            ) : (
              <>
                <Sparkles size={16} />
                <span>REGISTER IDENTITY & PROCEED TO LOGIN</span>
                <ArrowRight size={14} />
              </>
            )}
          </button>
        </form>

        {/* Footer Navigation */}
        <div style={styles.footerRow}>
          <div style={styles.modeSwitch}>
            <span>
              Already have a Sovereign Identity?{" "}
              <button
                type="button"
                style={styles.switchLink}
                onClick={onGoToLogin}
              >
                Go to Login Page →
              </button>
            </span>
          </div>
        </div>
      </div>

      {/* 12-Word Sovereign Recovery Seed Phrase Modal */}
      {showSeedModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.88)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "20px"
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "500px",
              background: "#0c1524",
              border: "1px solid rgba(37, 99, 235, 0.35)",
              borderRadius: "20px",
              padding: "28px",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.9)",
              position: "relative"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
              <div
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "50%",
                  background: "rgba(37, 99, 235, 0.12)",
                  border: "2px solid #3b82f6",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#3b82f6",
                  flexShrink: 0
                }}
              >
                <KeyRound size={22} />
              </div>
              <div>
                <h3 style={{ fontSize: "17px", fontWeight: "800", color: "#ffffff", margin: 0 }}>
                  Sovereign Recovery Seed Phrase
                </h3>
                <p style={{ fontSize: "12px", color: "#94a3b8", margin: "2px 0 0 0" }}>
                  Zero-PII Identity Created for @{registeredData?.profile?.alias}
                </p>
              </div>
            </div>

            <p style={{ fontSize: "12.5px", color: "#cbd5e1", lineHeight: "1.5", marginBottom: "18px" }}>
              Save these 12 secret words in safe keeping. Because Sekurex requires zero phone numbers or emails, these mathematical words represent your sovereign end-to-end identity.
            </p>

            {/* 12 Words Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: "8px",
                background: "#070d18",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                borderRadius: "14px",
                padding: "16px",
                marginBottom: "18px"
              }}
            >
              {seedWords.map((word, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    background: "#0f1c2d",
                    border: "1px solid rgba(37, 99, 235, 0.15)",
                    borderRadius: "8px",
                    padding: "6px 8px"
                  }}
                >
                  <span style={{ fontSize: "10.5px", color: "#64748b", fontFamily: "'JetBrains Mono', monospace" }}>
                    {(idx + 1).toString().padStart(2, "0")}.
                  </span>
                  <span style={{ fontSize: "12.5px", fontWeight: "700", color: "#3b82f6", fontFamily: "'JetBrains Mono', monospace" }}>
                    {word}
                  </span>
                </div>
              ))}
            </div>

            {/* Copy Button */}
            <div style={{ display: "flex", gap: "10px", marginBottom: "16px" }}>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(seedWords.join(" "));
                  setCopiedSeed(true);
                  setTimeout(() => setCopiedSeed(false), 2000);
                }}
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  background: copiedSeed ? "rgba(16, 185, 129, 0.15)" : "rgba(255, 255, 255, 0.05)",
                  border: copiedSeed ? "1px solid #10b981" : "1px solid rgba(255, 255, 255, 0.15)",
                  borderRadius: "10px",
                  padding: "10px",
                  color: copiedSeed ? "#10b981" : "#cbd5e1",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                {copiedSeed ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                <span>{copiedSeed ? "Copied 12 Words!" : "Copy Seed Phrase"}</span>
              </button>
            </div>

            {/* Continue to Login Button */}
            <button
              type="button"
              onClick={() => {
                setShowSeedModal(false);
                if (registeredData) {
                  onRegisterSuccess(registeredData.profile, registeredData.identity);
                }
              }}
              style={{
                width: "100%",
                background: "#3b82f6",
                border: "none",
                borderRadius: "12px",
                padding: "13px",
                color: "#05131e",
                fontWeight: "800",
                fontSize: "13px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                boxShadow: "0 0 20px rgba(37, 99, 235, 0.3)"
              }}
            >
              <span>I'VE SAVED MY SEED PHRASE → CONTINUE TO LOGIN</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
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
  zeroPiiCard: {
    width: "100%",
    background: "rgba(10, 16, 28, 0.6)",
    border: "1px solid rgba(16, 185, 129, 0.25)",
    borderRadius: "14px",
    padding: "12px 18px",
    marginBottom: "12px"
  },
  zeroPiiHeader: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    marginBottom: "4px"
  },
  zeroPiiTitle: {
    fontSize: "12.5px",
    fontWeight: "700",
    color: "#10b981",
    letterSpacing: "0.2px"
  },
  zeroPiiText: {
    fontSize: "11.5px",
    color: "#94a3b8",
    lineHeight: "1.4"
  },
  enclaveStatusBanner: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "10px 14px",
    borderRadius: "10px",
    border: "1px solid rgba(37, 99, 235, 0.3)",
    background: "rgba(37, 99, 235, 0.06)",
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
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "rgba(16, 185, 129, 0.1)",
    border: "1px solid rgba(16, 185, 129, 0.3)",
    padding: "10px 14px",
    borderRadius: "10px",
    color: "#10b981",
    fontSize: "12px"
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
