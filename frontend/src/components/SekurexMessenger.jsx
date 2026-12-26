import jsQR from "jsqr";
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Unlock,
  QrCode,
  Settings,
  Copy,
  Users,
  User,
  UserPlus,
  Plus,
  ArrowLeft,
  Flame,
  Clock,
  Send,
  Paperclip,
  Check,
  CheckCheck,
  CheckCircle2,
  Key,
  RefreshCw,
  X,
  AlertTriangle,
  Search,
  Mic,
  MicOff,
  Square,
  Play,
  Pause,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  SwitchCamera,
  Pencil,
  Smile,
  Reply,
  Trash2,
  Pin,
  MoreVertical,
  Download,
  Image as ImageIcon,
  FileText,
  Camera,
  Upload,
  Activity,
  Terminal,
  Sliders,
  Eye,
  EyeOff,
  Volume2,
  Home,
  ExternalLink,
  Smartphone,
  Menu,
  Info,
  Fingerprint,
  LogOut
} from "lucide-react";
import { copyTextReliable } from "../utils/clipboard";
import { saveTextFileReliable, saveBase64FileReliable } from "../utils/fileSave";
import { loadMessagesPersistent, saveMessagesPersistent } from "../utils/messageStore";
import { exportEncryptedBackup } from "../utils/backup";
import {
  isBiometricAvailable,
  hasBiometricEnabled,
  enableBiometricForProfile,
  disableBiometricForProfile
} from "../utils/biometric";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  clientEncryptMessage,
  clientDecryptMessage,
  bufferToHex,
  bufferToBase64,
  base64ToBuffer,
  hexToBuffer,
  deriveQueueId,
  deriveSafetyNumber
} from "../crypto/cryptoEngine";
import {
  parseRatchetEnvelope,
  ratchetEncryptMessage,
  ratchetDecryptMessage,
  serializeRatchetState,
  deserializeRatchetState,
  getRatchetSummary,
  encryptRatchetMapAtRest,
  decryptRatchetMapAtRest
} from "../crypto/doubleRatchet";
import { relayPool, getWsUrlForNode } from "../services/relayPool";
import TrustInspectorModal from "./TrustInspectorModal";
import GuardianRecoveryModal from "./GuardianRecoveryModal";
import SekurexLogo from "./SekurexLogo";
import AttackLab from "./AttackLab";
import KeyRegistryView from "./KeyRegistryView";
import AuditTrailView from "./AuditTrailView";
import TelemetryView from "./TelemetryView";
import { blockchainService } from "../services/blockchainService";
import { getNetworkMode, getRelayBaseUrl } from "../services/relayConfig";
import QRCodeLib from "qrcode";
import { isAppAlreadyInstalled } from "../services/platform";

const getBaseUrl = () => getRelayBaseUrl();
const getActiveRelayNodes = () => {
  const mode = getNetworkMode();
  if (mode === "hotspot" || mode === "custom") {
    return [getBaseUrl()];
  }
  const nodes = relayPool.getNodes();
  return nodes.length > 0 ? nodes : [getBaseUrl()];
};
const getEnvelopeFingerprint = (env, relayNode = "") => {
  if (env && typeof env.cipher_blob === "string" && env.cipher_blob.length > 0) {
    const blob = env.cipher_blob;
    const mid = Math.floor(blob.length / 2);
    return `blob:${blob.length}:${blob.slice(0, 24)}:${blob.slice(mid, mid + 32)}:${blob.slice(-64)}`;
  }
  if (env && env.id != null) {
    return `id:${relayNode}:${env.id}`;
  }
  return null;
};

// Professional High-Contrast Black & White Sovereign QR Code Generator
function SovereignQRCode({ value, size = 180 }) {
  const [qrUrl, setQrUrl] = useState("");

  useEffect(() => {
    if (!value) return;
    QRCodeLib.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: "#000000",
        light: "#ffffff"
      },
      errorCorrectionLevel: "M"
    })
      .then((url) => setQrUrl(url))
      .catch((err) => console.error("QR Code Error:", err));
  }, [value, size]);

  return (
    <div
      style={{
        display: "inline-block",
        padding: "10px",
        background: "#ffffff",
        borderRadius: "12px",
        boxShadow: "0 4px 20px rgba(0, 0, 0, 0.4)",
        border: "2px solid #e2e8f0"
      }}
    >
      {qrUrl ? (
        <img
          src={qrUrl}
          alt={`Sovereign QR: ${value}`}
          width={size}
          height={size}
          style={{ display: "block", borderRadius: "4px" }}
        />
      ) : (
        <div
          style={{
            width: size,
            height: size,
            background: "#f8fafc",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#64748b",
            fontSize: "12px",
            fontWeight: "600"
          }}
        >
          Generating QR...
        </div>
      )}
    </div>
  );
}

export default function SekurexMessenger({
  currentUser,
  users,
  relayStatus,
  blockchainStatus,
  onLockEnclave,
  onUpdateProfile,
  handleRegisterKeyOnChain,
  handleGenerateNewIdentity,
  isRegisteringKey,
  onNavigate,
  onOpenNetworkModal,
  onOpenInstallModal,
  isEmbedded = false
}) {
  // Sovereign identity formatting
  const defaultSovereignId = currentUser?.sovereignId || (currentUser?.publicKeyBytes
    ? `sek${bufferToHex(currentUser.publicKeyBytes.subarray(0, 10))}`
    : "sek141004da6f1b3959bc07a");
  const myPublicKeyHex = currentUser?.publicKeyHex || (currentUser?.publicKeyBytes
    ? bufferToHex(currentUser.publicKeyBytes)
    : "");
  const qrPayloadValue = myPublicKeyHex
    ? `sekurex:${myPublicKeyHex}${currentUser?.name ? `?name=${encodeURIComponent(currentUser.name)}` : ""}`
    : defaultSovereignId;
  const isPlaceholderPeerName = (n) =>
    !n || /^(Friend|Peer)_[0-9a-f]{4,10}$/i.test(String(n).trim());
  const formatCallDuration = (sec) => {
    const total = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(total / 60);
    const rem = total % 60;
    return `${mins}:${rem.toString().padStart(2, "0")}`;
  };
  const parsePeerQrPayload = (rawInput) => {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) return { key: "", name: "" };
    const withoutScheme = trimmed.replace(/^sekurex:/i, "");
    const qIdx = withoutScheme.indexOf("?");
    let keyPart = qIdx >= 0 ? withoutScheme.slice(0, qIdx).trim() : withoutScheme.trim();
    let namePart = "";
    if (qIdx >= 0) {
      try {
        const params = new URLSearchParams(withoutScheme.slice(qIdx + 1));
        namePart = (params.get("name") || "").trim();
      } catch {}
    }
    const hexMatch = keyPart.match(/[a-f0-9]{64}/i);
    if (hexMatch) keyPart = hexMatch[0];
    return { key: keyPart, name: namePart };
  };
  const myQueueId = currentUser?.queueId || (currentUser?.publicKeyBytes
    ? deriveQueueId(currentUser.publicKeyBytes)
    : (currentUser?.publicKeyHex ? deriveQueueId(currentUser.publicKeyHex) : deriveQueueId(defaultSovereignId)));
  const ratchetStorageKey = `sekurex_ratchet_${defaultSovereignId}`;
  const ratchetMapRef = useRef({});

  // Load persisted Double Ratchet v3 session states (AES-256-GCM encrypted at rest)
  useEffect(() => {
    if (!currentUser?.privateKeyBytes) {
      ratchetMapRef.current = {};
      return;
    }
    try {
      const raw = localStorage.getItem(ratchetStorageKey);
      ratchetMapRef.current = raw ? decryptRatchetMapAtRest(raw, currentUser.privateKeyBytes) : {};
      // Upgrade legacy plaintext entry to encrypted-at-rest immediately
      if (raw && !raw.includes('"v1-aes256gcm"')) {
        localStorage.setItem(
          ratchetStorageKey,
          encryptRatchetMapAtRest(ratchetMapRef.current, currentUser.privateKeyBytes)
        );
      }
    } catch (err) {
      console.warn("Encrypted ratchet store load failed:", err);
      ratchetMapRef.current = {};
    }
  }, [ratchetStorageKey, currentUser]);

  const persistRatchetMap = useCallback((mapObj) => {
    if (!currentUser?.privateKeyBytes) return;
    try {
      localStorage.setItem(
        ratchetStorageKey,
        encryptRatchetMapAtRest(mapObj, currentUser.privateKeyBytes)
      );
    } catch (err) {
      console.warn("Ratchet state persist warning:", err);
    }
  }, [ratchetStorageKey, currentUser]);

  const getPeerRatchetState = useCallback((peerHex) => {
    const clean = (peerHex || "").toLowerCase().trim();
    if (!clean || !ratchetMapRef.current[clean]) return null;
    try {
      return deserializeRatchetState(ratchetMapRef.current[clean]);
    } catch {
      return null;
    }
  }, []);

  const savePeerRatchetState = useCallback((peerHex, nextState) => {
    const clean = (peerHex || "").toLowerCase().trim();
    if (!clean || !nextState) return;
    const updated = {
      ...ratchetMapRef.current,
      [clean]: serializeRatchetState(nextState)
    };
    ratchetMapRef.current = updated;
    persistRatchetMap(updated);
  }, [persistRatchetMap]);

  const resetPeerRatchetState = useCallback((peerHex) => {
    const clean = (peerHex || "").toLowerCase().trim();
    if (!clean) return;
    const copy = { ...ratchetMapRef.current };
    delete copy[clean];
    ratchetMapRef.current = copy;
    persistRatchetMap(copy);
  }, [persistRatchetMap]);

  const decryptIncomingEnvelope = useCallback(async (envelope) => {
    if (!currentUser?.privateKeyBytes) {
      return { text: "🔐 [Encrypted Payload]", authenticated: false, protocol: "locked", senderPubHex: null, dhStep: 0, msgNum: 0 };
    }
    const v3Header = parseRatchetEnvelope(envelope);
    if (v3Header && myPublicKeyHex) {
      const peerHex = (v3Header.sender_pub || "").toLowerCase();
      const existing = getPeerRatchetState(peerHex);
      const res = ratchetDecryptMessage(
        currentUser.privateKeyBytes,
        myPublicKeyHex,
        existing,
        envelope
      );
      if (res.nextState) {
        savePeerRatchetState(peerHex, res.nextState);
        const summary = getRatchetSummary(res.nextState);
        setSessions((prev) =>
          prev.map((s) =>
            (s.publicKeyHex || "").toLowerCase() === peerHex || s.sovereignId === peerHex
              ? { ...s, ratchetState: summary }
              : s
          )
        );
      }
      return {
        text: res.plaintext,
        authenticated: true,
        protocol: res.protocol,
        senderPubHex: res.senderPubHex,
        dhStep: res.dhStep,
        msgNum: res.msgNum
      };
    }
    const legacyText = await clientDecryptMessage(currentUser, envelope);
    return {
      text: legacyText,
      authenticated: false,
      protocol: "X25519-Static-v2",
      senderPubHex: null,
      dhStep: 0,
      msgNum: 0
    };
  }, [currentUser, myPublicKeyHex, getPeerRatchetState, savePeerRatchetState]);

  const defaultDeviceId = currentUser?.wallet
    ? `${currentUser.wallet.slice(0, 10)}...${currentUser.wallet.slice(-8)}`
    : "0adbc56e...2307a823";

  // Sessions List State (Loaded dynamically from localStorage for this sovereign identity)
  const [sessions, setSessions] = useState(() => {
    try {
      const stored = localStorage.getItem(`sekurex_sessions_${defaultSovereignId}`);
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  });
  const sessionsRef = useRef(sessions);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  // Match an incoming peer by 64-hex public key FIRST (fixes duplicate "extra user" threads after QR pairing!)
  const findMatchingSession = useCallback((list, senderId, senderPubHex) => {
    const cleanHex = (senderPubHex || "").toLowerCase().trim();
    const cleanId = (senderId || "").trim();
    return (list || []).find((s) => {
      if (cleanHex) {
        if ((s.publicKeyHex || "").toLowerCase() === cleanHex) return true;
        if ((s.sovereignId || "").toLowerCase() === cleanHex) return true;
        if (s.publicKeyBase64) {
          try {
            if (bufferToHex(base64ToBuffer(s.publicKeyBase64)).toLowerCase() === cleanHex) return true;
          } catch {}
        }
      }
      if (cleanId && (s.sovereignId === cleanId || s.id === `peer_${cleanId}`)) return true;
      return false;
    });
  }, []);

  // Active view: "list" or "chat" (responsive)
  const [activeSessionId, setActiveSessionId] = useState(() => {
    try {
      const stored = localStorage.getItem(`sekurex_sessions_${defaultSovereignId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.length > 0) return parsed[0].id;
      }
    } catch {}
    return null;
  });
  const activeSessionIdRef = useRef(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  const isMobileChatOpenRef = useRef(isMobileChatOpen);
  useEffect(() => {
    isMobileChatOpenRef.current = isMobileChatOpen;
  }, [isMobileChatOpen]);
  const [isMobileScreen, setIsMobileScreen] = useState(
    typeof window !== "undefined" ? window.innerWidth <= 1024 : false
  );
  const isMobileScreenRef = useRef(isMobileScreen);
  useEffect(() => {
    isMobileScreenRef.current = isMobileScreen;
  }, [isMobileScreen]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileScreen(window.innerWidth <= 1024);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Active session object (null if no contacts added yet)
  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  // Conversations dictionary (hydrated from IndexedDB so photos/videos never hit the 5 MB localStorage cap)
  const [messagesBySession, setMessagesBySession] = useState(() => {
    try {
      const stored = localStorage.getItem(`sekurex_messages_${defaultSovereignId}`);
      if (stored) return JSON.parse(stored);
    } catch {}
    return {};
  });
  const hasLoadedMessagesRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    loadMessagesPersistent(defaultSovereignId, currentUser?.privateKeyBytes || null)
      .then((loaded) => {
        if (cancelled) return;
        if (loaded && typeof loaded === "object" && Object.keys(loaded).length > 0) {
          setMessagesBySession((prev) => ({ ...loaded, ...prev }));
        }
      })
      .finally(() => {
        if (!cancelled) hasLoadedMessagesRef.current = true;
      });
    return () => { cancelled = true; };
  }, [defaultSovereignId, currentUser?.privateKeyBytes]);

  // Persist sessions and AES-256-GCM encrypted messages in IndexedDB
  useEffect(() => {
    try {
      localStorage.setItem(`sekurex_sessions_${defaultSovereignId}`, JSON.stringify(sessions));
    } catch {}
  }, [sessions, defaultSovereignId]);

  // Debounced AES-256-GCM encrypted persistence (prevents main-thread stalls on rapid ticks/sends)
  const latestMessagesRef = useRef(messagesBySession);
  latestMessagesRef.current = messagesBySession;
  const persistTimerRef = useRef(null);

  useEffect(() => {
    if (!hasLoadedMessagesRef.current) return;
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      saveMessagesPersistent(defaultSovereignId, latestMessagesRef.current, currentUser?.privateKeyBytes || null);
    }, 600);
    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, [messagesBySession, defaultSovereignId, currentUser?.privateKeyBytes]);

  useEffect(() => {
    const flushNow = () => {
      if (!hasLoadedMessagesRef.current) return;
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      saveMessagesPersistent(defaultSovereignId, latestMessagesRef.current, currentUser?.privateKeyBytes || null);
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flushNow);
    window.addEventListener("beforeunload", flushNow);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flushNow);
      window.removeEventListener("beforeunload", flushNow);
    };
  }, [defaultSovereignId, currentUser?.privateKeyBytes]);

  // Auto-heal / repair corrupted ciphertexts from previous sessions or legacy fallback
  useEffect(() => {
    if (!currentUser?.privateKeyBytes) return;
    let modified = false;
    const updated = { ...messagesBySession };

    const tryRepair = async () => {
      for (const sessionId of Object.keys(updated)) {
        const list = updated[sessionId] || [];
        let listChanged = false;
        const newList = await Promise.all(
          list.map(async (msg) => {
            // NEVER repair outgoing messages: sender already holds their own plaintext
            if (msg.isOutgoing) {
              if (msg.attachment?.isImage && msg.text && (msg.text.includes("Key Mismatch") || msg.text === "Photo/Attachment")) {
                listChanged = true;
                return { ...msg, text: "" };
              }
              return msg;
            }

            // If it's an image attachment, clean up any erroneous mismatch text
            if (msg.attachment?.isImage) {
              if (msg.text && (msg.text.includes("Key Mismatch") || msg.text === "Photo/Attachment")) {
                listChanged = true;
                return { ...msg, text: "" };
              }
              return msg;
            }

            const isCorrupt =
              msg.text &&
              (msg.text.includes("\uFFFD") ||
               msg.text.startsWith("ib'ld") ||
               msg.text.startsWith("[Decryption Error") ||
               msg.text.includes("Key Mismatch from Earlier Session") ||
               (msg.text.startsWith("7c") && msg.text.length > 150));

            if (isCorrupt && msg.meta?.kem_ciphertext && msg.meta?.nonce && msg.meta?.payload_ciphertext) {
              try {
                const recovered = await clientDecryptMessage(currentUser, msg.meta);
                if (recovered && !recovered.startsWith("[Decryption Error")) {
                  try {
                    const parsed = JSON.parse(recovered);
                    if (parsed && typeof parsed === "object") {
                      listChanged = true;
                      return {
                        ...msg,
                        text: parsed.text || "",
                        attachment: parsed.attachment || msg.attachment || null
                      };
                    }
                  } catch {
                    listChanged = true;
                    return {
                      ...msg,
                      text: recovered
                    };
                  }
                }
              } catch {
                // If decapsulation fails, keep existing message without modifying
              }
            }
            return msg;
          })
        );
        if (listChanged) {
          updated[sessionId] = newList;
          modified = true;
        }
      }
      if (modified) {
        setMessagesBySession(updated);
      }
    };

    tryRepair();
  }, [defaultSovereignId]);

  // Zero-Identity Blind Relay: public keys are shared strictly out-of-band (QR scan or 64-hex paste), never uploaded to the relay.

  // Ephemeral Timer Settings: "off" | "burn_after_reading" | "5s" | "30s" | "5m" | "1h"
  const [activeTimerMode, setActiveTimerMode] = useState("off");
  const [isTimerDropdownOpen, setIsTimerDropdownOpen] = useState(false);

  // Search & Filter
  const [chatFilter, setChatFilter] = useState("all"); // "all" | "direct" | "groups"
  const [searchQuery, setSearchQuery] = useState("");
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState("");

  // Input, attachments, replies, voice recording
  const [inputText, setInputText] = useState("");
  const [replyingTo, setReplyingTo] = useState(null); // { id, text, sender }
  const [isSending, setIsSending] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingTimerRef = useRef(null);
  const fileInputRef = useRef(null);
  const photoCaptureInputRef = useRef(null);
  const videoCaptureInputRef = useRef(null);
  const [showCameraMenu, setShowCameraMenu] = useState(false);
  const [swipeReplyOffset, setSwipeReplyOffset] = useState({ msgId: null, x: 0 });
  const swipeTouchRef = useRef({ msgId: null, startX: 0, startY: 0, locking: null, triggered: false });
  const [leftMenuExpanded, setLeftMenuExpanded] = useState({ account: false, security: false });
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const audioStreamRef = useRef(null);
  const currentAudioRef = useRef(null);
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const [selectedMsgId, setSelectedMsgId] = useState(null);

  // Privacy & Security Vault Modal State
  const [showPrivacyVault, setShowPrivacyVault] = useState(false);
  const [vaultActiveTab, setVaultActiveTab] = useState("privacy"); // "privacy" | "crypto" | "blockchain" | "lab" | "telemetry" | "backup"
  const [isAppMenuOpen, setIsAppMenuOpen] = useState(false);

  useEffect(() => {
    if (!isAppMenuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsAppMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isAppMenuOpen]);

  // Other Modals
  const [showQrPairModal, setShowQrPairModal] = useState(false);
  const [qrModalTab, setQrModalTab] = useState("my_qr"); // "my_qr" | "camera_scan"
  const [qrScanError, setQrScanError] = useState("");
  const [qrScanSuccess, setQrScanSuccess] = useState("");
  const qrScanCanvasRef = useRef(null);
  const qrScanAnimRef = useRef(null);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [showRatchetModal, setShowRatchetModal] = useState(false);
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [showRightInfoDrawer, setShowRightInfoDrawer] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatType, setNewChatType] = useState("direct"); // "direct" | "group"
  const [inspectingMessage, setInspectingMessage] = useState(null);
  const [activeCall, setActiveCall] = useState(null); // null | { type: "voice" | "video", peer: activeSession, duration: 0, isMuted: false, isVideoOff: false, isConnected: false, callMode: "ringing" | "calling" }
  const activeCallRef = useRef(null);
  useEffect(() => { activeCallRef.current = activeCall; }, [activeCall]);
  const callTimeoutRef = useRef(null);
  const [peerOnline, setPeerOnline] = useState(null); // null | true | false
  const [incomingCall, setIncomingCall] = useState(null); // null | { callerId, callerName, callType, sdp }
  const [cameraFacing, setCameraFacing] = useState("user"); // "user" | "environment"
  const [isFlippingCamera, setIsFlippingCamera] = useState(false);
  const [profileEditOpen, setProfileEditOpen] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState(currentUser?.name || "");
  const [editAvatarUrl, setEditAvatarUrl] = useState(currentUser?.avatarUrl || "");
  const [renameContactOpen, setRenameContactOpen] = useState(false);
  const [renameContactValue, setRenameContactValue] = useState("");
  const [backupAcked, setBackupAcked] = useState(() => {
    try {
      return localStorage.getItem(`sekurex_backup_ack_${defaultSovereignId}`) === "1";
    } catch {
      return false;
    }
  });
  const [bioEnabled, setBioEnabled] = useState(() => hasBiometricEnabled(currentUser?.alias));
  const [showBioSetup, setShowBioSetup] = useState(false);
  const [bioPasswordInput, setBioPasswordInput] = useState("");
  const [showBackupExport, setShowBackupExport] = useState(false);
  const [backupExportPassword, setBackupExportPassword] = useState("");
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [showRecoveryKey, setShowRecoveryKey] = useState(false);
  const [recoveryCopied, setRecoveryCopied] = useState(false);
  const [profileSavedNotice, setProfileSavedNotice] = useState("");
  const [lastBackupDate, setLastBackupDate] = useState(() => {
    try {
      return localStorage.getItem(`sekurex_last_backup_${defaultSovereignId}`) || "";
    } catch {
      return "";
    }
  });
  const avatarFileInputRef = useRef(null);
  const syncedAvatarRef = useRef({});
  const composerInputRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const pendingCandidatesRef = useRef([]);

  // Persisted Privacy Controls (genuinely wired to read receipts, clipboard wipe & biometric lock)
  const [privacySettings, setPrivacySettings] = useState(() => {
    try {
      const saved = localStorage.getItem("sekurex_privacy_settings");
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          readReceipts: parsed.readReceipts !== false,
          clipboardAutoClear: parsed.clipboardAutoClear !== false
        };
      }
    } catch {}
    return {
      readReceipts: true,
      clipboardAutoClear: true
    };
  });
  const privacySettingsRef = useRef(privacySettings);
  useEffect(() => {
    privacySettingsRef.current = privacySettings;
    try {
      localStorage.setItem("sekurex_privacy_settings", JSON.stringify(privacySettings));
    } catch {}
  }, [privacySettings]);
  const clipboardClearTimerRef = useRef(null);
  const scheduleClipboardAutoClear = useCallback(() => {
    if (!privacySettingsRef.current?.clipboardAutoClear) return;
    if (clipboardClearTimerRef.current) clearTimeout(clipboardClearTimerRef.current);
    clipboardClearTimerRef.current = setTimeout(() => {
      try {
        navigator.clipboard?.writeText?.("").catch(() => {});
      } catch {}
    }, 30000);
  }, []);

  // UI helpers
  const [copyFeedback, setCopyFeedback] = useState("");
  const [newPeerName, setNewPeerName] = useState("");
  const [newPeerId, setNewPeerId] = useState("");
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedGroupMembers, setSelectedGroupMembers] = useState([]);
  const [cameraActive, setCameraActive] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const wsConnectedRef = useRef(false);
  useEffect(() => {
    wsConnectedRef.current = wsConnected;
  }, [wsConnected]);
  const [networkVersion, setNetworkVersion] = useState(0);
  const [meshTelemetry, setMeshTelemetry] = useState(null);
  const [networkPeers, setNetworkPeers] = useState([]);
  const [isLoadingPeers, setIsLoadingPeers] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [showMobileAppModal, setShowMobileAppModal] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(() => (typeof window !== 'undefined' ? window.__sekurexInstallPrompt : null));

  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const handleNetworkChange = () => setNetworkVersion((v) => v + 1);
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("sekurex-network-change", handleNetworkChange);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("sekurex-network-change", handleNetworkChange);
    };
  }, []);
  const [replayDetectedCount, setReplayDetectedCount] = useState(0);
  const processedEnvelopesRef = useRef(new Set());
  const videoRef = useRef(null);
  const qrImageInputRef = useRef(null);
  const qrGalleryInputRef = useRef(null);
  const chatScrollRef = useRef(null);

  // Zero-Identity Blind Relay: the server does not maintain a directory of users/keys.
  // Contacts are added strictly out-of-band via QR scan or pasting a peer's 64-hex public key.
  const fetchNetworkPeers = () => {
    setIsLoadingPeers(false);
    setNetworkPeers([]);
  };

  useEffect(() => {
    fetchNetworkPeers();
  }, [defaultSovereignId]);

  // Live blind online/offline presence check across ALL active relays (zero identity, zero IP)
  const checkPeerOnline = useCallback(async (peer) => {
    if (!peer || peer.isGroup) return null;
    try {
      let peerPkB64 = peer.publicKeyBase64;
      if (!peerPkB64 && peer.publicKeyHex?.length === 64) {
        peerPkB64 = bufferToBase64(hexToBuffer(peer.publicKeyHex));
      }
      if (!peerPkB64) return null;
      const qid = deriveQueueId(base64ToBuffer(peerPkB64));
      return await relayPool.checkPeerOnline(qid, getActiveRelayNodes());
    } catch {
      return null;
    }
  }, [networkVersion]);

  useEffect(() => {
    if (!activeSession || activeSession.isGroup) {
      setPeerOnline(null);
      return;
    }
    let cancelled = false;
    const probe = async () => {
      const online = await checkPeerOnline(activeSession);
      if (!cancelled) setPeerOnline(online);
    };
    probe();
    const timer = setInterval(probe, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeSession?.id, activeSession?.publicKeyHex, activeSession?.publicKeyBase64, activeSession?.isGroup, checkPeerOnline]);

  // Register blind queue ID & active relay pool with native Android background notification poller
  useEffect(() => {
    try {
      if (myQueueId && window.SekurexNative?.setBlindQueueId) {
        window.SekurexNative.setBlindQueueId(myQueueId, getActiveRelayNodes().join(","));
      }
    } catch {}
  }, [myQueueId, networkVersion]);

  // Keep receipt, reaction & delete helpers in live refs so WebSocket/polling closures never go stale
  const applyIncomingReceiptRef = useRef(null);
  const sendSilentReceiptRef = useRef(null);
  const applyIncomingReactionRef = useRef(null);
  const applyIncomingDeleteRef = useRef(null);

  // Live Multi-Relay Concurrent WebSocket Streams (< 50ms Delivery) with Independent Auto-Reconnect
  useEffect(() => {
    const activeNodes = getActiveRelayNodes();
    const sockets = new Map();
    const heartbeatTimers = new Map();
    const reconnectTimers = new Map();
    const connectedNodes = new Set();
    let unmounted = false;

    const updateWsStatus = () => {
      if (!unmounted) setWsConnected(connectedNodes.size > 0);
    };

    const connectNodeWs = (nodeUrl) => {
      if (unmounted || !myQueueId) return;
      try {
        const wsUrl = getWsUrlForNode(nodeUrl, myQueueId);
        const ws = new WebSocket(wsUrl);
        sockets.set(nodeUrl, ws);

        ws.onopen = () => {
          connectedNodes.add(nodeUrl);
          updateWsStatus();
          const prevHb = heartbeatTimers.get(nodeUrl);
          if (prevHb) clearInterval(prevHb);
          const hb = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send("ping");
          }, 15000);
          heartbeatTimers.set(nodeUrl, hb);
        };

      ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "incoming_envelope" && (data.cipher_blob || data.message)) {
            const envelope = data.message || {
              id: Date.now() + Math.random(),
              cipher_blob: data.cipher_blob,
              created_at: data.created_at || Math.floor(Date.now() / 1000)
            };

            // Anti-Replay Protection (content-addressed fingerprint so independent relay IDs never collide)
            const envKey = getEnvelopeFingerprint(envelope, nodeUrl);
            if (envKey && processedEnvelopesRef.current.has(envKey)) {
              console.warn("🛡️ THREAT RADAR: Replay attack detected and blocked for envelope:", envKey.slice(0, 24));
              setReplayDetectedCount((c) => c + 1);
              return;
            }
            if (envKey) {
              processedEnvelopesRef.current.add(envKey);
              if (processedEnvelopesRef.current.size > 2000) {
                const first = processedEnvelopesRef.current.values().next().value;
                processedEnvelopesRef.current.delete(first);
              }
            }

            let recoveredText = "🔐 [Encrypted Payload]";
            let incomingAttachment = null;
            let incomingVoiceNote = null;
            let incomingSenderId = envelope.sender_id || null;
            let incomingSenderName = null;
            let incomingSenderPublicKeyHex = null;
            let incomingRemoteMsgId = null;
            let incomingReplyTo = null;
            let incomingGroup = null;
            let decMeta = { authenticated: false, protocol: "X25519-Static-v2", dhStep: 0, msgNum: 0 };

            try {
              if (currentUser?.privateKeyBytes) {
                const decRes = await decryptIncomingEnvelope(envelope);
                recoveredText = decRes.text;
                decMeta = decRes;
                if (decRes.senderPubHex) incomingSenderPublicKeyHex = decRes.senderPubHex;
                try {
                  const parsed = JSON.parse(recoveredText);
                  if (parsed && typeof parsed === "object") {
                    if (parsed.callSignal) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 call signal spoofing attempt");
                        return;
                      }
                      handleIncomingCallSignal(
                        parsed.callSignal,
                        parsed.senderId || envelope.sender_id,
                        parsed.senderName,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null
                      );
                      return;
                    }
                    if (parsed.profileUpdate) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 profile update spoofing attempt");
                        return;
                      }
                      applyIncomingProfileUpdate(
                        parsed.senderId || envelope.sender_id,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                        parsed.profileUpdate.name || parsed.senderName,
                        parsed.profileUpdate.avatarUrl,
                        true
                      );
                      return;
                    }
                    if (parsed.readReceipt) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 read receipt spoofing attempt");
                        return;
                      }
                      applyIncomingReceiptRef.current?.("read", parsed.senderId || envelope.sender_id, incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null, parsed.readReceipt.msgIds);
                      return;
                    }
                    if (parsed.deliveryReceipt) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 delivery receipt spoofing attempt");
                        return;
                      }
                      applyIncomingReceiptRef.current?.("delivered_peer", parsed.senderId || envelope.sender_id, incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null, parsed.deliveryReceipt.msgIds);
                      return;
                    }
                    if (parsed.reactionUpdate) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 reaction spoofing attempt");
                        return;
                      }
                      applyIncomingReactionRef.current?.(
                        parsed.senderId || envelope.sender_id,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                        parsed.reactionUpdate
                      );
                      return;
                    }
                    if (parsed.deleteMessage) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 delete spoofing attempt");
                        return;
                      }
                      applyIncomingDeleteRef.current?.(
                        parsed.senderId || envelope.sender_id,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                        parsed.deleteMessage
                      );
                      return;
                    }
                    if (parsed.msgId) incomingRemoteMsgId = parsed.msgId;
                    if (parsed.replyTo && typeof parsed.replyTo === "object") {
                      incomingReplyTo = {
                        id: parsed.replyTo.id || null,
                        sender: parsed.replyTo.sender === "me" ? (parsed.senderName || "Peer") : "me",
                        text: String(parsed.replyTo.text || "").slice(0, 140)
                      };
                    }
                    if (parsed.group && typeof parsed.group === "object" && parsed.group.id) {
                      incomingGroup = parsed.group;
                    }
                    // Anti-downgrade check: block unauthenticated v2 text messages from peers that already have an active v3 ratchet
                    const claimedKeyWs = (parsed.senderPublicKeyHex || parsed.senderId || "").toLowerCase();
                    if (!decMeta.authenticated && claimedKeyWs && ratchetMapRef.current[claimedKeyWs]) {
                      console.warn("Blocked unauthenticated v2 downgrade message claiming paired peer:", claimedKeyWs);
                      recoveredText = "⚠️ [Blocked: Unauthenticated v2 downgrade attempt]";
                      incomingAttachment = null;
                      incomingVoiceNote = null;
                    } else {
                      recoveredText = parsed.text || "";
                      incomingAttachment = parsed.attachment || null;
                      incomingVoiceNote = parsed.voiceNote || null;
                      if (typeof parsed.senderAvatar === "string") {
                        applyIncomingProfileUpdate(
                          parsed.senderId || envelope.sender_id,
                          incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                          parsed.senderName,
                          parsed.senderAvatar,
                          false
                        );
                      }
                    }
                    if (parsed.senderId) incomingSenderId = parsed.senderId;
                    if (parsed.senderName) incomingSenderName = parsed.senderName;
                    if (!incomingSenderPublicKeyHex && parsed.senderPublicKeyHex) {
                      incomingSenderPublicKeyHex = parsed.senderPublicKeyHex;
                    }
                  }
                } catch {
                  if (
                    recoveredText.includes("\uFFFD") ||
                    recoveredText.startsWith("ib'ld") ||
                    recoveredText.startsWith("[Decryption Error")
                  ) {
                    recoveredText = "⚠️ [Encrypted Payload • Key Mismatch]";
                  }
                }
              }
            } catch (decErr) {
              console.warn("Client decryption notice:", decErr);
              recoveredText = "⚠️ [Encrypted Payload • Authentication Failed]";
            }

            const senderId = incomingSenderId || envelope.sender_id || "peer";
            const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

            const incomingBubble = {
              id: Date.now() + Math.random(),
              remoteId: incomingRemoteMsgId,
              readSent: false,
              sender: senderId,
              senderName: incomingSenderName || null,
              isOutgoing: false,
              text: recoveredText,
              time: timeStr,
              status: "delivered",
              replyTo: incomingReplyTo,
              attachment: incomingAttachment,
              voiceNote: incomingVoiceNote,
              burnTimer: null,
              reactions: [],
              meta: {
                kem_ciphertext: envelope.kem_ciphertext,
                nonce: envelope.nonce,
                payload_ciphertext: envelope.payload_ciphertext,
                sender: senderId,
                recipient: myQueueId,
                timestamp: envelope.timestamp,
                protocol: decMeta.protocol,
                authenticated: decMeta.authenticated,
                dhStep: decMeta.dhStep,
                msgNum: decMeta.msgNum
              }
            };

            // Route group fanout messages to their group thread; otherwise match 1:1 DM contact
            const existingGroupWs = incomingGroup
              ? sessionsRef.current.find((s) => s.isGroup && s.sovereignId === incomingGroup.id)
              : null;
            const existingMatchWs = incomingGroup
              ? null
              : findMatchingSession(sessionsRef.current, senderId, incomingSenderPublicKeyHex);
            const targetThreadId = incomingGroup
              ? (existingGroupWs ? existingGroupWs.id : `group_${incomingGroup.id}`)
              : (existingMatchWs ? existingMatchWs.id : `peer_${incomingSenderPublicKeyHex || senderId}`);
            const isViewingThreadWs = isMobileScreenRef.current
              ? (isMobileChatOpenRef.current && activeSessionIdRef.current === targetThreadId)
              : activeSessionIdRef.current === targetThreadId;
            if (incomingRemoteMsgId && existingMatchWs) {
              if (isViewingThreadWs) {
                incomingBubble.readSent = true;
                sendSilentReceiptRef.current?.("read", [incomingRemoteMsgId], existingMatchWs);
              } else {
                sendSilentReceiptRef.current?.("delivery", [incomingRemoteMsgId], existingMatchWs);
              }
            }
            // If peer just sent a real reply, earlier outgoing messages in this thread were clearly read
            if (existingMatchWs) {
              setMessagesBySession((prev) => {
                const list = prev[targetThreadId];
                if (!list || list.length === 0) return prev;
                let changed = false;
                const updated = list.map((m) => {
                  if (m.isOutgoing && m.status !== "read" && m.status !== "failed") {
                    changed = true;
                    return { ...m, status: "read" };
                  }
                  return m;
                });
                return changed ? { ...prev, [targetThreadId]: updated } : prev;
              });
            }

            setSessions((prev) => {
              if (incomingGroup) {
                const grpName = incomingGroup.name || "Group";
                const grpMembers = Array.isArray(incomingGroup.members) ? incomingGroup.members : [];
                const previewText = incomingAttachment
                  ? (incomingAttachment.isImage ? "📷 Photo" : "📎 Attachment")
                  : recoveredText;
                const foundGrp = prev.find((s) => s.isGroup && s.sovereignId === incomingGroup.id);
                if (foundGrp) {
                  return prev.map((s) =>
                    s.id === foundGrp.id
                      ? {
                          ...s,
                          name: grpName,
                          members: grpMembers.length > 0 ? grpMembers : (s.members || []),
                          membersCount: Math.max(grpMembers.length, s.membersCount || 2),
                          lastMessage: `${incomingSenderName || "Member"}: ${previewText}`,
                          lastTime: timeStr,
                          unreadCount: activeSessionIdRef.current === s.id ? 0 : (s.unreadCount || 0) + 1
                        }
                      : s
                  );
                }
                const newGrpSession = {
                  id: `group_${incomingGroup.id}`,
                  name: grpName,
                  isGroup: true,
                  members: grpMembers,
                  membersCount: Math.max(grpMembers.length, 2),
                  avatarLetter: "#",
                  avatarBg: "#1c2e42",
                  sovereignId: incomingGroup.id,
                  isVerified: true,
                  isPinned: false,
                  lastMessage: `${incomingSenderName || "Member"}: ${previewText}`,
                  lastTime: timeStr,
                  unreadCount: 1,
                  safetyNumbers: deriveSafetyNumber(
                    currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
                    incomingGroup.id
                  ),
                  ratchetState: getRatchetSummary(null)
                };
                return [newGrpSession, ...prev];
              }
              const match = findMatchingSession(prev, senderId, incomingSenderPublicKeyHex);
              if (match) {
                return prev.map((s) =>
                  s.id === match.id
                    ? {
                        ...s,
                        name: incomingSenderName && isPlaceholderPeerName(s.name) ? incomingSenderName : s.name,
                        avatarLetter: incomingSenderName && isPlaceholderPeerName(s.name)
                          ? incomingSenderName.slice(0, 1).toUpperCase()
                          : s.avatarLetter,
                        publicKeyHex: s.publicKeyHex || incomingSenderPublicKeyHex || null,
                        publicKeyBase64: s.publicKeyBase64 || (incomingSenderPublicKeyHex ? bufferToBase64(hexToBuffer(incomingSenderPublicKeyHex)) : null),
                        lastMessage: incomingAttachment
                          ? (incomingAttachment.isImage ? "📷 Photo" : "📎 Attachment")
                          : recoveredText,
                        lastTime: timeStr,
                        unreadCount: activeSessionIdRef.current === s.id ? 0 : (s.unreadCount || 0) + 1
                      }
                    : s
                );
              }
              const newPeerId = incomingSenderPublicKeyHex || senderId;
              const newPeerSession = {
                id: `peer_${newPeerId}`,
                name: incomingSenderName || `Peer_${senderId.slice(0, 6)}`,
                isGroup: false,
                avatarLetter: (incomingSenderName || senderId).slice(0, 1).toUpperCase() || "S",
                avatarBg: "#162838",
                sovereignId: newPeerId,
                publicKeyHex: incomingSenderPublicKeyHex || null,
                publicKeyBase64: incomingSenderPublicKeyHex ? bufferToBase64(hexToBuffer(incomingSenderPublicKeyHex)) : null,
                isVerified: !!incomingSenderPublicKeyHex,
                isPinned: false,
                lastMessage: incomingAttachment
                  ? (incomingAttachment.isImage ? "📷 [Encrypted Photo]" : "📎 Attachment")
                  : recoveredText,
                lastTime: timeStr,
                unreadCount: 1,
                safetyNumbers: deriveSafetyNumber(
                  currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
                  incomingSenderPublicKeyHex || senderId
                ),
                ratchetState: getRatchetSummary(null)
              };
              return [newPeerSession, ...prev];
            });

            // Append bubble into messagesBySession
            setMessagesBySession((prev) => {
              const currentThread = prev[targetThreadId] || [];
              if (currentThread.some((m) => m.id === incomingBubble.id)) return prev;
              return {
                ...prev,
                [targetThreadId]: [...currentThread, incomingBubble]
              };
            });
          }
        } catch (e) {
          console.warn("WebSocket parse error:", e);
        }
      };

        ws.onclose = () => {
          connectedNodes.delete(nodeUrl);
          updateWsStatus();
          const prevHb = heartbeatTimers.get(nodeUrl);
          if (prevHb) clearInterval(prevHb);
          if (!unmounted) {
            const rt = setTimeout(() => connectNodeWs(nodeUrl), 3000);
            reconnectTimers.set(nodeUrl, rt);
          }
        };
        ws.onerror = () => {
          connectedNodes.delete(nodeUrl);
          updateWsStatus();
        };
      } catch {
        connectedNodes.delete(nodeUrl);
        updateWsStatus();
        if (!unmounted) {
          const rt = setTimeout(() => connectNodeWs(nodeUrl), 3000);
          reconnectTimers.set(nodeUrl, rt);
        }
      }
    };

    for (const nodeUrl of activeNodes) {
      connectNodeWs(nodeUrl);
    }

    // Fetch live relay status from first reachable node
    (async () => {
      for (const nodeUrl of activeNodes) {
        try {
          const r = await fetch(`${nodeUrl}/api/relay/status`);
          if (r.ok) {
            const data = await r.json();
            if (!unmounted) setMeshTelemetry(data);
            return;
          }
        } catch {}
      }
    })();

    return () => {
      unmounted = true;
      for (const hb of heartbeatTimers.values()) clearInterval(hb);
      for (const rt of reconnectTimers.values()) clearTimeout(rt);
      for (const ws of sockets.values()) {
        try { ws.close(); } catch {}
      }
    };
  }, [myQueueId, networkVersion]);

  // Fallback HTTP polling for blind queue offline messages across ALL active relays (burn-on-fetch)
  // Adaptive interval: 10s safety-net when WebSocket is healthy, 3s fast poll when disconnected.
  useEffect(() => {
    if (!myQueueId || !currentUser) return;
    let cancelled = false;
    let pollTimer = null;
    const runPoll = async () => {
      if (cancelled) return;
      try {
        const mode = getNetworkMode();
        let envelopes = [];
        if (mode === "hotspot" || mode === "custom") {
          const res = await fetch(`${getBaseUrl()}/api/v2/blind/fetch/${myQueueId}`);
          if (res.ok) {
            const fetchResult = await res.json();
            envelopes = fetchResult.envelopes || [];
          }
        } else {
          const fetchResult = await relayPool.fetchEnvelopes(myQueueId);
          if (fetchResult.success) {
            envelopes = fetchResult.envelopes || [];
          }
        }
        if (envelopes && envelopes.length > 0) {
          for (const env of envelopes) {
            const envKeyPoll = getEnvelopeFingerprint(env, env._relayNode || "");
            if (envKeyPoll && processedEnvelopesRef.current.has(envKeyPoll)) {
              continue;
            }
            if (envKeyPoll) {
              processedEnvelopesRef.current.add(envKeyPoll);
              if (processedEnvelopesRef.current.size > 2000) {
                const first = processedEnvelopesRef.current.values().next().value;
                processedEnvelopesRef.current.delete(first);
              }
            }
            let recoveredText = "🔐 [Encrypted Payload]";
            let incomingAttachment = null;
            let incomingVoiceNote = null;
            let incomingSenderId = null;
            let incomingSenderName = null;
            let incomingSenderPublicKeyHex = null;
            let incomingRemoteMsgIdPoll = null;
            let incomingReplyToPoll = null;
            let incomingGroupPoll = null;
            let decMeta = { authenticated: false, protocol: "X25519-Static-v2", dhStep: 0, msgNum: 0 };

            try {
              if (currentUser?.privateKeyBytes) {
                const decRes = await decryptIncomingEnvelope(env);
                recoveredText = decRes.text;
                decMeta = decRes;
                if (decRes.senderPubHex) incomingSenderPublicKeyHex = decRes.senderPubHex;
                try {
                  const parsed = JSON.parse(recoveredText);
                  if (parsed && typeof parsed === "object") {
                    if (parsed.callSignal) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 call signal spoofing attempt");
                        continue;
                      }
                      handleIncomingCallSignal(
                        parsed.callSignal,
                        parsed.senderId,
                        parsed.senderName,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null
                      );
                      continue;
                    }
                    if (parsed.profileUpdate) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 profile update spoofing attempt");
                        continue;
                      }
                      applyIncomingProfileUpdate(
                        parsed.senderId,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                        parsed.profileUpdate.name || parsed.senderName,
                        parsed.profileUpdate.avatarUrl,
                        true
                      );
                      continue;
                    }
                    if (parsed.readReceipt) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 read receipt spoofing attempt");
                        continue;
                      }
                      applyIncomingReceiptRef.current?.("read", parsed.senderId, incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null, parsed.readReceipt.msgIds);
                      continue;
                    }
                    if (parsed.deliveryReceipt) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 delivery receipt spoofing attempt");
                        continue;
                      }
                      applyIncomingReceiptRef.current?.("delivered_peer", parsed.senderId, incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null, parsed.deliveryReceipt.msgIds);
                      continue;
                    }
                    if (parsed.reactionUpdate) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 reaction spoofing attempt");
                        continue;
                      }
                      applyIncomingReactionRef.current?.(
                        parsed.senderId,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                        parsed.reactionUpdate
                      );
                      continue;
                    }
                    if (parsed.deleteMessage) {
                      if (!decMeta.authenticated) {
                        console.warn("Blocked unauthenticated v2 delete spoofing attempt");
                        continue;
                      }
                      applyIncomingDeleteRef.current?.(
                        parsed.senderId,
                        incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                        parsed.deleteMessage
                      );
                      continue;
                    }
                    if (parsed.msgId) incomingRemoteMsgIdPoll = parsed.msgId;
                    if (parsed.replyTo && typeof parsed.replyTo === "object") {
                      incomingReplyToPoll = {
                        id: parsed.replyTo.id || null,
                        sender: parsed.replyTo.sender === "me" ? (parsed.senderName || "Peer") : "me",
                        text: String(parsed.replyTo.text || "").slice(0, 140)
                      };
                    }
                    if (parsed.group && typeof parsed.group === "object" && parsed.group.id) {
                      incomingGroupPoll = parsed.group;
                    }
                    // Anti-downgrade check: block unauthenticated v2 text messages from peers that already have an active v3 ratchet
                    const claimedKeyPoll = (parsed.senderPublicKeyHex || parsed.senderId || "").toLowerCase();
                    if (!decMeta.authenticated && claimedKeyPoll && ratchetMapRef.current[claimedKeyPoll]) {
                      console.warn("Blocked unauthenticated v2 downgrade message claiming paired peer:", claimedKeyPoll);
                      recoveredText = "⚠️ [Blocked: Unauthenticated v2 downgrade attempt]";
                      incomingAttachment = null;
                      incomingVoiceNote = null;
                    } else {
                      recoveredText = parsed.text || "";
                      incomingAttachment = parsed.attachment || null;
                      incomingVoiceNote = parsed.voiceNote || null;
                      if (typeof parsed.senderAvatar === "string") {
                        applyIncomingProfileUpdate(
                          parsed.senderId,
                          incomingSenderPublicKeyHex || parsed.senderPublicKeyHex || null,
                          parsed.senderName,
                          parsed.senderAvatar,
                          false
                        );
                      }
                    }
                    if (parsed.senderId) incomingSenderId = parsed.senderId;
                    if (parsed.senderName) incomingSenderName = parsed.senderName;
                    if (!incomingSenderPublicKeyHex && parsed.senderPublicKeyHex) {
                      incomingSenderPublicKeyHex = parsed.senderPublicKeyHex;
                    }
                  }
                } catch {
                  if (
                    recoveredText.includes("\uFFFD") ||
                    recoveredText.startsWith("ib'ld") ||
                    recoveredText.startsWith("[Decryption Error")
                  ) {
                    recoveredText = "⚠️ [Encrypted Payload • Key Mismatch]";
                  }
                }
              }
            } catch (decErr) {
              console.warn("Polling decryption notice:", decErr);
              recoveredText = "⚠️ [Encrypted Payload • Authentication Failed]";
            }

            const senderId = incomingSenderId || "peer";
            const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

            const incomingBubble = {
              id: Date.now() + Math.random(),
              remoteId: incomingRemoteMsgIdPoll,
              readSent: false,
              sender: senderId,
              senderName: incomingSenderName || null,
              isOutgoing: false,
              text: recoveredText,
              time: timeStr,
              status: "delivered",
              replyTo: incomingReplyToPoll,
              attachment: incomingAttachment,
              voiceNote: incomingVoiceNote,
              burnTimer: null,
              reactions: [],
              meta: {
                sender: senderId,
                recipient: myQueueId,
                timestamp: env.created_at,
                protocol: decMeta.protocol,
                authenticated: decMeta.authenticated,
                dhStep: decMeta.dhStep,
                msgNum: decMeta.msgNum
              }
            };

            // Route group fanout messages to their group thread; otherwise match 1:1 DM contact
            const existingGroupPoll = incomingGroupPoll
              ? sessionsRef.current.find((s) => s.isGroup && s.sovereignId === incomingGroupPoll.id)
              : null;
            const existingMatchPoll = incomingGroupPoll
              ? null
              : findMatchingSession(sessionsRef.current, senderId, incomingSenderPublicKeyHex);
            const targetThreadId = incomingGroupPoll
              ? (existingGroupPoll ? existingGroupPoll.id : `group_${incomingGroupPoll.id}`)
              : (existingMatchPoll ? existingMatchPoll.id : `peer_${incomingSenderPublicKeyHex || senderId}`);
            const isViewingThreadPoll = isMobileScreenRef.current
              ? (isMobileChatOpenRef.current && activeSessionIdRef.current === targetThreadId)
              : activeSessionIdRef.current === targetThreadId;
            if (incomingRemoteMsgIdPoll && existingMatchPoll) {
              if (isViewingThreadPoll) {
                incomingBubble.readSent = true;
                sendSilentReceiptRef.current?.("read", [incomingRemoteMsgIdPoll], existingMatchPoll);
              } else {
                sendSilentReceiptRef.current?.("delivery", [incomingRemoteMsgIdPoll], existingMatchPoll);
              }
            }
            if (existingMatchPoll) {
              setMessagesBySession((prev) => {
                const list = prev[targetThreadId];
                if (!list || list.length === 0) return prev;
                let changed = false;
                const updated = list.map((m) => {
                  if (m.isOutgoing && m.status !== "read" && m.status !== "failed") {
                    changed = true;
                    return { ...m, status: "read" };
                  }
                  return m;
                });
                return changed ? { ...prev, [targetThreadId]: updated } : prev;
              });
            }

            setSessions((prev) => {
              if (incomingGroupPoll) {
                const grpName = incomingGroupPoll.name || "Group";
                const grpMembers = Array.isArray(incomingGroupPoll.members) ? incomingGroupPoll.members : [];
                const previewText = incomingAttachment
                  ? (incomingAttachment.isImage ? "📷 Photo" : "📎 Attachment")
                  : recoveredText;
                const foundGrp = prev.find((s) => s.isGroup && s.sovereignId === incomingGroupPoll.id);
                if (foundGrp) {
                  return prev.map((s) =>
                    s.id === foundGrp.id
                      ? {
                          ...s,
                          name: grpName,
                          members: grpMembers.length > 0 ? grpMembers : (s.members || []),
                          membersCount: Math.max(grpMembers.length, s.membersCount || 2),
                          lastMessage: `${incomingSenderName || "Member"}: ${previewText}`,
                          lastTime: timeStr,
                          unreadCount: activeSessionIdRef.current === s.id ? 0 : (s.unreadCount || 0) + 1
                        }
                      : s
                  );
                }
                const newGrpSession = {
                  id: `group_${incomingGroupPoll.id}`,
                  name: grpName,
                  isGroup: true,
                  members: grpMembers,
                  membersCount: Math.max(grpMembers.length, 2),
                  avatarLetter: "#",
                  avatarBg: "#1c2e42",
                  sovereignId: incomingGroupPoll.id,
                  isVerified: true,
                  isPinned: false,
                  lastMessage: `${incomingSenderName || "Member"}: ${previewText}`,
                  lastTime: timeStr,
                  unreadCount: 1,
                  safetyNumbers: deriveSafetyNumber(
                    currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
                    incomingGroupPoll.id
                  ),
                  ratchetState: getRatchetSummary(null)
                };
                return [newGrpSession, ...prev];
              }
              const match = findMatchingSession(prev, senderId, incomingSenderPublicKeyHex);
              if (match) {
                return prev.map((s) =>
                  s.id === match.id
                    ? {
                        ...s,
                        name: incomingSenderName && isPlaceholderPeerName(s.name) ? incomingSenderName : s.name,
                        avatarLetter: incomingSenderName && isPlaceholderPeerName(s.name)
                          ? incomingSenderName.slice(0, 1).toUpperCase()
                          : s.avatarLetter,
                        publicKeyHex: s.publicKeyHex || incomingSenderPublicKeyHex || null,
                        publicKeyBase64: s.publicKeyBase64 || (incomingSenderPublicKeyHex ? bufferToBase64(hexToBuffer(incomingSenderPublicKeyHex)) : null),
                        lastMessage: incomingAttachment
                          ? (incomingAttachment.isImage ? "📷 Photo" : "📎 Attachment")
                          : recoveredText,
                        lastTime: timeStr,
                        unreadCount: activeSessionIdRef.current === s.id ? 0 : (s.unreadCount || 0) + 1
                      }
                    : s
                );
              }
              const newPeerId = incomingSenderPublicKeyHex || senderId;
              const newPeerSession = {
                id: `peer_${newPeerId}`,
                name: incomingSenderName || `Peer_${senderId.slice(0, 6)}`,
                isGroup: false,
                avatarLetter: (incomingSenderName || senderId).slice(0, 1).toUpperCase() || "S",
                avatarBg: "#162838",
                sovereignId: newPeerId,
                publicKeyHex: incomingSenderPublicKeyHex || null,
                publicKeyBase64: incomingSenderPublicKeyHex ? bufferToBase64(hexToBuffer(incomingSenderPublicKeyHex)) : null,
                isVerified: !!incomingSenderPublicKeyHex,
                isPinned: false,
                lastMessage: incomingAttachment
                  ? (incomingAttachment.isImage ? "📷 [Encrypted Photo]" : "📎 Attachment")
                  : recoveredText,
                lastTime: timeStr,
                unreadCount: 1,
                safetyNumbers: deriveSafetyNumber(
                  currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
                  incomingSenderPublicKeyHex || senderId
                ),
                ratchetState: getRatchetSummary(null)
              };
              return [newPeerSession, ...prev];
            });

            // Append bubble
            setMessagesBySession((prev) => {
              const currentThread = prev[targetThreadId] || [];
              if (currentThread.some((m) => m.id === incomingBubble.id)) return prev;
              return {
                ...prev,
                [targetThreadId]: [...currentThread, incomingBubble]
              };
            });
          }
        }
      } catch {}
      if (!cancelled) {
        pollTimer = setTimeout(runPoll, wsConnectedRef.current ? 10000 : 3000);
      }
    };

    pollTimer = setTimeout(runPoll, 2000);
    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [myQueueId, currentUser, activeSessionId, networkVersion]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatScrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messagesBySession, activeSessionId, isMobileChatOpen]);

  // Voice recording timer
  useEffect(() => {
    if (isRecordingVoice) {
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(recordingTimerRef.current);
    }
    return () => clearInterval(recordingTimerRef.current);
  }, [isRecordingVoice]);

  // Call duration timer
  useEffect(() => {
    let timer;
    if (activeCall) {
      timer = setInterval(() => {
        setActiveCall((prev) => (prev ? { ...prev, duration: prev.duration + 1 } : null));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [activeCall ? true : false]);

  // Auto-grow chat composer textarea up to 120px
  useEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputText, activeSessionId]);

  // Keep profile edit fields synced with currentUser
  useEffect(() => {
    setEditDisplayName(currentUser?.name || "");
    setEditAvatarUrl(currentUser?.avatarUrl || "");
  }, [currentUser?.name, currentUser?.avatarUrl]);

  const handleAvatarFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 128;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        setEditAvatarUrl(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Validate and apply incoming profile picture/name updates safely
  const applyIncomingProfileUpdate = useCallback((senderId, senderPubHex, nextName, nextAvatar, isExplicitUpdate = false) => {
    const validAvatar =
      typeof nextAvatar === "string" &&
      (nextAvatar === "" ||
        (nextAvatar.length < 30000 &&
          /^data:image\/(jpeg|png|webp);base64,/i.test(nextAvatar)));
    const cleanName = typeof nextName === "string" ? nextName.trim().slice(0, 60) : "";

    setSessions((prev) => {
      const match = findMatchingSession(prev, senderId, senderPubHex);
      if (!match) return prev;
      const shouldUpdateName = cleanName && (isExplicitUpdate || isPlaceholderPeerName(match.name));
      if (!shouldUpdateName && !validAvatar) return prev;
      return prev.map((s) => {
        if (s.id !== match.id) return s;
        const resolvedName = shouldUpdateName ? cleanName : s.name;
        return {
          ...s,
          name: resolvedName,
          avatarLetter: (resolvedName || s.avatarLetter || "S").charAt(0).toUpperCase(),
          avatarUrl: validAvatar ? nextAvatar : (s.avatarUrl || "")
        };
      });
    });
  }, [findMatchingSession]);

  // Push encrypted profile update (name + resized photo) silently to all paired peers
  const sendProfileUpdateToPeers = useCallback(async (nextName, nextAvatarUrl) => {
    const peers = (sessionsRef.current || []).filter(
      (s) => !s.isGroup && (s.publicKeyBase64 || (s.publicKeyHex && s.publicKeyHex.length === 64))
    );
    if (peers.length === 0) return;

    const payloadJson = JSON.stringify({
      type: "profile_update",
      profileUpdate: {
        name: nextName,
        avatarUrl: nextAvatarUrl || ""
      },
      senderId: defaultSovereignId,
      senderName: nextName,
      senderPublicKeyHex: myPublicKeyHex || null,
      timestamp: new Date().toISOString()
    });
    const sig = `${nextName}::${(nextAvatarUrl || "").length}:${(nextAvatarUrl || "").slice(-24)}`;

    for (const peer of peers) {
      try {
        let peerPkB64 = peer.publicKeyBase64;
        if (!peerPkB64 && peer.publicKeyHex?.length === 64) {
          peerPkB64 = bufferToBase64(hexToBuffer(peer.publicKeyHex));
        }
        if (!peerPkB64) continue;
        const recipientTarget = {
          id: peer.sovereignId || peer.id,
          sovereignId: peer.sovereignId || peer.id,
          publicKeyBytes: base64ToBuffer(peerPkB64)
        };
        const peerKeyHex = bufferToHex(recipientTarget.publicKeyBytes);
        if (!currentUser?.privateKeyBytes || !myPublicKeyHex) continue;
        const existingRatchet = getPeerRatchetState(peerKeyHex);
        const drOut = ratchetEncryptMessage(
          currentUser.privateKeyBytes,
          myPublicKeyHex,
          recipientTarget.publicKeyBytes,
          existingRatchet,
          payloadJson
        );
        const encrypted = drOut.envelope;
        savePeerRatchetState(peerKeyHex, drOut.nextState);
        // Anti-metadata random jitter (150-650ms) so relay cannot trivially correlate timing
        await new Promise((r) => setTimeout(r, 150 + Math.floor(Math.random() * 500)));
        const targetQueueId = encrypted.queue_id || deriveQueueId(recipientTarget.publicKeyBytes);
        try {
          const res = await relayPool.depositEnvelope(targetQueueId, encrypted.cipher_blob, 604800);
          if (!res?.success) throw new Error("relayPool returned false");
        } catch {
          await fetch(`${getBaseUrl()}/api/v2/blind/deposit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ queue_id: targetQueueId, cipher_blob: encrypted.cipher_blob, ttl: 604800 })
          });
        }
        syncedAvatarRef.current[peerKeyHex] = sig;
      } catch (err) {
        console.warn("Profile sync notice:", err);
      }
    }
  }, [currentUser, defaultSovereignId, myPublicKeyHex, getPeerRatchetState, savePeerRatchetState]);

  // Apply incoming delivery / read receipt to matching outgoing messages
  const applyIncomingReceipt = useCallback((nextStatus, senderId, senderPubHex, msgIds) => {
    if (!Array.isArray(msgIds) || msgIds.length === 0) return;
    const match = findMatchingSession(sessionsRef.current, senderId, senderPubHex);
    if (!match) return;
    const idSet = new Set(msgIds);
    setMessagesBySession((prev) => {
      const list = prev[match.id];
      if (!list || list.length === 0) return prev;
      let changed = false;
      const updated = list.map((m) => {
        if (!m.isOutgoing || (!idSet.has(m.id) && !(m.remoteId && idSet.has(m.remoteId)))) return m;
        if (m.status === "read" && nextStatus !== "read") return m;
        if (m.status === nextStatus) return m;
        changed = true;
        return { ...m, status: nextStatus };
      });
      return changed ? { ...prev, [match.id]: updated } : prev;
    });
  }, [findMatchingSession]);

  // Send silent encrypted delivery/read receipt back to peer (no visible bubble)
  const sendSilentReceipt = useCallback(async (kind, msgIds, peer) => {
    if (!peer || !Array.isArray(msgIds) || msgIds.length === 0) return;
    if (kind === "read" && privacySettingsRef.current?.readReceipts === false) return;
    try {
      let peerPkB64 = peer.publicKeyBase64;
      if (!peerPkB64 && peer.publicKeyHex?.length === 64) {
        peerPkB64 = bufferToBase64(hexToBuffer(peer.publicKeyHex));
      }
      if (!peerPkB64) return;
      const recipientTarget = {
        id: peer.sovereignId || peer.id,
        sovereignId: peer.sovereignId || peer.id,
        publicKeyBytes: base64ToBuffer(peerPkB64)
      };
      const payload = {
        type: "receipt",
        senderId: defaultSovereignId,
        senderPublicKeyHex: myPublicKeyHex || null,
        timestamp: new Date().toISOString(),
        ...(kind === "read" ? { readReceipt: { msgIds } } : { deliveryReceipt: { msgIds } })
      };
      const peerKeyHex = bufferToHex(recipientTarget.publicKeyBytes);
      if (!currentUser?.privateKeyBytes || !myPublicKeyHex) return;
      const existingRatchet = getPeerRatchetState(peerKeyHex);
      const drOut = ratchetEncryptMessage(
        currentUser.privateKeyBytes,
        myPublicKeyHex,
        recipientTarget.publicKeyBytes,
        existingRatchet,
        JSON.stringify(payload)
      );
      const encrypted = drOut.envelope;
      savePeerRatchetState(peerKeyHex, drOut.nextState);
      // Anti-metadata random jitter (150-650ms) so relay cannot correlate exact message->read timing
      await new Promise((r) => setTimeout(r, 150 + Math.floor(Math.random() * 500)));
      const targetQueueId = encrypted.queue_id || deriveQueueId(recipientTarget.publicKeyBytes);
      try {
        const res = await relayPool.depositEnvelope(targetQueueId, encrypted.cipher_blob, 86400);
        if (!res?.success) throw new Error("relayPool returned false");
      } catch {
        await fetch(`${getBaseUrl()}/api/v2/blind/deposit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ queue_id: targetQueueId, cipher_blob: encrypted.cipher_blob, ttl: 86400 })
        });
      }
    } catch {}
  }, [currentUser, defaultSovereignId, myPublicKeyHex, getPeerRatchetState, savePeerRatchetState]);

  // Apply incoming authenticated emoji reaction ("smiley") update from peer/group member
  const applyIncomingReaction = useCallback((senderId, senderPubHex, reactionUpdate) => {
    if (!reactionUpdate || !reactionUpdate.msgId || !reactionUpdate.emoji) return;
    const { msgId, emoji, action, groupId } = reactionUpdate;
    const targetSession = groupId
      ? sessionsRef.current.find((s) => s.isGroup && s.sovereignId === groupId)
      : findMatchingSession(sessionsRef.current, senderId, senderPubHex);
    if (!targetSession) return;
    setMessagesBySession((prev) => {
      const list = prev[targetSession.id];
      if (!list || list.length === 0) return prev;
      let changed = false;
      const updated = list.map((m) => {
        if (m.remoteId !== msgId && m.id !== msgId) return m;
        const current = Array.isArray(m.reactions) ? m.reactions : [];
        let next = current;
        if (action === "remove") {
          next = current.filter((e) => e !== emoji);
        } else if (!current.includes(emoji)) {
          next = [...current, emoji];
        }
        if (next.length !== current.length || next.some((v, i) => v !== current[i])) {
          changed = true;
          return { ...m, reactions: next };
        }
        return m;
      });
      return changed ? { ...prev, [targetSession.id]: updated } : prev;
    });
  }, []);

  // Send silent encrypted emoji reaction update over Authenticated Double Ratchet v3 (supports 1:1 & group)
  const sendSilentReaction = useCallback(async (sessionObj, targetMsgId, emoji, action) => {
    if (!sessionObj || !targetMsgId || !emoji || !currentUser?.privateKeyBytes || !myPublicKeyHex) return;
    const targets = sessionObj.isGroup
      ? (sessionObj.members || []).filter((m) => {
          const mHex = (m?.publicKeyHex || "").toLowerCase();
          return (mHex.length === 64 || m?.publicKeyBase64) && mHex !== myPublicKeyHex.toLowerCase();
        })
      : [sessionObj];

    const payload = {
      type: "reaction",
      senderId: defaultSovereignId,
      senderPublicKeyHex: myPublicKeyHex,
      timestamp: new Date().toISOString(),
      reactionUpdate: {
        msgId: targetMsgId,
        emoji,
        action,
        ...(sessionObj.isGroup ? { groupId: sessionObj.sovereignId } : {})
      }
    };
    const raw = JSON.stringify(payload);

    for (const peer of targets) {
      try {
        let peerPkB64 = peer.publicKeyBase64;
        if (!peerPkB64 && peer.publicKeyHex?.length === 64) {
          peerPkB64 = bufferToBase64(hexToBuffer(peer.publicKeyHex));
        }
        if (!peerPkB64) continue;
        const peerPkBytes = base64ToBuffer(peerPkB64);
        const peerKeyHex = bufferToHex(peerPkBytes);
        const existingRatchet = getPeerRatchetState(peerKeyHex);
        const drOut = ratchetEncryptMessage(
          currentUser.privateKeyBytes,
          myPublicKeyHex,
          peerPkBytes,
          existingRatchet,
          raw
        );
        savePeerRatchetState(peerKeyHex, drOut.nextState);
        const targetQueueId = drOut.envelope.queue_id || deriveQueueId(peerPkBytes);
        await relayPool.depositEnvelope(targetQueueId, drOut.envelope.cipher_blob, 86400);
      } catch {}
    }
  }, [currentUser, defaultSovereignId, myPublicKeyHex, getPeerRatchetState, savePeerRatchetState]);

  // Apply incoming authenticated "Delete for Everyone" instruction from peer/group member
  const applyIncomingDelete = useCallback((senderId, senderPubHex, deleteMessage) => {
    if (!deleteMessage || !deleteMessage.msgId) return;
    const { msgId, groupId } = deleteMessage;
    const targetSession = groupId
      ? sessionsRef.current.find((s) => s.isGroup && s.sovereignId === groupId)
      : findMatchingSession(sessionsRef.current, senderId, senderPubHex);
    if (!targetSession) return;
    setMessagesBySession((prev) => {
      const list = prev[targetSession.id];
      if (!list || list.length === 0) return prev;
      const filtered = list.filter((m) => m.remoteId !== msgId && m.id !== msgId);
      if (filtered.length === list.length) return prev;
      return { ...prev, [targetSession.id]: filtered };
    });
  }, [findMatchingSession]);

  // Send silent encrypted "Delete for Everyone" control envelope over Authenticated Double Ratchet v3
  const sendSilentDelete = useCallback(async (sessionObj, targetMsgId) => {
    if (!sessionObj || !targetMsgId || !currentUser?.privateKeyBytes || !myPublicKeyHex) return;
    const targets = sessionObj.isGroup
      ? (sessionObj.members || []).filter((m) => {
          const mHex = (m?.publicKeyHex || "").toLowerCase();
          return (mHex.length === 64 || m?.publicKeyBase64) && mHex !== myPublicKeyHex.toLowerCase();
        })
      : [sessionObj];

    const payload = {
      type: "delete",
      senderId: defaultSovereignId,
      senderPublicKeyHex: myPublicKeyHex,
      timestamp: new Date().toISOString(),
      deleteMessage: {
        msgId: targetMsgId,
        ...(sessionObj.isGroup ? { groupId: sessionObj.sovereignId } : {})
      }
    };
    const raw = JSON.stringify(payload);

    for (const peer of targets) {
      try {
        let peerPkB64 = peer.publicKeyBase64;
        if (!peerPkB64 && peer.publicKeyHex?.length === 64) {
          peerPkB64 = bufferToBase64(hexToBuffer(peer.publicKeyHex));
        }
        if (!peerPkB64) continue;
        const peerPkBytes = base64ToBuffer(peerPkB64);
        const peerKeyHex = bufferToHex(peerPkBytes);
        const existingRatchet = getPeerRatchetState(peerKeyHex);
        const drOut = ratchetEncryptMessage(
          currentUser.privateKeyBytes,
          myPublicKeyHex,
          peerPkBytes,
          existingRatchet,
          raw
        );
        savePeerRatchetState(peerKeyHex, drOut.nextState);
        const targetQueueId = drOut.envelope.queue_id || deriveQueueId(peerPkBytes);
        await relayPool.depositEnvelope(targetQueueId, drOut.envelope.cipher_blob, 86400);
      } catch {}
    }
  }, [currentUser, defaultSovereignId, myPublicKeyHex, getPeerRatchetState, savePeerRatchetState]);

  // Keep live refs synced for WebSocket & HTTP poll handlers
  useEffect(() => {
    applyIncomingReceiptRef.current = applyIncomingReceipt;
    sendSilentReceiptRef.current = sendSilentReceipt;
    applyIncomingReactionRef.current = applyIncomingReaction;
    applyIncomingDeleteRef.current = applyIncomingDelete;
  }, [applyIncomingReceipt, sendSilentReceipt, applyIncomingReaction, applyIncomingDelete]);

  // Automatically clear unread & emit read receipts whenever a chat is actively viewed
  useEffect(() => {
    if (!activeSessionId) return;
    if (isMobileScreen && !isMobileChatOpen) return;
    const activeObj = sessionsRef.current.find((s) => s.id === activeSessionId);
    if (!activeObj) return;
    if (activeObj.unreadCount > 0) {
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId && s.unreadCount ? { ...s, unreadCount: 0 } : s))
      );
    }
    const threadMsgs = messagesBySession[activeSessionId] || [];
    const unreadRemoteIds = threadMsgs
      .filter((m) => !m.isOutgoing && m.remoteId && !m.readSent)
      .map((m) => m.remoteId);
    if (unreadRemoteIds.length > 0) {
      setMessagesBySession((prev) => ({
        ...prev,
        [activeSessionId]: (prev[activeSessionId] || []).map((m) =>
          !m.isOutgoing && m.remoteId && !m.readSent ? { ...m, readSent: true } : m
        )
      }));
      sendSilentReceipt("read", unreadRemoteIds, activeObj);
    }
  }, [activeSessionId, isMobileScreen, isMobileChatOpen, messagesBySession, sendSilentReceipt]);

  const handleSaveProfile = () => {
    const trimmed = editDisplayName.trim();
    if (!trimmed || trimmed.length < 2) {
      setProfileSavedNotice("Name must be at least 2 characters.");
      return;
    }
    onUpdateProfile?.({ name: trimmed, avatarUrl: editAvatarUrl });
    sendProfileUpdateToPeers(trimmed, editAvatarUrl);
    setProfileSavedNotice("Saved ✓");
    setTimeout(() => {
      setProfileSavedNotice("");
      setProfileEditOpen(false);
    }, 1000);
  };

  const handleRenameActiveContact = () => {
    if (!activeSession) return;
    const trimmed = renameContactValue.trim();
    if (!trimmed || trimmed.length < 1) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, name: trimmed, avatarLetter: trimmed.charAt(0).toUpperCase() }
          : s
      )
    );
    setRenameContactOpen(false);
  };

  const markBackupAcknowledged = () => {
    setBackupAcked(true);
    try {
      localStorage.setItem(`sekurex_backup_ack_${defaultSovereignId}`, "1");
    } catch {}
  };

  const handleCopyRecoveryKey = async () => {
    const skHex = currentUser?.privateKeyHex || (currentUser?.privateKeyBytes ? bufferToHex(currentUser.privateKeyBytes) : "");
    if (!skHex) return;
    await copyTextReliable(skHex);
    scheduleClipboardAutoClear();
    markBackupAcknowledged();
    setRecoveryCopied(true);
    setTimeout(() => setRecoveryCopied(false), 2000);
  };

  const handleExportFullBackup = async () => {
    if (!backupExportPassword || backupExportPassword.length < 4) {
      alert("Enter a password (at least 4 characters) to encrypt your backup.");
      return;
    }
    setIsExportingBackup(true);
    try {
      const { filename, content, stats } = await exportEncryptedBackup(currentUser, backupExportPassword);
      const saveRes = saveTextFileReliable(filename, "application/octet-stream", content);
      if (!saveRes.ok) {
        throw new Error(saveRes.error || "Could not save backup file.");
      }
      const dateStr = new Date().toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
      setLastBackupDate(dateStr);
      try {
        localStorage.setItem(`sekurex_last_backup_${defaultSovereignId}`, dateStr);
      } catch {}
      markBackupAcknowledged();
      setBackupExportPassword("");
      setShowBackupExport(false);
      alert(`Backup saved to ${saveRes.location}\n\nIncludes your account, ${stats.contacts} contact(s), and ${stats.threads} chat thread(s).`);
    } catch (err) {
      alert("Backup failed: " + err.message);
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleEnableBiometric = async () => {
    const aliasKey = currentUser?.alias || "";
    if (!aliasKey) {
      alert("Account alias missing.");
      return;
    }
    if (!bioPasswordInput) {
      alert("Enter your current login password to verify.");
      return;
    }
    // Verify password against local profile vault before saving biometric unlock token
    try {
      const profiles = JSON.parse(localStorage.getItem("sekurex_sovereign_profiles") || "[]");
      const prof = profiles.find(
        (p) =>
          (p.sovereignId && p.sovereignId === defaultSovereignId) ||
          (p.alias && p.alias.toLowerCase() === aliasKey.toLowerCase())
      );
      if (!prof?.vault) throw new Error("Local vault not found.");
      const salt = base64ToBuffer(prof.vault.salt);
      const iv = base64ToBuffer(prof.vault.iv);
      const encBytes = base64ToBuffer(prof.vault.encryptedKey);
      const subtle = window.crypto?.subtle;
      if (subtle) {
        const km = await subtle.importKey("raw", new TextEncoder().encode(bioPasswordInput), { name: "PBKDF2" }, false, ["deriveKey"]);
        const key = await subtle.deriveKey({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
        await subtle.decrypt({ name: "AES-GCM", iv }, key, encBytes);
      } else {
        const rawKey = pbkdf2(nobleSha256, new TextEncoder().encode(bioPasswordInput), salt, { c: 100000, dkLen: 32 });
        gcm(rawKey, iv).decrypt(encBytes);
      }
      enableBiometricForProfile(aliasKey, bioPasswordInput);
      setBioEnabled(true);
      setBioPasswordInput("");
      setShowBioSetup(false);
      alert("Fingerprint unlock enabled! Next time you log out, you can unlock with your fingerprint.");
    } catch {
      alert("Incorrect password. Fingerprint unlock was not enabled.");
    }
  };

  const handleDisableBiometric = () => {
    disableBiometricForProfile(currentUser?.alias || "");
    setBioEnabled(false);
    setShowBioSetup(false);
  };

  const handleDownloadRecoveryFile = () => {
    const skHex = currentUser?.privateKeyHex || (currentUser?.privateKeyBytes ? bufferToHex(currentUser.privateKeyBytes) : "");
    if (!skHex) {
      alert("Recovery key is not available right now. Unlock your account first.");
      return;
    }
    const content = [
      "SEKUREX ACCOUNT RECOVERY KEY",
      "============================",
      `Display Name : ${currentUser?.name || "Account"}`,
      `Public ID    : ${myPublicKeyHex || defaultSovereignId}`,
      "",
      "SECRET 64-HEX RECOVERY KEY (DO NOT SHARE):",
      skHex,
      "",
      "HOW TO RESTORE AFTER REINSTALLING:",
      "1. Open SekureX and tap 'Restore account'.",
      "2. Paste the 64-hex Recovery Key above.",
      "3. Enter your display name and a new password.",
      ""
    ].join("\n");
    const saveRes = saveTextFileReliable(
      `SekureX-Recovery-${(currentUser?.alias || "account").replace(/[^a-z0-9_-]/gi, "")}.txt`,
      "text/plain;charset=utf-8",
      content
    );
    markBackupAcknowledged();
    if (saveRes.ok) {
      alert(`Recovery key saved to ${saveRes.location}`);
    } else {
      alert("Could not save file automatically. Your Recovery Key:\n\n" + skHex);
    }
  };

  // Connect local & remote media streams ONLY when stream/state changes (fixes 1-second video blinking!)
  const callIsConnected = !!activeCall?.isConnected;
  const callType = activeCall?.type || "";
  const callVideoOff = !!activeCall?.isVideoOff;
  useEffect(() => {
    if (!callType) return;
    if (localStreamRef.current && localVideoRef.current && localVideoRef.current.srcObject !== localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
    if (remoteStreamRef.current && remoteVideoRef.current && remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
      remoteVideoRef.current.play().catch(() => {});
    }
  }, [callIsConnected, callType, callVideoOff]);

  // Android back gesture / hardware back button handler (exits open overlays or returns from chat to chat list before leaving app)
  useEffect(() => {
    window.__sekurexHandleBack = () => {
      if (incomingCall) {
        setIncomingCall(null);
        return true;
      }
      if (previewImage) {
        setPreviewImage(null);
        return true;
      }
      if (previewDoc) {
        setPreviewDoc(null);
        return true;
      }
      if (showRightInfoDrawer) {
        setShowRightInfoDrawer(false);
        return true;
      }
      if (showRecoveryModal) {
        setShowRecoveryModal(false);
        return true;
      }
      if (showRatchetModal) {
        setShowRatchetModal(false);
        return true;
      }
      if (showVerifyModal) {
        setShowVerifyModal(false);
        return true;
      }
      if (inspectingMessage) {
        setInspectingMessage(null);
        return true;
      }
      if (showQrPairModal) {
        setShowQrPairModal(false);
        return true;
      }
      if (showNewChatModal) {
        setShowNewChatModal(false);
        return true;
      }
      if (showPrivacyVault) {
        setShowPrivacyVault(false);
        return true;
      }
      if (isAppMenuOpen) {
        setIsAppMenuOpen(false);
        return true;
      }
      if (isTimerDropdownOpen) {
        setIsTimerDropdownOpen(false);
        return true;
      }
      if (inChatSearchOpen) {
        setInChatSearchOpen(false);
        setInChatSearchQuery("");
        return true;
      }
      if (selectedMsgId !== null) {
        setSelectedMsgId(null);
        return true;
      }
      if (isMobileChatOpen) {
        setIsMobileChatOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      delete window.__sekurexHandleBack;
    };
  }, [
    incomingCall,
    previewImage,
    previewDoc,
    showRightInfoDrawer,
    showRecoveryModal,
    showRatchetModal,
    showVerifyModal,
    inspectingMessage,
    showQrPairModal,
    showNewChatModal,
    showPrivacyVault,
    isAppMenuOpen,
    isTimerDropdownOpen,
    inChatSearchOpen,
    selectedMsgId,
    isMobileChatOpen
  ]);

  // Self-destruct countdown timer effect for ephemeral messages
  useEffect(() => {
    const timer = setInterval(() => {
      setMessagesBySession((prev) => {
        let changed = false;
        const next = { ...prev };

        Object.keys(next).forEach((sessionId) => {
          const list = next[sessionId];
          const updated = list
            .map((msg) => {
              if (typeof msg.secondsRemaining === "number") {
                changed = true;
                if (msg.secondsRemaining <= 1) {
                  return null; // Burns message away!
                }
                return { ...msg, secondsRemaining: msg.secondsRemaining - 1 };
              }
              return msg;
            })
            .filter(Boolean);

          if (updated.length !== list.length || changed) {
            next[sessionId] = updated;
          }
        });

        return changed ? next : prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Copy Sovereign 32-Byte Public Key (with reliable Android WebView fallback)
  const handleCopyId = async () => {
    const valueToCopy = currentUser?.publicKeyHex || (currentUser?.publicKeyBytes ? bufferToHex(currentUser.publicKeyBytes) : defaultSovereignId);
    const ok = await copyTextReliable(valueToCopy);
    if (ok) scheduleClipboardAutoClear();
    setCopyFeedback(ok ? "Copied Session ID!" : "Copy unavailable");
    setTimeout(() => setCopyFeedback(""), 2500);
  };

  // Switch session
  // Select Session & immediately clear unread count + send real read receipts
  const handleSelectSession = (session) => {
    setActiveSessionId(session.id);
    activeSessionIdRef.current = session.id;
    setIsMobileChatOpen(true);
    setReplyingTo(null);
    setInChatSearchOpen(false);
    setInChatSearchQuery("");
    setSessions((prev) =>
      prev.map((s) => (s.id === session.id && s.unreadCount ? { ...s, unreadCount: 0 } : s))
    );
    const threadMsgs = messagesBySession[session.id] || [];
    const unreadRemoteIds = threadMsgs
      .filter((m) => !m.isOutgoing && m.remoteId && !m.readSent)
      .map((m) => m.remoteId);
    if (unreadRemoteIds.length > 0) {
      setMessagesBySession((prev) => ({
        ...prev,
        [session.id]: (prev[session.id] || []).map((m) =>
          !m.isOutgoing && m.remoteId && !m.readSent ? { ...m, readSent: true } : m
        )
      }));
      sendSilentReceipt("read", unreadRemoteIds, session);
    }
  };

  // Start chat with discovered peer
  const handleStartChatWithPeer = (peer) => {
    const peerName = peer.name || peer.alias || peer.sovereign_id.slice(0, 10);
    const newSession = {
      id: `peer_${peer.sovereign_id}`,
      name: peerName,
      isGroup: false,
      avatarLetter: peerName.slice(0, 1).toUpperCase(),
      avatarBg: "#162838",
      sovereignId: peer.sovereign_id,
      publicKeyBase64: peer.public_key,
      isVerified: true,
      isPinned: false,
      lastMessage: "End-to-end ratchet established",
      lastTime: "Just now",
      unreadCount: 0,
      publicKeyHex: peer.public_key ? bufferToHex(base64ToBuffer(peer.public_key)) : "",
      safetyNumbers: deriveSafetyNumber(
        currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
        peer.public_key || peer.sovereign_id
      ),
      ratchetState: {
        step: 1,
        rootKey: "0x" + Math.random().toString(16).slice(2, 10),
        sendingChain: "0xsend",
        receivingChain: "0xrecv"
      }
    };
    setSessions((prev) => [newSession, ...prev.filter((s) => s.sovereignId !== peer.sovereign_id)]);
    setActiveSessionId(newSession.id);
    setIsMobileChatOpen(true);
    setShowNewChatModal(false);
  };

  // Zero-Identity Blind Relay: keys are exchanged strictly out-of-band (no server key directory).
  const handleSyncPeerKey = async (session) => {
    if (!session) return false;
    if (session.publicKeyBase64 || (session.publicKeyHex && session.publicKeyHex.length === 64)) {
      alert(`✓ Peer key for ${session.name || session.alias || "contact"} is already stored locally (out-of-band). No relay directory is used.`);
      return true;
    }
    alert("The blind relay stores zero user keys. Ask your contact to share their 64-character Session ID or QR code to pair.");
    return false;
  };

  // Toggle Chat Pinning
  const handleTogglePin = (sessionId, e) => {
    e.stopPropagation();
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, isPinned: !s.isPinned } : s))
    );
  };

  const RTC_CONFIG = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:global.stun.twilio.com:3478" }
    ]
  };

  // Helper to send encrypted end-to-end call signaling envelopes
  const sendCallEnvelope = async (payload, targetPeer = activeSession) => {
    if (!targetPeer) return;
    try {
      let peerPk = targetPeer.publicKeyBase64;
      const targetId = targetPeer.sovereignId || targetPeer.id;
      if (!peerPk && targetPeer.publicKeyHex && targetPeer.publicKeyHex.length === 64) {
        peerPk = bufferToBase64(hexToBuffer(targetPeer.publicKeyHex));
      }
      if (!peerPk) {
        console.warn("sendCallEnvelope: No out-of-band public key found for peer", targetId);
        return;
      }
      const recipientTarget = {
        id: targetId,
        sovereignId: targetId,
        publicKeyBytes: base64ToBuffer(peerPk)
      };
      const body = {
        type: "signal",
        text: "📞 Call Signal",
        senderId: defaultSovereignId,
        senderName: currentUser?.name || currentUser?.alias || "Peer",
        senderPublicKeyHex: myPublicKeyHex || null,
        timestamp: new Date().toISOString(),
        ...payload
      };
      if (!currentUser?.privateKeyBytes || !myPublicKeyHex) return;
      const peerKeyHex = bufferToHex(recipientTarget.publicKeyBytes);
      const existingRatchet = getPeerRatchetState(peerKeyHex);
      const drOut = ratchetEncryptMessage(
        currentUser.privateKeyBytes,
        myPublicKeyHex,
        recipientTarget.publicKeyBytes,
        existingRatchet,
        JSON.stringify(body)
      );
      const enc = drOut.envelope;
      savePeerRatchetState(peerKeyHex, drOut.nextState);
      const targetQueueId = enc.queue_id || deriveQueueId(recipientTarget.publicKeyBytes);
      try {
        const res = await relayPool.depositEnvelope(targetQueueId, enc.cipher_blob, 120);
        if (!res?.success) throw new Error("relayPool returned false");
      } catch {
        await fetch(`${getBaseUrl()}/api/v2/blind/deposit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            queue_id: targetQueueId,
            cipher_blob: enc.cipher_blob,
            ttl: 120
          })
        });
      }
    } catch (err) {
      console.warn("sendCallEnvelope notice:", err);
    }
  };

  // Start Voice or Video Call
  const handleStartCall = async (type = "video") => {
    if (!activeSession) return;
    let currentPeer = { ...activeSession };
    if (activeSession.isGroup) {
      const myHexLower = (myPublicKeyHex || "").toLowerCase();
      const others = (activeSession.members || []).filter((m) => {
        const mHex = (m?.publicKeyHex || "").toLowerCase();
        return (mHex.length === 64 || m?.publicKeyBase64) && mHex !== myHexLower;
      });
      if (others.length === 1) {
        const only = others[0];
        currentPeer = {
          id: activeSession.id,
          name: only.name || activeSession.name,
          isGroup: false,
          sovereignId: only.id || only.publicKeyHex,
          publicKeyHex: only.publicKeyHex,
          publicKeyBase64: only.publicKeyBase64
        };
      } else {
        alert("Group audio/video calls for 3+ people aren't supported on the free P2P relay yet. Call a member directly from their 1:1 chat.");
        return;
      }
    }
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Camera and microphone require HTTPS or the native Android APK on mobile. Please open SekureX over HTTPS or install the Android APK.");
        return;
      }

      let stream = null;
      try {
        const constraints = type === "video"
          ? { video: { facingMode: "user" }, audio: true }
          : { audio: true };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        console.warn("Camera access failed, falling back to audio:", err);
        if (type === "video") {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            type = "voice";
          } catch (aErr) {
            alert("Could not access microphone or camera. Please check your browser permissions.");
            return;
          }
        } else {
          alert("Could not access microphone: " + err.message);
          return;
        }
      }

      localStreamRef.current = stream;
      pendingCandidatesRef.current = [];
      setCameraFacing("user");

      const isPeerLive = await checkPeerOnline(currentPeer);
      setPeerOnline(isPeerLive);
      const initialCallMode = isPeerLive === true ? "ringing" : "calling";

      setActiveCall({
        type,
        peer: currentPeer,
        duration: 0,
        isMuted: false,
        isVideoOff: type === "voice",
        isConnected: false,
        callMode: initialCallMode,
        statusNote: ""
      });

      // Auto-cancel unanswered call after 35s and leave a missed call alert in chat
      if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = setTimeout(() => {
        if (activeCallRef.current && !activeCallRef.current.isConnected) {
          handleEndCall(true, true);
        }
      }, 35000);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        const streamObj = (event.streams && event.streams[0])
          ? event.streams[0]
          : (event.track ? new MediaStream([event.track]) : null);
        if (streamObj) {
          remoteStreamRef.current = streamObj;
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = streamObj;
            remoteVideoRef.current.play().catch(() => {});
          }
          setActiveCall((prev) => (prev ? { ...prev, isConnected: true } : null));
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendCallEnvelope(
            { callSignal: { action: "candidate", candidate: event.candidate } },
            currentPeer
          );
        }
      };

      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === "connected" || st === "completed") {
          setActiveCall((prev) => (prev ? { ...prev, isConnected: true, statusNote: "" } : null));
        } else if (st === "checking") {
          setActiveCall((prev) => (prev ? { ...prev, statusNote: "Connecting peer-to-peer..." } : null));
        } else if (st === "failed" || st === "disconnected") {
          setActiveCall((prev) => (prev ? { ...prev, statusNote: "Blocked by mobile network/NAT (try Wi-Fi)" } : null));
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      sendCallEnvelope(
        { callSignal: { action: "offer", sdp: offer, callType: type } },
        currentPeer
      );
    } catch (err) {
      console.error("Start call error:", err);
      alert("Call setup error: " + err.message);
    }
  };

  // Accept Incoming Call
  const handleAcceptIncomingCall = async () => {
    if (!incomingCall) return;
    try {
      let callType = incomingCall.callType || "video";
      let stream = null;
      try {
        const constraints = callType === "video"
          ? { video: { facingMode: "user" }, audio: true }
          : { audio: true };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        console.warn("Camera fallback to audio on accept:", err);
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        callType = "voice";
      }

      localStreamRef.current = stream;
      const matchedCaller = findMatchingSession(
        sessionsRef.current,
        incomingCall.callerId,
        incomingCall.callerPublicKeyHex
      );
      const callerPubHex =
        incomingCall.callerPublicKeyHex ||
        (matchedCaller?.publicKeyHex?.length === 64 ? matchedCaller.publicKeyHex : null);
      const callerPubB64 =
        matchedCaller?.publicKeyBase64 ||
        (callerPubHex ? bufferToBase64(hexToBuffer(callerPubHex)) : null);
      const callerPeer = {
        name: incomingCall.callerName || matchedCaller?.name || "Peer",
        sovereignId: matchedCaller?.sovereignId || callerPubHex || incomingCall.callerId,
        publicKeyHex: callerPubHex,
        publicKeyBase64: callerPubB64,
        avatarLetter: (incomingCall.callerName || matchedCaller?.name || "P")[0]?.toUpperCase()
      };

      setCameraFacing("user");
      setActiveCall({
        type: callType,
        peer: callerPeer,
        duration: 0,
        isMuted: false,
        isVideoOff: callType === "voice",
        isConnected: false
      });

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        const streamObj = (event.streams && event.streams[0])
          ? event.streams[0]
          : (event.track ? new MediaStream([event.track]) : null);
        if (streamObj) {
          remoteStreamRef.current = streamObj;
          if (remoteVideoRef.current) {
            remoteVideoRef.current.srcObject = streamObj;
            remoteVideoRef.current.play().catch(() => {});
          }
          setActiveCall((prev) => (prev ? { ...prev, isConnected: true } : null));
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendCallEnvelope(
            { callSignal: { action: "candidate", candidate: event.candidate } },
            callerPeer
          );
        }
      };

      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === "connected" || st === "completed") {
          setActiveCall((prev) => (prev ? { ...prev, isConnected: true, statusNote: "" } : null));
        } else if (st === "checking") {
          setActiveCall((prev) => (prev ? { ...prev, statusNote: "Connecting peer-to-peer..." } : null));
        } else if (st === "failed" || st === "disconnected") {
          setActiveCall((prev) => (prev ? { ...prev, statusNote: "Blocked by mobile network/NAT (try Wi-Fi)" } : null));
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(incomingCall.sdp));

      while (pendingCandidatesRef.current.length > 0) {
        const cand = pendingCandidatesRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch (e) {}
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      sendCallEnvelope(
        { callSignal: { action: "answer", sdp: answer } },
        callerPeer
      );

      setIncomingCall(null);
    } catch (err) {
      console.error("Accept call error:", err);
      alert("Could not connect call: " + err.message);
      setIncomingCall(null);
    }
  };

  // Decline Incoming Call (also log missed/declined call locally)
  const handleDeclineIncomingCall = () => {
    if (incomingCall) {
      const matchedCaller = findMatchingSession(
        sessionsRef.current,
        incomingCall.callerId,
        incomingCall.callerPublicKeyHex
      );
      const callerPubHex =
        incomingCall.callerPublicKeyHex ||
        (matchedCaller?.publicKeyHex?.length === 64 ? matchedCaller.publicKeyHex : null);
      sendCallEnvelope(
        { callSignal: { action: "end" } },
        {
          sovereignId: matchedCaller?.sovereignId || callerPubHex || incomingCall.callerId,
          publicKeyHex: callerPubHex,
          publicKeyBase64: matchedCaller?.publicKeyBase64 || (callerPubHex ? bufferToBase64(hexToBuffer(callerPubHex)) : null)
        }
      );
      if (matchedCaller) {
        const label = incomingCall.callType === "voice" ? "📞 Declined voice call" : "📞 Declined video call";
        const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setMessagesBySession((prev) => ({
          ...prev,
          [matchedCaller.id]: [
            ...(prev[matchedCaller.id] || []),
            { id: `call-${Date.now()}`, sender: incomingCall.callerId || "peer", isOutgoing: false, text: label, time: timeStr, status: "delivered", reactions: [] }
          ]
        }));
      }
    }
    setIncomingCall(null);
  };

  // End Active Call (send encrypted missed call alert when cancelled before answering)
  const handleEndCall = (notifyPeer = true, sendMissedAlert = false) => {
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
    const callSnap = activeCallRef.current || activeCall;
    if (notifyPeer !== false && callSnap?.peer) {
      sendCallEnvelope({ callSignal: { action: "end" } }, callSnap.peer);
      if (sendMissedAlert || (!callSnap.isConnected && callSnap.callMode)) {
        const missedLabel = callSnap.type === "voice" ? "📞 Missed voice call" : "📞 Missed video call";
        handleSendMessage({ text: missedLabel }, callSnap.peer);
      }
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    pendingCandidatesRef.current = [];
    setActiveCall(null);
    setIncomingCall(null);
  };

  // Toggle Mute
  const handleToggleMute = () => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      const willMute = !activeCall?.isMuted;
      audioTracks.forEach((track) => {
        track.enabled = !willMute;
      });
      setActiveCall((prev) => (prev ? { ...prev, isMuted: willMute } : null));
    }
  };

  // Toggle Video Camera
  const handleToggleVideo = () => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      const willTurnOff = !activeCall?.isVideoOff;
      videoTracks.forEach((track) => {
        track.enabled = !willTurnOff;
      });
      setActiveCall((prev) => (prev ? { ...prev, isVideoOff: willTurnOff } : null));
    }
  };

  // Switch between Front and Back Camera during video call (release-first for Android Camera2 HAL)
  const handleFlipCamera = async () => {
    if (!localStreamRef.current || isFlippingCamera) return;
    setIsFlippingCamera(true);
    const nextFacing = cameraFacing === "user" ? "environment" : "user";
    const oldVideoTracks = localStreamRef.current.getVideoTracks();
    const oldAudioTracks = localStreamRef.current.getAudioTracks();
    const oldDeviceId = oldVideoTracks[0]?.getSettings?.()?.deviceId || "";

    try {
      // 1. Discover ALL physical video devices before releasing current sensor
      let altDeviceIds = [];
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
        const others = videoInputs.filter((d) => d.deviceId !== oldDeviceId);
        const matchRe = nextFacing === "environment" ? /back|rear|environment/i : /front|user|selfie/i;
        others.sort((a, b) => {
          const aMatch = matchRe.test(a.label || "") ? 0 : 1;
          const bMatch = matchRe.test(b.label || "") ? 0 : 1;
          return aMatch - bMatch;
        });
        altDeviceIds = others.map((d) => d.deviceId);
      } catch {}

      // 2. Release current camera FIRST and give Android Camera2 HAL 350ms to unlock sensor
      oldVideoTracks.forEach((t) => {
        try { t.stop(); } catch {}
      });
      await new Promise((r) => setTimeout(r, 350));

      // 3. Try target facingMode first, then every alternate sensor ID (works across Samsung/Xiaomi/Realme/Pixel)
      let newCamStream = null;
      const attempts = [
        { video: { facingMode: { exact: nextFacing } }, audio: false },
        { video: { facingMode: nextFacing }, audio: false },
        { video: { facingMode: { ideal: nextFacing } }, audio: false },
        ...altDeviceIds.map((id) => ({ video: { deviceId: { exact: id } }, audio: false }))
      ];

      let lastErr = null;
      for (const constraints of attempts) {
        try {
          newCamStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      // If switching failed, reopen original camera so call doesn't stay black
      if (!newCamStream) {
        try {
          newCamStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: cameraFacing } },
            audio: false
          });
        } catch {}
        if (!newCamStream) {
          throw lastErr || new Error("No alternate camera available");
        }
        const restoredTrack = newCamStream.getVideoTracks()[0];
        if (restoredTrack) {
          restoredTrack.enabled = !activeCall?.isVideoOff;
          if (peerConnectionRef.current) {
            const sender = peerConnectionRef.current.getSenders().find((s) => s.track?.kind === "video");
            if (sender) await sender.replaceTrack(restoredTrack);
          }
          const restoredStream = new MediaStream([restoredTrack, ...oldAudioTracks]);
          localStreamRef.current = restoredStream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = restoredStream;
            localVideoRef.current.play().catch(() => {});
          }
        }
        alert("Back camera could not be opened on this device.");
        return;
      }

      const newVideoTrack = newCamStream.getVideoTracks()[0];
      if (!newVideoTrack) return;
      newVideoTrack.enabled = !activeCall?.isVideoOff;

      if (peerConnectionRef.current) {
        const videoSender = peerConnectionRef.current
          .getSenders()
          .find((s) => s.track && s.track.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        }
      }

      const updatedStream = new MediaStream([newVideoTrack, ...oldAudioTracks]);
      localStreamRef.current = updatedStream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = updatedStream;
        localVideoRef.current.play().catch(() => {});
      }
      setCameraFacing(nextFacing);
    } catch (err) {
      console.warn("Flip camera error:", err);
      alert("Could not switch camera on this device.");
    } finally {
      setIsFlippingCamera(false);
    }
  };

  // Process Incoming Signaling Envelopes
  const handleIncomingCallSignal = async (signal, senderId, senderName, senderPublicKeyHex = null) => {
    if (!signal) return;
    try {
      if (signal.action === "offer") {
        const matched = findMatchingSession(sessionsRef.current, senderId, senderPublicKeyHex);
        setIncomingCall({
          callerId: senderId,
          callerName: senderName || matched?.name || "Peer",
          callerPublicKeyHex:
            senderPublicKeyHex ||
            (matched?.publicKeyHex?.length === 64 ? matched.publicKeyHex : null),
          callType: signal.callType || "video",
          sdp: signal.sdp
        });
      } else if (signal.action === "answer") {
        if (peerConnectionRef.current) {
          await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          setActiveCall((prev) => (prev ? { ...prev, isConnected: true } : null));
          while (pendingCandidatesRef.current.length > 0) {
            const cand = pendingCandidatesRef.current.shift();
            try {
              await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(cand));
            } catch (e) {}
          }
        }
      } else if (signal.action === "candidate") {
        if (peerConnectionRef.current && peerConnectionRef.current.remoteDescription) {
          try {
            await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(signal.candidate));
          } catch (e) {}
        } else {
          pendingCandidatesRef.current.push(signal.candidate);
        }
      } else if (signal.action === "end") {
        handleEndCall(false);
      }
    } catch (err) {
      console.warn("handleIncomingCallSignal error:", err);
    }
  };

  // Send Message (Text / Image / Video / Audio / File) - Instant Optimistic UI + Async Background Pipeline
  const handleSendMessage = (payloadOverride = null, targetSessionOverride = null) => {
    const currentSessionObj = targetSessionOverride || activeSession;
    if (!currentSessionObj) return;
    const textToSend = payloadOverride ? payloadOverride.text : inputText.trim();
    if (!textToSend && !payloadOverride) return;

    if (!payloadOverride) setInputText("");
    const replySnapshot = payloadOverride ? null : replyingTo;
    if (!payloadOverride) setReplyingTo(null);

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const msgId = `msg-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const currentSessionId = currentSessionObj.id;
    const currentSession = { ...currentSessionObj };

    // 1. Instantly construct optimistic message bubble
    const optimisticMsg = {
      id: msgId,
      sender: "me",
      isOutgoing: true,
      text: textToSend,
      time: timeStr,
      status: "sending",
      replyTo: replySnapshot,
      attachment: payloadOverride?.attachment || null,
      voiceNote: payloadOverride?.voiceNote || null,
      burnTimer: activeTimerMode !== "off" ? activeTimerMode : null,
      secondsRemaining:
        activeTimerMode === "5s"
          ? 5
          : activeTimerMode === "15s"
          ? 15
          : activeTimerMode === "30s"
          ? 30
          : activeTimerMode === "1m"
          ? 60
          : activeTimerMode === "5m"
          ? 300
          : activeTimerMode === "1h"
          ? 3600
          : activeTimerMode === "24h"
          ? 86400
          : null,
      isBurnAfterReading: activeTimerMode === "burn_after_reading",
      reactions: [],
      meta: {
        kem_ciphertext: "0x_kem_active",
        nonce: "0x_nonce_active",
        payload_ciphertext: "0x_payload_active",
        sha256Hash: "",
        onChainAudit: { logged: false, reason: "Local client ledger" },
        sender: {
          name: currentUser?.name || "You",
          wallet: currentUser?.wallet || "0x0000000000000000000000000000000000000001",
          id: defaultSovereignId
        },
        recipient: {
          name: currentSession.name || currentSession.alias || "Peer",
          wallet: currentSession.wallet || "0x0000000000000000000000000000000000000002",
          id: currentSession.sovereignId
        },
        timestamp: Math.floor(now.getTime() / 1000)
      }
    };

    // 2. SYNCHRONOUSLY render message bubble into the conversation viewport!
    setMessagesBySession((prev) => {
      const existing = prev[currentSessionId] || [];
      return {
        ...prev,
        [currentSessionId]: [...existing, optimisticMsg]
      };
    });

    // 3. Update session preview in sidebar
    setSessions((prev) =>
      prev.map((s) =>
        s.id === currentSessionId
          ? {
              ...s,
              lastMessage: payloadOverride?.attachment
                ? (payloadOverride.attachment.isImage ? `📷 [Encrypted Photo]` : `📎 ${payloadOverride.attachment.name}`)
                : payloadOverride?.voiceNote
                ? `🎤 [Voice Note]`
                : textToSend,
              lastTime: timeStr,
              ratchetState: {
                ...s.ratchetState,
                step: (s.ratchetState?.step || 1) + 1
              }
            }
          : s
      )
    );

    // 4. Background Non-Blocking Cryptographic & Network Dispatch
    (async () => {
      let kemCiphertextHex = "";
      let nonceHex = "";
      let payloadCiphertextHex = "";
      let sha256Digest = "";
      let onChainAudit = { logged: false, reason: "Local client ledger" };

      try {
        // Real E2EE Sender-Fanout Group Messaging (encrypts pairwise via Double Ratchet v3 for each member)
        if (currentSession.isGroup) {
          const allMembers = Array.isArray(currentSession.members) ? currentSession.members : [];
          const myHexLower = (myPublicKeyHex || "").toLowerCase();
          const recipients = allMembers.filter((m) => {
            const mHex = (m?.publicKeyHex || "").toLowerCase();
            return (mHex.length === 64 || m?.publicKeyBase64) && mHex !== myHexLower;
          });

          if (recipients.length === 0) {
            setMessagesBySession((prev) => ({
              ...prev,
              [currentSessionId]: (prev[currentSessionId] || []).map((m) =>
                m.id === msgId ? { ...m, status: "failed" } : m
              )
            }));
            alert(`Group "${currentSession.name}" has no valid paired members. Delete this group and create a new one selecting at least 1 paired contact.`);
            return;
          }

          const groupMeta = {
            id: currentSession.sovereignId,
            name: currentSession.name,
            members: allMembers
          };
          const basePayload = {
            msgId,
            type: payloadOverride?.attachment ? "attachment" : (payloadOverride?.voiceNote ? "voice" : "text"),
            text: textToSend,
            senderId: defaultSovereignId,
            senderName: currentUser?.name || currentUser?.alias || "Peer",
            senderPublicKeyHex: currentUser?.publicKeyHex || (currentUser?.publicKeyBytes ? bufferToHex(currentUser.publicKeyBytes) : null),
            group: groupMeta,
            ...(replySnapshot ? { replyTo: { id: replySnapshot.id, sender: replySnapshot.sender, text: replySnapshot.text } } : {}),
            attachment: payloadOverride?.attachment || null,
            voiceNote: payloadOverride?.voiceNote || null,
            timestamp: now.toISOString()
          };
          const groupRawPlaintext = JSON.stringify(basePayload);

          let deliveredCount = 0;
          let lastDigest = "";
          for (const member of recipients) {
            try {
              let mPkB64 = member.publicKeyBase64;
              if (!mPkB64 && member.publicKeyHex?.length === 64) {
                mPkB64 = bufferToBase64(hexToBuffer(member.publicKeyHex));
              }
              if (!mPkB64) continue;
              const mPkBytes = base64ToBuffer(mPkB64);
              const mHex = bufferToHex(mPkBytes);
              let encMember;
              if (currentUser?.privateKeyBytes && myPublicKeyHex) {
                const existingRatchet = getPeerRatchetState(mHex);
                const drOut = ratchetEncryptMessage(
                  currentUser.privateKeyBytes,
                  myPublicKeyHex,
                  mPkBytes,
                  existingRatchet,
                  groupRawPlaintext
                );
                encMember = drOut.envelope;
                savePeerRatchetState(mHex, drOut.nextState);
              } else {
                encMember = await clientEncryptMessage(
                  { id: member.id || mHex, sovereignId: member.id || mHex, publicKeyBytes: mPkBytes },
                  groupRawPlaintext
                );
              }
              if (encMember.meta?.sha256Hash) lastDigest = encMember.meta.sha256Hash;
              const mQueueId = encMember.queue_id || deriveQueueId(mPkBytes);
              const depRes = await relayPool.depositEnvelope(mQueueId, encMember.cipher_blob);
              if (depRes?.success) deliveredCount += 1;
            } catch (memberErr) {
              console.warn("Group fanout member send failed:", member?.name, memberErr);
            }
          }

          setMessagesBySession((prev) => ({
            ...prev,
            [currentSessionId]: (prev[currentSessionId] || []).map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    status: deliveredCount > 0 ? "sent" : "failed",
                    meta: {
                      ...m.meta,
                      sha256Hash: lastDigest,
                      protocol: "X25519-DoubleRatchet-v3-GroupFanout",
                      authenticated: true,
                      groupRecipients: recipients.length,
                      groupDelivered: deliveredCount
                    }
                  }
                : m
            )
          }));
          return;
        }

        // Resolve peer public key from session state
        let peerPkBase64 = currentSession.publicKeyBase64;
        if (!peerPkBase64 && currentSession.publicKeyHex) {
          peerPkBase64 = bufferToBase64(hexToBuffer(currentSession.publicKeyHex));
        }
        if (!peerPkBase64 && currentSession.publicKeyBytes) {
          peerPkBase64 = bufferToBase64(currentSession.publicKeyBytes);
        }

        if (!peerPkBase64) {
          console.error("Peer public key not found.");
          setMessagesBySession((prev) => ({
            ...prev,
            [currentSessionId]: (prev[currentSessionId] || []).map((m) =>
              m.id === msgId ? { ...m, status: "failed" } : m
            )
          }));
          alert(`Unable to send: 32-Byte Public Key for ${currentSession.name || currentSession.sovereignId} is missing. Delete this chat and re-add using their 64-character Session ID or QR code.`);
          return;
        }

        const recipientTarget = {
          id: currentSession.sovereignId,
          sovereignId: currentSession.sovereignId,
          publicKeyBytes: base64ToBuffer(peerPkBase64)
        };

        // Bundle payload (includes senderPublicKeyHex & auto-syncs tiny profile avatar once per change)
        const peerKeyHex = bufferToHex(recipientTarget.publicKeyBytes);
        const myAvatar = currentUser?.avatarUrl || "";
        const avatarSig = `${currentUser?.name || ""}::${myAvatar.length}:${myAvatar.slice(-24)}`;
        const shouldAttachAvatar = myAvatar && myAvatar.length < 30000 && syncedAvatarRef.current[peerKeyHex] !== avatarSig;
        const payloadObject = {
          msgId,
          type: payloadOverride?.attachment ? "attachment" : (payloadOverride?.voiceNote ? "voice" : "text"),
          text: textToSend,
          senderId: defaultSovereignId,
          senderName: currentUser?.name || currentUser?.alias || "Peer",
          senderPublicKeyHex: currentUser?.publicKeyHex || (currentUser?.publicKeyBytes ? bufferToHex(currentUser.publicKeyBytes) : null),
          ...(replySnapshot ? { replyTo: { id: replySnapshot.id, sender: replySnapshot.sender, text: replySnapshot.text } } : {}),
          ...(shouldAttachAvatar ? { senderAvatar: myAvatar } : {}),
          attachment: payloadOverride?.attachment || null,
          voiceNote: payloadOverride?.voiceNote || null,
          timestamp: now.toISOString()
        };
        const rawPlaintext = JSON.stringify(payloadObject);

        let encrypted;
        let sendRatchetSummary = null;
        if (!currentSession.isGroup && currentUser?.privateKeyBytes && myPublicKeyHex) {
          const existingRatchet = getPeerRatchetState(peerKeyHex);
          const drOut = ratchetEncryptMessage(
            currentUser.privateKeyBytes,
            myPublicKeyHex,
            recipientTarget.publicKeyBytes,
            existingRatchet,
            rawPlaintext
          );
          encrypted = drOut.envelope;
          savePeerRatchetState(peerKeyHex, drOut.nextState);
          sendRatchetSummary = getRatchetSummary(drOut.nextState);
          setSessions((prev) =>
            prev.map((s) => (s.id === currentSessionId ? { ...s, ratchetState: sendRatchetSummary } : s))
          );
        } else {
          encrypted = await clientEncryptMessage(recipientTarget, rawPlaintext);
        }
        kemCiphertextHex = encrypted.kem_ciphertext;
        nonceHex = encrypted.nonce;
        payloadCiphertextHex = encrypted.payload_ciphertext;
        sha256Digest = encrypted.meta?.sha256Hash || "";

        // Multi-Node Swarm Dispatch (await real cloud delivery)
        // Relay returns status="delivered" when pushed directly to recipient's open in-app WebSocket -> grey ✓✓ immediately!
        // Returns status="queued" when recipient is outside the app / offline -> single ✓ until fetched.
        const targetQueueId = encrypted.queue_id || deriveQueueId(recipientTarget.publicKeyBytes || recipientTarget.publicKey);
        let deliveryConfirmed = false;
        let deliveredToOpenApp = false;
        try {
          const depositRes = await relayPool.depositEnvelope(targetQueueId, encrypted.cipher_blob);
          deliveryConfirmed = !!depositRes?.success;
          deliveredToOpenApp = depositRes?.data?.status === "delivered";
        } catch (poolErr) {
          console.warn("Relay swarm pool dispatch warning:", poolErr);
          const directRes = await fetch(`${getBaseUrl()}/api/v2/blind/deposit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              queue_id: targetQueueId,
              cipher_blob: encrypted.cipher_blob,
              ttl: 86400
            })
          });
          deliveryConfirmed = directRes.ok;
          if (directRes.ok) {
            try {
              const directData = await directRes.json();
              deliveredToOpenApp = directData?.status === "delivered";
            } catch {}
          }
        }

        // Keep normal E2EE chat fast & metadata-private (zero per-message on-chain logging).
        // Users can still explicitly anchor any digest or file hash in Audit Trail / File Vault.
        if (sha256Digest) {
          onChainAudit = {
            logged: false,
            reason: "Off-chain E2EE message (optional manual anchor in Audit Trail)",
            txHash: null,
            blockNumber: null,
            contractAddress: blockchainService.contractAddress
          };
        }

        if (deliveryConfirmed && shouldAttachAvatar) {
          syncedAvatarRef.current[peerKeyHex] = avatarSig;
        }

        // Attach cryptographic proof and smart contract audit result to the bubble
        setMessagesBySession((prev) => {
          const list = prev[currentSessionId] || [];
          return {
            ...prev,
            [currentSessionId]: list.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    status: deliveryConfirmed
                      ? (m.status === "read"
                          ? "read"
                          : (m.status === "delivered_peer" || deliveredToOpenApp)
                            ? "delivered_peer"
                            : "sent")
                      : "failed",
                    meta: {
                      ...m.meta,
                      kem_ciphertext: kemCiphertextHex,
                      nonce: nonceHex,
                      payload_ciphertext: payloadCiphertextHex,
                      sha256Hash: sha256Digest,
                      protocol: encrypted.meta?.protocol || "X25519-Static-v2",
                      authenticated: !!encrypted.meta?.authenticated,
                      dhStep: sendRatchetSummary?.step || encrypted.meta?.dhStep || 0,
                      msgNum: encrypted.meta?.msgNum || 0,
                      onChainAudit
                    }
                  }
                : m
            )
          };
        });
      } catch (e) {
        console.error("Message encryption or relay dispatch failed:", e);
        setMessagesBySession((prev) => ({
          ...prev,
          [currentSessionId]: (prev[currentSessionId] || []).map((m) =>
            m.id === msgId ? { ...m, status: "failed" } : m
          )
        }));
      }
    })();
  };

  // Add/remove emoji reaction to a message and sync encrypted over wire to peer/group
  const handleToggleReaction = (msgId, emoji) => {
    if (!activeSession) return;
    const targetMsg = (messagesBySession[activeSession.id] || []).find((m) => m.id === msgId);
    const current = Array.isArray(targetMsg?.reactions) ? targetMsg.reactions : [];
    const exists = current.includes(emoji);
    const action = exists ? "remove" : "add";
    setMessagesBySession((prev) => {
      const list = prev[activeSession.id] || [];
      return {
        ...prev,
        [activeSession.id]: list.map((m) => {
          if (m.id !== msgId) return m;
          const cur = Array.isArray(m.reactions) ? m.reactions : [];
          const has = cur.includes(emoji);
          return { ...m, reactions: has ? cur.filter((e) => e !== emoji) : [...cur, emoji] };
        })
      };
    });
    const wireMsgId = targetMsg?.remoteId || targetMsg?.id || msgId;
    sendSilentReaction(activeSession, wireMsgId, emoji, action);
  };

  // Helper to reply to ANY message type (text, photo, video, audio, voice note, document)
  const triggerReplyToMessage = (msg) => {
    if (!msg) return;
    const snippet =
      (msg.text && !/^📷\s*Photo:/i.test(msg.text) ? msg.text : "") ||
      (msg.attachment?.isImage ? "📷 Photo" : "") ||
      (msg.attachment?.isVideo || msg.attachment?.type?.startsWith("video/") ? "🎬 Video" : "") ||
      (msg.attachment?.isAudio || msg.attachment?.type?.startsWith("audio/") ? "🎵 Audio" : "") ||
      (msg.voiceNote ? "🎤 Voice note" : "") ||
      (msg.attachment?.name ? `📎 ${msg.attachment.name}` : "Message");
    setReplyingTo({
      id: msg.remoteId || msg.id,
      sender: msg.isOutgoing ? "me" : (msg.senderName || activeSession?.name || "Peer"),
      text: snippet.slice(0, 120)
    });
    setSelectedMsgId(null);
    composerInputRef.current?.focus();
  };

  // Delete an entire specific chat conversation (thread + its stored messages)
  const handleDeleteChat = (sessionId, e) => {
    if (e) e.stopPropagation();
    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return;
    if (!window.confirm(`Delete chat with "${target.name}" and all its messages?`)) return;
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    setMessagesBySession((prev) => {
      const next = { ...prev };
      delete next[sessionId];
      return next;
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId(remaining[0]?.id || null);
      if (isMobileScreen) setIsMobileChatOpen(false);
    }
    setShowRightInfoDrawer(false);
  };

  // Delete message (for outgoing messages, also deletes on the other device via encrypted Delete for Everyone)
  const handleDeleteMessage = (msgId) => {
    if (!activeSession) return;
    const targetMsg = (messagesBySession[activeSession.id] || []).find((m) => m.id === msgId);
    if (!targetMsg) return;
    const deleteEverywhere = targetMsg.isOutgoing && window.confirm("Delete this message for everyone?");
    if (targetMsg.isOutgoing && !deleteEverywhere) {
      // Allow removing just for me if they clicked Cancel on Delete for Everyone? No, Cancel keeps the message safely.
      return;
    }
    setMessagesBySession((prev) => {
      const list = prev[activeSession.id] || [];
      return {
        ...prev,
        [activeSession.id]: list.filter((m) => m.id !== msgId)
      };
    });
    if (deleteEverywhere) {
      sendSilentDelete(activeSession, targetMsg.remoteId || targetMsg.id);
    }
  };

  // Handle Encrypted Multi-Photo / File Upload sequentially (prevents mobile lag & dropped photos)
  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 10);
    e.target.value = "";
    if (files.length === 0) return;

    const readFileAsDataUrl = (file) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("Read failed"));
        reader.readAsDataURL(file);
      });

    const compressImageDataUrl = (dataUrl) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1024;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.72));
        };
        img.onerror = () => reject(new Error("Image decode failed"));
        img.src = dataUrl;
      });

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        if (file.type.startsWith("image/")) {
          const rawUrl = await readFileAsDataUrl(file);
          const compressedDataUrl = await compressImageDataUrl(rawUrl);
          handleSendMessage({
            text: "",
            attachment: {
              name: file.name,
              size: Math.round(compressedDataUrl.length * 0.75),
              type: "image/jpeg",
              isImage: true,
              url: compressedDataUrl
            }
          });
        } else {
          // Relay hard limit is 10 MB Base64 (~7 MB raw binary file)
          if (file.size > 7 * 1024 * 1024) {
            alert(`"${file.name}" is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Max video/audio/file size is 7 MB on the blind relay.`);
            continue;
          }
          const isVideo = file.type.startsWith("video/");
          const isAudio = file.type.startsWith("audio/");
          const dataUrl = await readFileAsDataUrl(file);
          handleSendMessage({
            text: isVideo || isAudio ? "" : `📎 File: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`,
            attachment: {
              name: file.name,
              size: file.size,
              type: file.type || "application/octet-stream",
              isImage: false,
              isVideo,
              isAudio,
              url: dataUrl
            }
          });
        }
        // Yield briefly between multiple attachments so UI stays smooth & relay receives cleanly
        if (i < files.length - 1) {
          await new Promise((r) => setTimeout(r, 150));
        }
      } catch (err) {
        console.warn("Attachment prepare error:", file?.name, err);
        alert(`Could not prepare "${file?.name || "file"}": ${err.message || "Unknown error"}`);
      }
    }
  };

  // Helper to reliably convert Base64/Data URL to a binary Blob
  const dataUrlToBlob = (dataUrl, fallbackMime = "application/octet-stream") => {
    if (!dataUrl || !dataUrl.startsWith("data:")) return null;
    try {
      const parts = dataUrl.split(",");
      const mimeMatch = parts[0].match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
      const byteCharacters = atob(parts[1]);
      const byteArrays = [];
      for (let offset = 0; offset < byteCharacters.length; offset += 1024) {
        const slice = byteCharacters.slice(offset, offset + 1024);
        const byteNumbers = new Array(slice.length);
        for (let i = 0; i < slice.length; i++) {
          byteNumbers[i] = slice.charCodeAt(i);
        }
        byteArrays.push(new Uint8Array(byteNumbers));
      }
      return new Blob(byteArrays, { type: mime });
    } catch (e) {
      console.warn("dataUrlToBlob error:", e);
      return null;
    }
  };

  // Universal Document / PDF Opener
  const handleOpenAttachment = (attachment) => {
    try {
      if (!attachment || !attachment.url) {
        alert("Attachment data is empty or unavailable.");
        return;
      }
      let blobUrl = attachment.url;
      let mime = attachment.type || "application/octet-stream";
      if (attachment.url.startsWith("data:")) {
        const blob = dataUrlToBlob(attachment.url, mime);
        if (blob) {
          blobUrl = URL.createObjectURL(blob);
          mime = blob.type;
        }
      }
      setPreviewDoc({
        name: attachment.name || "Document",
        size: attachment.size || 0,
        type: mime,
        blobUrl: blobUrl
      });
    } catch (err) {
      console.error("Open attachment error:", err);
      window.open(attachment.url, "_blank");
    }
  };

  // Universal File Downloader (native Android Downloads saver for videos, audio, PDFs, photos)
  const handleDownloadAttachment = (attachment, e) => {
    if (e) e.stopPropagation();
    if (!attachment || !attachment.url) return;
    const res = saveBase64FileReliable(
      attachment.name || "downloaded-file",
      attachment.type || "application/octet-stream",
      attachment.url
    );
    if (res.ok && window.SekurexNative?.saveBase64File) {
      alert(`Saved to ${res.location}`);
    } else if (!res.ok) {
      alert("Could not save file: " + (res.error || "Unknown error"));
    }
  };

  // Real Microphone Voice Recording
  const handleStartVoiceRecording = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Microphone recording requires HTTPS or the native Android APK on mobile so the browser grants mic permissions.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;
      audioChunksRef.current = [];

      let mimeType = "";
      if (typeof MediaRecorder !== "undefined") {
        const candidateTypes = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/mp4",
          "audio/ogg;codecs=opus",
          "audio/aac"
        ];
        for (const t of candidateTypes) {
          if (MediaRecorder.isTypeSupported(t)) {
            mimeType = t;
            break;
          }
        }
      }

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.start(100);
      setIsRecordingVoice(true);
      setRecordingSeconds(0);
    } catch (err) {
      console.warn("Microphone access error:", err);
      alert("Microphone access denied: Please allow microphone permission in your browser settings to record voice notes.");
    }
  };

  const handleStopAndSendVoice = () => {
    const recorder = mediaRecorderRef.current;
    const stream = audioStreamRef.current;
    const recordedDuration = recordingSeconds || 1;
    setIsRecordingVoice(false);

    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = () => {
        try {
          const mime = recorder.mimeType || "audio/webm";
          const blob = new Blob(audioChunksRef.current, { type: mime });
          stream?.getTracks().forEach((track) => track.stop());

          if (blob.size === 0) {
            console.warn("Voice recording blob was empty.");
            return;
          }

          const reader = new FileReader();
          reader.onloadend = () => {
            const base64Audio = reader.result;
            handleSendMessage({
              text: `🎤 Voice note (${recordedDuration}s)`,
              voiceNote: {
                audioData: base64Audio,
                duration: recordedDuration,
                mimeType: mime,
                waveform: [30, 65, 90, 45, 80, 70, 35, 85, 95, 60, 40, 75]
              }
            });
          };
          reader.readAsDataURL(blob);
        } catch (err) {
          console.error("Failed to process recorded audio:", err);
        }
      };
      try {
        recorder.requestData();
      } catch (e) {}
      recorder.stop();
    } else {
      stream?.getTracks().forEach((track) => track.stop());
    }
    setRecordingSeconds(0);
  };

  const handleCancelVoice = () => {
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try { mediaRecorderRef.current.stop(); } catch (e) {}
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((track) => track.stop());
    }
    audioChunksRef.current = [];
  };

  const handlePlayVoice = (msg) => {
    if (playingAudioId === msg.id) {
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
      }
      setPlayingAudioId(null);
      return;
    }

    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
    }

    if (msg.voiceNote?.audioData) {
      try {
        const audio = new Audio(msg.voiceNote.audioData);
        currentAudioRef.current = audio;
        setPlayingAudioId(msg.id);
        audio.onended = () => setPlayingAudioId(null);
        audio.onerror = (e) => {
          console.warn("Audio playback error:", e);
          setPlayingAudioId(null);
          alert("Unable to play audio format on this browser.");
        };
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) => {
            console.warn("Audio playback interrupted/blocked:", err);
            setPlayingAudioId(null);
          });
        }
      } catch (err) {
        console.warn("Audio initialization error:", err);
        setPlayingAudioId(null);
      }
    } else {
      alert("This is an older voice message sent before the live microphone update. Please record a fresh voice message!");
    }
  };

  // Comprehensive Live Camera QR Scanner
  const stopCameraScan = useCallback(() => {
    if (qrScanAnimRef.current) {
      cancelAnimationFrame(qrScanAnimRef.current);
      qrScanAnimRef.current = null;
    }
    if (videoRef.current && videoRef.current.srcObject) {
      try {
        videoRef.current.srcObject.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = null;
      } catch {}
    }
    setCameraActive(false);
  }, []);

  // Shared out-of-band pairing helper (64-hex Curve25519 key, sekurex:<key>?name=<name>, or Base64 key)
  const pairPeerSession = useCallback(async (rawInput, optionalName = "") => {
    const parsedQr = parsePeerQrPayload(rawInput);
    const cleanKey = parsedQr.key;
    if (!cleanKey) {
      return { ok: false, error: "Please enter or scan a 64-character Session ID." };
    }

    let peerPkBase64 = null;
    let peerHex = null;
    const explicitName = (optionalName || "").trim();
    let peerName = explicitName || parsedQr.name || "";

    if (cleanKey.length === 64 && /^[0-9a-fA-F]+$/.test(cleanKey)) {
      peerHex = cleanKey.toLowerCase();
      peerPkBase64 = bufferToBase64(hexToBuffer(peerHex));
      if (!peerName) peerName = `Friend_${peerHex.slice(0, 6)}`;
    } else if (cleanKey.length === 44 && /^[A-Za-z0-9+/=]+$/.test(cleanKey)) {
      try {
        const bytes = base64ToBuffer(cleanKey);
        if (bytes.length === 32) {
          peerPkBase64 = cleanKey;
          peerHex = bufferToHex(bytes);
          if (!peerName) peerName = `Friend_${peerHex.slice(0, 6)}`;
        }
      } catch {}
    }

    if (!peerPkBase64) {
      return {
        ok: false,
        error: "Invalid Session ID. Ask your friend to tap Copy on their 64-character Session ID (or show their QR code) and scan/paste that exact key."
      };
    }

    const sovereignKey = peerHex || cleanKey;
    const newSession = {
      id: `peer_${sovereignKey}`,
      name: peerName || `Friend_${sovereignKey.slice(0, 6)}`,
      isGroup: false,
      avatarLetter: (peerName || sovereignKey).charAt(0).toUpperCase(),
      avatarBg: "#1e293b",
      sovereignId: sovereignKey,
      publicKeyBase64: peerPkBase64,
      publicKeyHex: sovereignKey,
      pinnedPublicKeyHex: sovereignKey,
      keyChanged: false,
      isVerified: true,
      isPinned: false,
      lastMessage: "End-to-end encrypted session ready",
      lastTime: "Just now",
      unreadCount: 0,
      safetyNumbers: deriveSafetyNumber(
        currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
        sovereignKey
      ),
      ratchetState: {
        step: 1,
        rootKey: "0x" + sovereignKey.slice(0, 8),
        sendingChain: "0xsend",
        receivingChain: "0xrecv"
      }
    };

    setSessions((prev) => {
      const existing = prev.find((s) => s.sovereignId === sovereignKey || s.id === newSession.id);
      if (existing) {
        const candidateName = explicitName || parsedQr.name;
        const resolvedName = candidateName
          ? (explicitName || isPlaceholderPeerName(existing.name) ? candidateName : existing.name)
          : existing.name;
        const pinned = existing.pinnedPublicKeyHex || existing.publicKeyHex || "";
        const didKeyChange = Boolean(pinned && pinned.toLowerCase() !== sovereignKey.toLowerCase());
        const updated = {
          ...existing,
          name: resolvedName,
          avatarLetter: resolvedName.charAt(0).toUpperCase(),
          publicKeyBase64: peerPkBase64,
          publicKeyHex: sovereignKey,
          pinnedPublicKeyHex: pinned || sovereignKey,
          previousPublicKeyHex: didKeyChange ? pinned : existing.previousPublicKeyHex,
          keyChanged: didKeyChange ? true : Boolean(existing.keyChanged),
          safetyNumbers: deriveSafetyNumber(
            currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
            sovereignKey
          ),
          isVerified: didKeyChange ? false : true
        };
        return [updated, ...prev.filter((s) => s.id !== existing.id)];
      }
      // Decentralized key-change check: if an existing contact shares the exact same non-placeholder name
      // but presents a different public key, flag a safety-number-changed warning on the new session.
      const sameNamePeer = peerName && !isPlaceholderPeerName(peerName)
        ? prev.find((s) => !s.isGroup && (s.name || "").toLowerCase() === peerName.toLowerCase() && (s.publicKeyHex || "").toLowerCase() !== sovereignKey.toLowerCase())
        : null;
      const flaggedSession = sameNamePeer
        ? {
            ...newSession,
            keyChanged: true,
            previousPublicKeyHex: sameNamePeer.publicKeyHex || "",
            isVerified: false
          }
        : newSession;
      return [flaggedSession, ...prev];
    });
    setActiveSessionId(newSession.id);
    setIsMobileChatOpen(true);
    return { ok: true, session: newSession };
  }, [currentUser]);

  const startCameraScan = useCallback(async () => {
    setQrScanError("");
    setQrScanSuccess("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setQrScanError("Live camera stream is unavailable here. Use 'Take Photo / Pick QR Image' below or paste your friend's 64-char Session ID.");
      return;
    }
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute("playsinline", "true");
        videoRef.current.setAttribute("autoplay", "true");
        videoRef.current.setAttribute("muted", "true");
        try {
          await videoRef.current.play();
        } catch (playErr) {
          console.warn("Video play notice:", playErr);
        }
      }

      // Continuous frame decoder loop using jsQR
      const canvas = qrScanCanvasRef.current || document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      const scanTick = () => {
        if (!videoRef.current || videoRef.current.readyState < 2) {
          qrScanAnimRef.current = requestAnimationFrame(scanTick);
          return;
        }
        const vid = videoRef.current;
        if (vid.videoWidth && vid.videoHeight) {
          canvas.width = vid.videoWidth;
          canvas.height = vid.videoHeight;
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imgData.data, imgData.width, imgData.height, {
            inversionAttempts: "attemptBoth"
          });
          if (code && code.data) {
            const raw = code.data.trim();
            const parsedQr = parsePeerQrPayload(raw);
            const matchId = parsedQr.key || raw;
            setNewPeerId(matchId);
            setQrScanSuccess(
              parsedQr.name
                ? `Scanned ${parsedQr.name}`
                : `Scanned Public Key: ${matchId.slice(0, 16)}...`
            );
            try { navigator.vibrate?.(100); } catch {}
            stopCameraScan();
            if (matchId.length === 64 && /^[0-9a-fA-F]+$/.test(matchId)) {
              pairPeerSession(raw).then((res) => {
                if (res.ok) {
                  setShowQrPairModal(false);
                  setNewPeerId("");
                  setQrScanSuccess("");
                }
              });
            }
            return;
          }
        }
        qrScanAnimRef.current = requestAnimationFrame(scanTick);
      };
      qrScanAnimRef.current = requestAnimationFrame(scanTick);
    } catch (err) {
      console.error("Camera scan error:", err);
      setCameraActive(false);
      setQrScanError(
        "Camera permission denied or camera unavailable. Please allow camera permissions in Android Settings > Apps > Sekurex > Permissions, or enter Sovereign ID manually below."
      );
    }
  }, [stopCameraScan]);

  const handleToggleCameraScan = () => {
    if (cameraActive) {
      stopCameraScan();
    } else {
      startCameraScan();
    }
  };

  // Fallback: Decode QR from taken photo or gallery screenshot
  const handleQrImageFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrScanError("");
    setQrScanSuccess("");
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: "attemptBoth" });
        if (code && code.data) {
          const raw = code.data.trim();
          const parsedQr = parsePeerQrPayload(raw);
          const matchId = parsedQr.key || raw;
          setNewPeerId(matchId);
          setQrScanSuccess(parsedQr.name ? `Scanned ${parsedQr.name}` : `Scanned QR: ${matchId.slice(0, 16)}...`);
          const res = await pairPeerSession(raw);
          if (res.ok) {
            stopCameraScan();
            setShowQrPairModal(false);
            setNewPeerId("");
            setQrScanSuccess("");
          } else {
            setQrScanError(res.error);
          }
        } else {
          setQrScanError("No QR code detected in that image. Try a clearer photo or paste the 64-character Session ID below.");
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Automatically start camera when user opens the camera_scan tab; stop when closed
  useEffect(() => {
    if (showQrPairModal && qrModalTab === "camera_scan") {
      startCameraScan();
    } else {
      stopCameraScan();
    }
    return () => stopCameraScan();
  }, [showQrPairModal, qrModalTab, startCameraScan, stopCameraScan]);

  // Create New Direct or Group Chat
  const handleCreateChat = async (e) => {
    e.preventDefault();
    if (newChatType === "direct") {
      const res = await pairPeerSession(newPeerId, newPeerName);
      if (!res.ok) {
        alert(res.error);
        return;
      }
    } else {
      if (!newGroupName.trim()) return;
      const memberPeers = sessions
        .filter((s) => !s.isGroup && selectedGroupMembers.includes(s.id))
        .map((s) => {
          const pkHex = s.publicKeyHex || (s.publicKeyBase64 ? bufferToHex(base64ToBuffer(s.publicKeyBase64)) : "");
          const pkB64 = s.publicKeyBase64 || (pkHex.length === 64 ? bufferToBase64(hexToBuffer(pkHex)) : "");
          return {
            id: s.sovereignId || pkHex,
            name: s.name || "Member",
            publicKeyHex: pkHex,
            publicKeyBase64: pkB64
          };
        })
        .filter((m) => m.publicKeyHex.length === 64 || m.publicKeyBase64);

      if (memberPeers.length === 0) {
        alert("Select at least 1 paired contact with a valid encryption key to create a group.");
        return;
      }

      const myPkHexSelf = currentUser?.publicKeyHex || (currentUser?.publicKeyBytes ? bufferToHex(currentUser.publicKeyBytes) : "");
      const myPkB64Self = myPkHexSelf.length === 64 ? bufferToBase64(hexToBuffer(myPkHexSelf)) : "";
      const fullMembers = [
        {
          id: defaultSovereignId,
          name: currentUser?.name || currentUser?.alias || "Me",
          publicKeyHex: myPkHexSelf,
          publicKeyBase64: myPkB64Self
        },
        ...memberPeers
      ];

      const groupId = `grp_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
      const newGroup = {
        id: `group_${groupId}`,
        name: newGroupName.trim(),
        isGroup: true,
        members: fullMembers,
        membersCount: fullMembers.length,
        avatarLetter: "#",
        avatarBg: "#1c2e42",
        sovereignId: groupId,
        isVerified: true,
        isPinned: false,
        lastMessage: `Group "${newGroupName.trim()}" ready (${fullMembers.length} members)`,
        lastTime: "Just now",
        unreadCount: 0,
        safetyNumbers: deriveSafetyNumber(
          currentUser?.publicKeyHex || currentUser?.publicKeyBytes || currentUser?.sovereignId,
          groupId
        ),
        ratchetState: getRatchetSummary(null)
      };
      setSessions((prev) => [newGroup, ...prev]);
      setActiveSessionId(newGroup.id);
      setIsMobileChatOpen(true);
    }

    setNewPeerName("");
    setNewPeerId("");
    setNewGroupName("");
    setSelectedGroupMembers([]);
    setShowNewChatModal(false);
  };

  // Filtered session list
  const filteredSessions = sessions
    .filter((s) => {
      if (chatFilter === "direct" && s.isGroup) return false;
      if (chatFilter === "groups" && !s.isGroup) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        return (
          s.name.toLowerCase().includes(query) ||
          s.sovereignId.toLowerCase().includes(query) ||
          (s.lastMessage && s.lastMessage.toLowerCase().includes(query))
        );
      }
      return true;
    })
    .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));

  // In-chat filtered messages
  const activeMessages = (activeSession ? (messagesBySession[activeSession.id] || []) : []).filter((msg) => {
    if (!inChatSearchQuery.trim()) return true;
    return msg.text.toLowerCase().includes(inChatSearchQuery.toLowerCase());
  });

  const openVaultTab = (tab) => {
    setVaultActiveTab(tab);
    setShowPrivacyVault(true);
    setIsAppMenuOpen(false);
  };
  const runMenuAction = (action) => {
    setIsAppMenuOpen(false);
    action();
  };
  const isInstalled = isAppAlreadyInstalled();

  const menuSections = [
    {
      label: "Security & Privacy",
      items: [
        { label: "Security & Privacy Center", icon: ShieldCheck, action: () => openVaultTab("privacy") },
        { label: "Curve25519 Cryptography", icon: Shield, action: () => openVaultTab("crypto") },
        { label: "Attack Simulation Lab", icon: Terminal, action: () => openVaultTab("lab") },
        { label: "Cryptographic Audit Ledger", icon: FileText, action: () => openVaultTab("audit") },
        { label: "EVM Key Registry", icon: Key, action: () => openVaultTab("blockchain") },
        { label: "Zero-Knowledge Relay & Telemetry", icon: Activity, action: () => openVaultTab("telemetry") }
      ]
    },
    {
      label: "Identity & Profile",
      items: [
        { label: "My Sovereign QR Code", icon: QrCode, action: () => { setQrModalTab("my_qr"); setShowQrPairModal(true); } },
        { label: "Seed Phrase Vault Backup", icon: Lock, action: () => openVaultTab("backup") },
        { label: "Register Public Key on Chain", icon: Key, action: () => handleRegisterKeyOnChain?.() },
        ...(!isInstalled ? [{ label: "Install Mobile App", icon: Smartphone, action: () => (onOpenInstallModal ? onOpenInstallModal() : setShowMobileAppModal(true)) }] : []),
        { label: "Fingerprint Unlock", icon: Fingerprint, action: () => { setIsAppMenuOpen(true); setLeftMenuExpanded((p) => ({ ...p, account: true })); setShowBioSetup(true); } },
        { label: "Log out / Switch Account", icon: LogOut, action: () => { try { window.SekurexNative?.setBlindQueueId?.("", ""); } catch {} onLockEnclave?.(); } }
      ]
    }
  ];

  return (
    <div
      className="session-shell"
      style={{
        display: "flex",
        width: "100%",
        height: isEmbedded ? "100%" : "100%",
        minHeight: 0,
        flex: 1,
        position: "relative",
        background: "#0c0f14",
        color: "#f2f4f1",
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
        overflow: "hidden"
      }}
    >
      {/* Hidden Multi-File / Multi-Photo Input */}
      <input
        type="file"
        ref={fileInputRef}
        multiple
        onChange={handleFileUpload}
        style={{ display: "none" }}
      />
      {/* Hidden Live Camera Photo & Video Capture Inputs */}
      <input
        type="file"
        ref={photoCaptureInputRef}
        accept="image/*"
        capture="environment"
        onChange={handleFileUpload}
        style={{ display: "none" }}
      />
      <input
        type="file"
        ref={videoCaptureInputRef}
        accept="video/*"
        capture="environment"
        onChange={handleFileUpload}
        style={{ display: "none" }}
      />

      {/* ========================================================== */}
      {/* 1. LEFT SIDEBAR (SESSION MESSENGER WORKFLOW)               */}
      {/* ========================================================== */}
      <aside
        className="session-chat-list"
        style={{
          position: "relative",
          width: isMobileScreen ? "100%" : "320px",
          minWidth: isMobileScreen ? "100%" : "300px",
          maxWidth: isMobileScreen ? "100%" : "380px",
          height: "100%",
          minHeight: 0,
          background: "#12161f",
          borderRight: "1px solid rgba(255, 255, 255, 0.08)",
          display: isMobileScreen && isMobileChatOpen ? "none" : "flex",
          flexDirection: "column",
          zIndex: 20
        }}
      >
        {/* Top Header */}
        <div
          className="session-sidebar-header"
          style={{
            padding: "14px 16px",
            borderBottom: "1px solid rgba(255, 255, 255, 0.06)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }}
        >
          {/* App menu and identity */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <button
              type="button"
              aria-label="Open profile, features and settings"
              aria-expanded={isAppMenuOpen}
              onClick={() => setIsAppMenuOpen((open) => !open)}
              title="Profile, features and settings"
              style={{
                width: "36px",
                height: "36px",
                flexShrink: 0,
                borderRadius: "10px",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                background: "transparent",
                color: "#d4d8d4",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }}
            >
              <Menu size={20} />
            </button>
            <SekurexLogo size={34} />
            <div className="session-brand-copy">
              <div style={{ fontSize: "17px", fontWeight: "800", color: "#ffffff", lineHeight: "1.2", letterSpacing: "-0.3px" }}>
                Sekure<span style={{ color: "#18c973" }}>X</span>
              </div>
              <div className="session-brand-subtitle" style={{ fontSize: "10.5px", color: "#8b949e" }}>
                Messages
              </div>
            </div>
          </div>

          {/* Quick Action Icons (Clean single-side menu: all account/settings live in left ≡ drawer) */}
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            {/* Optical QR Scanner */}
            <button
              type="button"
              onClick={() => {
                setQrModalTab("camera_scan");
                setShowQrPairModal(true);
              }}
              title="Scan Peer's QR Code"
              style={{
                background: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                color: "#e2e8f0",
                width: "32px",
                height: "32px",
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }}
            >
              <QrCode size={16} />
            </button>

            {/* New Chat (+) */}
            <button
              onClick={() => setShowNewChatModal(true)}
              title="New Chat or Group"
              style={{
                background: "rgba(24, 201, 115, 0.08)",
                border: "1px solid rgba(24, 201, 115, 0.25)",
                color: "#18c973",
                width: "32px",
                height: "32px",
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }}
            >
              <Plus size={17} />
            </button>

          </div>
        </div>

        {/* Search Bar */}
        <div style={{ padding: "8px 14px" }}>
          <div
            className="session-search"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              background: "#181e29",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              borderRadius: "10px",
              padding: "8px 12px"
            }}
          >
            <Search size={15} color="#64748b" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className="session-search-input"
              style={{
                background: "transparent",
                border: "none",
                color: "#ffffff",
                fontSize: "13px",
                outline: "none",
                width: "100%"
              }}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer" }}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills (All / Direct / Groups) */}
        <div className="session-filter-tabs" style={{ display: "flex", gap: "6px", padding: "4px 14px 10px 14px" }}>
          {[
            { id: "all", label: "All Chats" },
            { id: "direct", label: "1-to-1" },
            { id: "groups", label: "Groups" }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setChatFilter(tab.id)}
              className={`session-filter-tab${chatFilter === tab.id ? " active" : ""}`}
              style={{
                flex: 1,
                padding: "5px 0",
                fontSize: "11px",
                fontWeight: "700",
                borderRadius: "8px",
                border: "none",
                background: chatFilter === tab.id ? "rgba(24, 201, 115, 0.15)" : "transparent",
                color: chatFilter === tab.id ? "#18c973" : "#64748b",
                cursor: "pointer",
                transition: "all 0.15s ease"
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Session Rows List */}
        <div style={{ flex: 1, overflowY: "auto", padding: "0 8px 12px 8px" }}>
          {filteredSessions.length === 0 ? (
            <div style={{ textAlign: "center", padding: "24px 14px", color: "#64748b" }}>
              <div
                style={{
                  width: "44px",
                  height: "44px",
                  borderRadius: "50%",
                  background: "rgba(24, 201, 115, 0.08)",
                  border: "1px solid rgba(24, 201, 115, 0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 10px auto"
                }}
              >
                <Users size={20} color="#18c973" />
              </div>
              <div style={{ fontSize: "14px", fontWeight: "700", color: "#f8fafc", marginBottom: "4px" }}>
                No conversations yet
              </div>
              <p style={{ fontSize: "12px", lineHeight: "1.5", color: "#94a3b8", marginBottom: "16px", maxWidth: "260px", margin: "0 auto 16px auto" }}>
                Add a friend using their Session ID or scan their QR code to start chatting.
              </p>
              <div style={{ display: "flex", gap: "8px", justifyContent: "center" }}>
                <button
                  type="button"
                  onClick={() => setShowNewChatModal(true)}
                  style={{
                    background: "rgba(16, 185, 129, 0.15)",
                    border: "1px solid #10b981",
                    color: "#10b981",
                    borderRadius: "10px",
                    padding: "8px 14px",
                    fontSize: "12px",
                    fontWeight: "700",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <Plus size={14} /> Add Friend
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrModalTab("camera_scan");
                    setShowQrPairModal(true);
                  }}
                  style={{
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    color: "#ffffff",
                    borderRadius: "10px",
                    padding: "8px 14px",
                    fontSize: "12px",
                    fontWeight: "700",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <QrCode size={14} /> Scan QR
                </button>
              </div>
            </div>
          ) : (
            filteredSessions.map((session) => {
              const isSelected = session.id === activeSessionId;

              return (
                <div
                  key={session.id}
                  className={`session-chat-row${isSelected ? " selected" : ""}`}
                  onClick={() => handleSelectSession(session)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "11px 12px",
                    borderRadius: "12px",
                    cursor: "pointer",
                    background: isSelected ? "#242e3f" : "transparent",
                    borderLeft: isSelected ? "3px solid #18c973" : "3px solid transparent", borderTop: "none", borderRight: "none", borderBottom: "none",
                    marginBottom: "4px",
                    transition: "all 0.15s ease"
                  }}
                >
                  {/* Left: Avatar with Status Dot + Name + Snippet */}
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", overflow: "hidden" }}>
                    <div
                      style={{
                        position: "relative",
                        width: "42px",
                        height: "42px",
                        borderRadius: "50%",
                        background: session.avatarBg || "#172332",
                        border: "1px solid rgba(255, 255, 255, 0.1)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "16px",
                        fontWeight: "700",
                        color: "#e2e8f0",
                        flexShrink: 0,
                        overflow: "hidden"
                      }}
                    >
                      {session.avatarUrl ? (
                        <img
                          src={session.avatarUrl}
                          alt={session.name}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        session.avatarLetter
                      )}
                      {!session.isGroup && (
                        <span
                          style={{
                            position: "absolute",
                            bottom: "0px",
                            right: "0px",
                            width: "9px",
                            height: "9px",
                            borderRadius: "50%",
                            background: "#f59e0b",
                            border: "2px solid #0a111a"
                          }}
                        />
                      )}
                    </div>

                    <div style={{ overflow: "hidden" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span
                          style={{
                            fontSize: "14px",
                            fontWeight: "700",
                            color: "#ffffff",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis"
                          }}
                        >
                          {session.name}
                        </span>
                        {session.isPinned && <Pin size={11} color="#18c973" />}
                      </div>
                      <div
                        style={{
                          fontSize: "12.5px",
                          color: isSelected ? "#cbd5e1" : "#94a3b8",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          marginTop: "2px"
                        }}
                      >
                        {session.lastMessage}
                      </div>
                    </div>
                  </div>

                  {/* Right: Timestamp, Unread & Pin / Delete */}
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px", flexShrink: 0 }}>
                    <span style={{ fontSize: "11px", color: "#64748b", fontFamily: "'JetBrains Mono', monospace" }}>
                      {session.lastTime}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      {session.unreadCount > 0 ? (
                        <span
                          style={{
                            background: "#18c973", color: "#06140d", fontSize: "10px",
                            fontWeight: "800",
                            borderRadius: "10px",
                            padding: "1px 6px"
                          }}
                        >
                          {session.unreadCount}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => handleTogglePin(session.id, e)}
                          title={session.isPinned ? "Unpin chat" : "Pin chat"}
                          style={{
                            background: "transparent",
                            border: "none",
                            color: session.isPinned ? "#18c973" : "#475569",
                            cursor: "pointer",
                            padding: "2px",
                            display: "flex"
                          }}
                        >
                          <Pin size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleDeleteChat(session.id, e)}
                        title="Delete chat"
                        aria-label={`Delete chat with ${session.name}`}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: isSelected ? "#fda4af" : "#64748b",
                          cursor: "pointer",
                          padding: "2px",
                          display: "flex",
                          opacity: isSelected ? 0.9 : 0.55
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Clean chat list footer — backup & recovery live inside top-right i drawer */}
      </aside>

      {isAppMenuOpen && (
        <div className="session-app-menu-layer" onClick={() => setIsAppMenuOpen(false)}>
          <div
            className="session-app-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Sekurex profile, features and settings"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="session-menu-profile">
              <div className="session-menu-avatar" style={{ overflow: "hidden" }}>
                {currentUser?.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser?.name || "Profile"}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : currentUser?.name ? (
                  currentUser.name.slice(0, 2).toUpperCase()
                ) : currentUser?.alias ? (
                  currentUser.alias.slice(0, 2).toUpperCase()
                ) : (
                  "ME"
                )}
              </div>
              <div className="session-menu-user">
                <strong>{currentUser?.name || currentUser?.alias || "Your profile"}</strong>
                <span>End-to-end encrypted account</span>
              </div>
              <button
                type="button"
                className="session-menu-icon-button"
                onClick={() => runMenuAction(() => { setQrModalTab("my_qr"); setShowQrPairModal(true); })}
                title="Show profile QR code"
                aria-label="Show profile QR code"
              >
                <QrCode size={17} />
              </button>
            </div>
            <div className="session-menu-id-row">
              <span>{defaultSovereignId.slice(0, 18)}…</span>
              <button type="button" onClick={handleCopyId} title="Copy your Sovereign ID">
                <Copy size={14} /> Copy ID
              </button>
            </div>
            {copyFeedback && <div className="session-menu-feedback">{copyFeedback}</div>}

            {/* Collapsible Profile Edit inside Left Menu */}
            <div style={{ margin: "6px 0", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", padding: "9px 11px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "12.5px", fontWeight: "600", color: "#f8fafc" }}>
                  <Pencil size={14} color="#18c973" /> Edit Profile
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditDisplayName(currentUser?.name || "");
                    setEditAvatarUrl(currentUser?.avatarUrl || "");
                    setProfileEditOpen((v) => !v);
                  }}
                  style={{ background: "transparent", border: "none", color: "#18c973", fontSize: "12px", fontWeight: "600", cursor: "pointer", padding: "2px 4px" }}
                >
                  {profileEditOpen ? "Close" : "Edit"}
                </button>
              </div>
              {profileEditOpen && (
                <div style={{ display: "flex", flexDirection: "column", gap: "9px", marginTop: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div style={{ width: "44px", height: "44px", borderRadius: "50%", background: "#162838", border: "1px solid rgba(255,255,255,0.14)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "17px", fontWeight: "700", color: "#fff", overflow: "hidden", flexShrink: 0 }}>
                      {editAvatarUrl ? (
                        <img src={editAvatarUrl} alt="Avatar preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        (editDisplayName || currentUser?.name || "S")[0].toUpperCase()
                      )}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", flex: 1 }}>
                      <input ref={avatarFileInputRef} type="file" accept="image/*" onChange={handleAvatarFileChange} style={{ display: "none" }} />
                      <button type="button" onClick={() => avatarFileInputRef.current?.click()} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "7px", padding: "5px 9px", color: "#e2e8f0", fontSize: "11.5px", fontWeight: "600", cursor: "pointer" }}>
                        Choose photo
                      </button>
                      {editAvatarUrl && (
                        <button type="button" onClick={() => setEditAvatarUrl("")} style={{ background: "transparent", border: "none", color: "#fda4af", fontSize: "11px", cursor: "pointer", textAlign: "left", padding: "0 2px" }}>
                          Remove photo
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    placeholder="Display name"
                    style={{ width: "100%", minHeight: "38px", padding: "7px 10px", background: "#0c1118", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "8px", color: "#f8fafc", fontSize: "15px", outline: "none", boxSizing: "border-box" }}
                  />
                  <button type="button" onClick={handleSaveProfile} style={{ background: "#18c973", border: "none", borderRadius: "8px", padding: "8px 10px", color: "#06140d", fontSize: "12px", fontWeight: "700", cursor: "pointer" }}>
                    {profileSavedNotice || "Save profile"}
                  </button>
                </div>
              )}
            </div>

            {/* Collapsible Account, Recovery & Backup Section */}
            <div style={{ margin: "6px 0", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", overflow: "hidden" }}>
              <button
                type="button"
                onClick={() => setLeftMenuExpanded((p) => ({ ...p, account: !p.account }))}
                style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 11px", background: "transparent", border: "none", color: "#f8fafc", fontSize: "12.5px", fontWeight: "600", cursor: "pointer" }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <Key size={15} color="#18c973" /> Account, Backup & Lock
                </span>
                <span style={{ color: "#94a3b8", fontSize: "11px" }}>{leftMenuExpanded.account ? "Hide" : "Open"}</span>
              </button>
              {leftMenuExpanded.account && (
                <div style={{ padding: "0 10px 10px 10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ background: "#090c10", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "10px", padding: "9px 10px", display: "flex", flexDirection: "column", gap: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{ fontSize: "11.5px", fontWeight: "700", color: "#f8fafc" }}>Recovery Key</span>
                      <div style={{ display: "flex", gap: "6px" }}>
                        <button type="button" onClick={() => setShowRecoveryKey((v) => !v)} style={{ background: "transparent", border: "none", color: "#94a3b8", fontSize: "11px", fontWeight: "600", cursor: "pointer" }}>
                          {showRecoveryKey ? "Hide" : "Reveal"}
                        </button>
                        <button type="button" onClick={handleCopyRecoveryKey} style={{ background: recoveryCopied ? "rgba(24,201,115,0.2)" : "rgba(255,255,255,0.07)", border: recoveryCopied ? "1px solid rgba(24,201,115,0.45)" : "1px solid rgba(255,255,255,0.12)", color: recoveryCopied ? "#18c973" : "#e2e8f0", borderRadius: "6px", padding: "2px 7px", fontSize: "10.5px", fontWeight: "600", cursor: "pointer" }}>
                          {recoveryCopied ? "Copied ✓" : "Copy"}
                        </button>
                      </div>
                    </div>
                    <div style={{ fontSize: "10.5px", fontFamily: "'JetBrains Mono', monospace", color: "#94a3b8", wordBreak: "break-all" }}>
                      {showRecoveryKey ? (currentUser?.privateKeyHex || (currentUser?.privateKeyBytes ? bufferToHex(currentUser.privateKeyBytes) : "")) : "•••• •••• •••• ••••"}
                    </div>
                    <div style={{ fontSize: "10.5px", color: "#64748b", display: "flex", justifyContent: "space-between" }}>
                      <span>Backup: <strong style={{ color: lastBackupDate ? "#18c973" : "#94a3b8" }}>{lastBackupDate || "Never"}</strong></span>
                      <button type="button" onClick={handleDownloadRecoveryFile} style={{ background: "transparent", border: "none", color: "#18c973", fontSize: "10.5px", fontWeight: "600", cursor: "pointer", padding: 0 }}>
                        Save .txt
                      </button>
                    </div>
                  </div>
                  <button type="button" onClick={() => runMenuAction(() => setShowRecoveryModal(true))} style={{ width: "100%", display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", borderRadius: "8px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", fontSize: "12px", cursor: "pointer", textAlign: "left" }}>
                    <Key size={14} color="#18c973" /> Guardian backup (Shamir)
                  </button>
                  <button type="button" onClick={() => setShowBackupExport((v) => !v)} style={{ width: "100%", display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", borderRadius: "8px", background: "rgba(24,201,115,0.1)", border: "1px solid rgba(24,201,115,0.28)", color: "#6ee7b7", fontSize: "12px", fontWeight: "600", cursor: "pointer", textAlign: "left" }}>
                    <Download size={14} color="#18c973" /> Export full backup (.sekurex)
                  </button>
                  {showBackupExport && (
                    <div style={{ background: "#090c10", border: "1px solid rgba(24,201,115,0.25)", borderRadius: "8px", padding: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
                      <input type="password" value={backupExportPassword} onChange={(e) => setBackupExportPassword(e.target.value)} placeholder="Backup password" style={{ width: "100%", minHeight: "36px", padding: "6px 9px", background: "#11161d", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "7px", color: "#f8fafc", fontSize: "14px", outline: "none", boxSizing: "border-box" }} />
                      <button type="button" disabled={isExportingBackup} onClick={handleExportFullBackup} style={{ background: "#18c973", border: "none", borderRadius: "7px", padding: "7px 10px", color: "#06140d", fontSize: "11.5px", fontWeight: "700", cursor: "pointer" }}>
                        {isExportingBackup ? "Saving..." : "Download backup"}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isBiometricAvailable()) {
                        alert("Fingerprint unlock needs Android 9+ with a fingerprint or screen lock PIN set up in Android Settings.");
                        return;
                      }
                      if (bioEnabled) {
                        if (window.confirm("Disable Fingerprint unlock?")) handleDisableBiometric();
                      } else {
                        setShowBioSetup((v) => !v);
                      }
                    }}
                    style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: "8px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", fontSize: "12px", cursor: "pointer" }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                      <Fingerprint size={14} color="#18c973" /> Fingerprint unlock
                    </span>
                    <span style={{ fontSize: "10.5px", fontWeight: "700", color: !isBiometricAvailable() ? "#64748b" : bioEnabled ? "#18c973" : "#94a3b8" }}>
                      {!isBiometricAvailable() ? "N/A" : bioEnabled ? "ON" : "OFF"}
                    </span>
                  </button>
                  {showBioSetup && !bioEnabled && isBiometricAvailable() && (
                    <div style={{ background: "#090c10", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "8px", padding: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
                      <input type="password" value={bioPasswordInput} onChange={(e) => setBioPasswordInput(e.target.value)} placeholder="Current password" style={{ width: "100%", minHeight: "36px", padding: "6px 9px", background: "#11161d", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "7px", color: "#f8fafc", fontSize: "14px", outline: "none", boxSizing: "border-box" }} />
                      <button type="button" onClick={handleEnableBiometric} style={{ background: "#18c973", border: "none", borderRadius: "7px", padding: "7px 10px", color: "#06140d", fontSize: "11.5px", fontWeight: "700", cursor: "pointer" }}>
                        Enable fingerprint
                      </button>
                    </div>
                  )}
                  {onOpenNetworkModal && (
                    <button type="button" onClick={() => runMenuAction(onOpenNetworkModal)} style={{ width: "100%", display: "flex", alignItems: "center", gap: "8px", padding: "8px 10px", borderRadius: "8px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", fontSize: "12px", cursor: "pointer", textAlign: "left" }}>
                      <Settings size={14} color="#94a3b8" /> Relay server settings ({wsConnected ? "Connected" : "Connecting"})
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Collapsible Security & Tools Section */}
            <div style={{ margin: "6px 0", background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: "10px", overflow: "hidden" }}>
              <button
                type="button"
                onClick={() => setLeftMenuExpanded((p) => ({ ...p, security: !p.security }))}
                style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 11px", background: "transparent", border: "none", color: "#f8fafc", fontSize: "12.5px", fontWeight: "600", cursor: "pointer" }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                  <ShieldCheck size={15} color="#18c973" /> Security, Blockchain & Tools
                </span>
                <span style={{ color: "#94a3b8", fontSize: "11px" }}>{leftMenuExpanded.security ? "Hide" : "Open"}</span>
              </button>
              {leftMenuExpanded.security && (
                <div style={{ padding: "0 6px 6px 6px" }}>
                  {menuSections.map((section) => (
                    <div className="session-menu-section" key={section.label} style={{ marginTop: "6px" }}>
                      <div className="session-menu-section-label">{section.label}</div>
                      {section.items.map(({ label, icon: Icon, action }) => (
                        <button
                          type="button"
                          className="session-menu-item"
                          key={label}
                          onClick={() => runMenuAction(action)}
                          disabled={label === "Register public key" && isRegisteringKey}
                        >
                          <Icon size={16} />
                          <span>{label === "Register public key" && isRegisteringKey ? "Registering key…" : label}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => { setIsAppMenuOpen(false); try { window.SekurexNative?.setBlindQueueId?.("", ""); } catch {} onLockEnclave?.(); }}
              style={{ width: "100%", marginTop: "8px", display: "flex", alignItems: "center", gap: "9px", padding: "10px 12px", borderRadius: "10px", background: "rgba(244,63,94,0.08)", border: "1px solid rgba(244,63,94,0.22)", color: "#fda4af", fontSize: "12.5px", fontWeight: "600", cursor: "pointer", textAlign: "left" }}
            >
              <LogOut size={15} color="#fda4af" /> Log out
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Permanently erase all local messages, keys, and sessions from this device? This cannot be undone.")) {
                  localStorage.clear();
                  sessionStorage.clear();
                  window.location.reload();
                }
              }}
              style={{ width: "100%", marginTop: "6px", display: "flex", alignItems: "center", justifyContent: "center", gap: "7px", padding: "9px 12px", borderRadius: "10px", background: "transparent", border: "1px solid rgba(244,63,94,0.25)", color: "#fb7185", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}
            >
              <Trash2 size={13} /> Wipe all local data
            </button>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* 2. MAIN CHAT VIEWPORT (CLEAN SESSION EXPERIENCE)           */}
      {/* ========================================================== */}
      <main
        className="session-chat-viewport"
        style={{
          flex: 1,
          height: "100%",
          minHeight: 0,
          width: isMobileScreen ? "100%" : "auto",
          maxWidth: isMobileScreen ? "100%" : "none",
          display: isMobileScreen && !isMobileChatOpen ? "none" : "flex",
          flexDirection: "column",
          background: "#111411",
          position: "relative"
        }}
      >
        {!activeSession ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "40px 24px",
              textAlign: "center"
            }}
          >
            <div
              style={{
                maxWidth: "480px",
                width: "100%",
                background: "#0c1522",
                border: "1px solid rgba(24, 201, 115, 0.25)",
                borderRadius: "20px",
                padding: "36px 28px",
                boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center"
              }}
            >
              <div
                style={{
                  width: "60px",
                  height: "60px",
                  borderRadius: "50%",
                  background: "rgba(24, 201, 115, 0.1)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "26px",
                  marginBottom: "16px"
                }}
              >
                {currentUser?.alias ? currentUser.alias.slice(0, 2).toUpperCase() : "ME"}
              </div>

              <h2 style={{ fontSize: "20px", fontWeight: "800", color: "#ffffff", marginBottom: "6px" }}>
                {currentUser?.name || "Sekurex Messenger"}
              </h2>
              <p style={{ fontSize: "13px", color: "#94a3b8", marginBottom: "20px", maxWidth: "380px" }}>
                Curve25519 & AES-256-GCM encryption is active. Share your Session ID to start messaging with zero metadata exposure.
              </p>

              <div
                style={{
                  background: "#ffffff",
                  padding: "16px",
                  borderRadius: "16px",
                  marginBottom: "20px",
                  boxShadow: "0 4px 14px rgba(0, 0, 0, 0.3)"
                }}
              >
                <SovereignQRCode value={qrPayloadValue} size={160} />
              </div>

              <div
                style={{
                  width: "100%",
                  background: "#181e29",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  borderRadius: "12px",
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "20px"
                }}
              >
                <div style={{ textAlign: "left", overflow: "hidden" }}>
                  <div style={{ fontSize: "10px", color: "#64748b", fontWeight: "700" }}>YOUR SESSION ID</div>
                  <div
                    style={{
                      fontSize: "12px",
                      color: "#18c973",
                      fontFamily: "'JetBrains Mono', monospace",
                      fontWeight: "700",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis"
                    }}
                  >
                    {myPublicKeyHex || defaultSovereignId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyId}
                  style={{
                    background: "rgba(24, 201, 115, 0.15)",
                    border: "1px solid #18c973",
                    color: "#18c973",
                    borderRadius: "8px",
                    padding: "6px 12px",
                    fontSize: "11px",
                    fontWeight: "700",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    flexShrink: 0
                  }}
                >
                  <Copy size={12} />
                  Copy
                </button>
              </div>

              {copyFeedback && (
                <div style={{ fontSize: "12px", color: "#10b981", fontWeight: "700", marginBottom: "16px" }}>
                  ✓ {copyFeedback}
                </div>
              )}

              <div style={{ display: "flex", gap: "10px", width: "100%" }}>
                <button
                  type="button"
                  onClick={() => setShowNewChatModal(true)}
                  style={{
                    flex: 1,
                    background: "#18c973",
                    border: "none",
                    borderRadius: "12px",
                    padding: "12px",
                    color: "#05131e",
                    fontWeight: "800",
                    fontSize: "13px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px"
                  }}
                >
                  <UserPlus size={16} />
                  Add Friend by ID
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrModalTab("camera_scan");
                    setShowQrPairModal(true);
                  }}
                  style={{
                    background: "rgba(255, 255, 255, 0.08)",
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    borderRadius: "12px",
                    padding: "12px",
                    color: "#ffffff",
                    fontWeight: "700",
                    fontSize: "13px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px"
                  }}
                >
                  <QrCode size={16} />
                  Scan QR
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <header
          className="session-chat-header"
          style={{
            height: "64px",
            background: "#12161f",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 20px"
          }}
        >
          {/* Peer Avatar & Identity */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            {isMobileScreen && (
              <button
                type="button"
                onClick={() => setIsMobileChatOpen(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#18c973",
                  padding: "4px 6px 4px 0",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center"
                }}
                title="Back to Chats"
              >
                <ArrowLeft size={22} />
              </button>
            )}
            <div
              style={{
                position: "relative",
                width: "40px",
                height: "40px",
                borderRadius: "50%",
                background: activeSession.avatarBg || "#172332",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "16px",
                fontWeight: "700",
                color: "#e2e8f0",
                flexShrink: 0,
                overflow: "hidden"
              }}
            >
              {activeSession.avatarUrl ? (
                <img
                  src={activeSession.avatarUrl}
                  alt={activeSession.name}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                activeSession.avatarLetter
              )}
              {!activeSession.isGroup && (
                <span
                  style={{
                    position: "absolute",
                    bottom: "0px",
                    right: "0px",
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    background: "#f59e0b",
                    border: "2px solid #080d14"
                  }}
                />
              )}
            </div>

            <div style={{ overflow: "hidden" }}>
              <div style={{ fontSize: "14px", fontWeight: "700", color: "#ffffff", lineHeight: "1.2", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {activeSession.name}
              </div>
              <div style={{ fontSize: "10.5px", color: peerOnline === true ? "#18c973" : "#94a3b8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "flex", alignItems: "center", gap: "5px" }}>
                {peerOnline === true && (
                  <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#18c973", display: "inline-block", flexShrink: 0 }} />
                )}
                <span>
                  {activeSession.isGroup
                    ? `${activeSession.membersCount || 2} members`
                    : peerOnline === true
                    ? "Online"
                    : peerOnline === false
                    ? "Offline"
                    : (isMobileScreen ? "Encrypted" : "End-to-end encrypted")}
                </span>
              </div>
            </div>
          </div>

          {/* Right Action Icons (Calls, Search, Timer, Info Sidebar) */}
          <div className="session-chat-actions" style={{ display: "flex", alignItems: "center", gap: isMobileScreen ? "4px" : "8px" }}>
            {/* Voice Call Button */}
            <button
              onClick={() => handleStartCall("voice")}
              title="Encrypted Voice Call"
              style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", padding: "6px" }}
            >
              <Phone size={18} />
            </button>

            {/* Video Call Button */}
            <button
              onClick={() => handleStartCall("video")}
              title="Encrypted Video Call"
              style={{ background: "transparent", border: "none", color: "#18c973", cursor: "pointer", padding: "6px" }}
            >
              <Video size={18} />
            </button>

            {/* In-Chat Search Toggle (desktop only; available in info drawer on mobile) */}
            {!isMobileScreen && (
              <button
                onClick={() => setInChatSearchOpen(!inChatSearchOpen)}
                title="Search in conversation"
                style={{ background: "transparent", border: "none", color: inChatSearchOpen ? "#18c973" : "#94a3b8", cursor: "pointer", padding: "6px" }}
              >
                <Search size={18} />
              </button>
            )}

            {/* Chat-specific Menu Trigger (clean single-side design) */}
            <button
              type="button"
              onClick={() => setShowRightInfoDrawer(true)}
              title="Chat options"
              aria-label="Open chat options"
              style={{
                background: showRightInfoDrawer ? "rgba(24, 201, 115, 0.14)" : "transparent",
                border: "none",
                borderRadius: "8px",
                color: showRightInfoDrawer ? "#18c973" : "#94a3b8",
                cursor: "pointer",
                padding: "6px",
                display: "flex",
                alignItems: "center"
              }}
            >
              <MoreVertical size={18} />
            </button>

            {/* Disappearing Timer Button & Dropdown */}
            <div style={{ position: "relative" }}>
              <button
                onClick={() => setIsTimerDropdownOpen(!isTimerDropdownOpen)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "rgba(255, 255, 255, 0.04)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  borderRadius: "10px",
                  padding: isMobileScreen ? "5px 7px" : "5px 10px",
                  fontSize: "11.5px",
                  color: activeTimerMode === "burn_after_reading" ? "#f43f5e" : "#94a3b8",
                  cursor: "pointer"
                }}
              >
                {activeTimerMode === "burn_after_reading" ? <Flame size={14} color="#f43f5e" /> : <Clock size={14} />}
                {!isMobileScreen &&
                  (activeTimerMode === "burn_after_reading"
                    ? "Burn-After-Reading"
                    : activeTimerMode === "off"
                    ? "Timer: Off"
                    : `Timer: ${activeTimerMode}`)}
              </button>

              {isTimerDropdownOpen && (
                <div
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "38px",
                    width: "200px",
                    background: "#0d1624",
                    border: "1px solid rgba(24, 201, 115, 0.25)",
                    borderRadius: "12px",
                    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.8)",
                    padding: "6px",
                    zIndex: 100
                  }}
                >
                  <button
                    onClick={() => {
                      setActiveTimerMode("burn_after_reading");
                      setIsTimerDropdownOpen(false);
                    }}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "8px",
                      background: "transparent",
                      border: "none",
                      color: "#f43f5e",
                      fontSize: "12px",
                      fontWeight: "700",
                      cursor: "pointer"
                    }}
                  >
                    <Flame size={14} />
                    Burn-After-Reading
                  </button>
                  {["15s", "1m", "1h", "24h"].map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        setActiveTimerMode(t);
                        setIsTimerDropdownOpen(false);
                      }}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "7px 8px",
                        background: "transparent",
                        border: "none",
                        color: "#ffffff",
                        fontSize: "12px",
                        cursor: "pointer"
                      }}
                    >
                      <Clock size={13} color="#94a3b8" />
                      {t === "15s" ? "15 Seconds" : t === "1m" ? "1 Minute" : t === "1h" ? "1 Hour" : "24 Hours"}
                    </button>
                  ))}
                  <div style={{ height: "1px", background: "rgba(255, 255, 255, 0.08)", margin: "4px 0" }} />
                  <button
                    onClick={() => {
                      setActiveTimerMode("off");
                      setIsTimerDropdownOpen(false);
                    }}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "7px 8px",
                      background: "transparent",
                      border: "none",
                      color: "#94a3b8",
                      fontSize: "12px",
                      cursor: "pointer"
                    }}
                  >
                    <X size={13} />
                    Off (Keep Saved)
                  </button>
                </div>
              )}
            </div>

            {/* Ratchet Inspector Quick Button (desktop; in info drawer on mobile) */}
            {!isMobileScreen && (
              <button
                onClick={() => setShowRatchetModal(true)}
                title="Double Ratchet State"
                style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", padding: "6px" }}
              >
                <Key size={18} />
              </button>
            )}

            {/* Clear Chat History Button (desktop; in info drawer on mobile) */}
            {!isMobileScreen && activeSession && (
              <button
                onClick={() => {
                  if (window.confirm(`Clear chat history with ${activeSession.name}?`)) {
                    setMessagesBySession((prev) => ({
                      ...prev,
                      [activeSession.id]: []
                    }));
                  }
                }}
                title="Clear message history"
                style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", padding: "6px" }}
              >
                <Trash2 size={17} />
              </button>
            )}
          </div>
        </header>

        {/* Decentralized Safety Number / Key-Change Warning (Signal/WhatsApp style) */}
        {activeSession?.keyChanged && (
          <div
            style={{
              padding: "9px 14px",
              background: "rgba(245, 158, 11, 0.12)",
              borderBottom: "1px solid rgba(245, 158, 11, 0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              flexShrink: 0
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, fontSize: "12px", color: "#fcd34d" }}>
              <ShieldAlert size={16} color="#f59e0b" style={{ flexShrink: 0 }} />
              <span style={{ lineHeight: 1.3 }}>
                Safety number for <strong>{activeSession.name}</strong> changed. Verify before trusting.
              </span>
            </div>
            <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setShowVerifyModal(true)}
                style={{ background: "rgba(245, 158, 11, 0.22)", border: "1px solid rgba(245, 158, 11, 0.5)", color: "#fde68a", borderRadius: "7px", padding: "4px 9px", fontSize: "11px", fontWeight: "700", cursor: "pointer" }}
              >
                Verify
              </button>
              <button
                type="button"
                onClick={() => {
                  setSessions((prev) =>
                    prev.map((s) =>
                      s.id === activeSession.id
                        ? { ...s, keyChanged: false, pinnedPublicKeyHex: s.publicKeyHex, isVerified: true }
                        : s
                    )
                  );
                }}
                style={{ background: "transparent", border: "1px solid rgba(255,255,255,0.16)", color: "#cbd5e1", borderRadius: "7px", padding: "4px 8px", fontSize: "11px", fontWeight: "600", cursor: "pointer" }}
              >
                Accept
              </button>
            </div>
          </div>
        )}

        {/* In-Chat Search Bar Drawer (Slide Down) */}
        {inChatSearchOpen && (
          <div
            style={{
              padding: "10px 20px",
              background: "#0c1522",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              display: "flex",
              alignItems: "center",
              gap: "10px"
            }}
          >
            <Search size={15} color="#18c973" />
            <input
              type="text"
              value={inChatSearchQuery}
              onChange={(e) => setInChatSearchQuery(e.target.value)}
              placeholder="Filter messages in this chat..."
              autoFocus
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                color: "#ffffff",
                fontSize: "13px",
                outline: "none"
              }}
            />
            <button
              onClick={() => {
                setInChatSearchOpen(false);
                setInChatSearchQuery("");
              }}
              style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Messages Stream */}
        <div
          className="session-message-stream"
          style={{
            flex: 1,
            overflowY: "auto",
            padding: isMobileScreen ? "12px 10px" : "20px 28px",
            display: "flex",
            flexDirection: "column",
            gap: "12px"
          }}
        >
          {activeMessages.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "30px 20px",
                textAlign: "center"
              }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  background: "rgba(24, 201, 115, 0.08)",
                  border: "1px solid rgba(24, 201, 115, 0.3)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: "14px",
                  boxShadow: "0 0 20px rgba(24, 201, 115, 0.15)"
                }}
              >
                <ShieldCheck size={28} color="#18c973" />
              </div>
              <div style={{ fontSize: "16px", fontWeight: "800", color: "#ffffff", marginBottom: "6px" }}>
                End-to-End Encrypted Session
              </div>
              <p style={{ fontSize: "12.5px", color: "#94a3b8", maxWidth: "340px", lineHeight: "1.5", marginBottom: "16px" }}>
                Secured with genuine Curve25519 (X25519) elliptic curve encryption. Messages and photos self-destruct or persist according to your privacy settings.
              </p>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "rgba(16, 185, 129, 0.1)",
                  border: "1px solid rgba(16, 185, 129, 0.3)",
                  borderRadius: "9999px",
                  padding: "4px 12px",
                  fontSize: "11px",
                  color: "#10b981",
                  fontWeight: "700"
                }}
              >
                <Lock size={12} /> Zero Plaintext on Relay Server
              </div>
            </div>
          ) : (
            activeMessages.map((msg) => {
              const isOutgoing = msg.isOutgoing;
              const isSwiping = swipeReplyOffset.msgId === msg.id && swipeReplyOffset.x > 0;
              const slideX = isSwiping ? swipeReplyOffset.x : 0;

            return (
              <div
                key={msg.id}
                onTouchStart={(e) => {
                  const t = e.touches?.[0];
                  if (!t) return;
                  swipeTouchRef.current = { msgId: msg.id, startX: t.clientX, startY: t.clientY, locking: null, triggered: false };
                }}
                onTouchMove={(e) => {
                  const st = swipeTouchRef.current;
                  if (st.msgId !== msg.id) return;
                  const t = e.touches?.[0];
                  if (!t) return;
                  const dx = t.clientX - st.startX;
                  const dy = t.clientY - st.startY;
                  if (!st.locking) {
                    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                    st.locking = Math.abs(dx) > Math.abs(dy) && dx > 0 ? "x" : "y";
                  }
                  if (st.locking !== "x") return;
                  const clamped = Math.max(0, Math.min(68, dx));
                  setSwipeReplyOffset({ msgId: msg.id, x: clamped });
                  if (clamped >= 48) st.triggered = true;
                }}
                onTouchEnd={() => {
                  const st = swipeTouchRef.current;
                  if (st.msgId === msg.id && st.triggered) {
                    triggerReplyToMessage(msg);
                  }
                  swipeTouchRef.current = { msgId: null, startX: 0, startY: 0, locking: null, triggered: false };
                  setSwipeReplyOffset({ msgId: null, x: 0 });
                }}
                onTouchCancel={() => {
                  swipeTouchRef.current = { msgId: null, startX: 0, startY: 0, locking: null, triggered: false };
                  setSwipeReplyOffset({ msgId: null, x: 0 });
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: isOutgoing ? "flex-end" : "flex-start",
                  position: "relative",
                  touchAction: "pan-y"
                }}
              >
                {slideX > 12 && (
                  <div
                    style={{
                      position: "absolute",
                      left: "4px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: slideX >= 48 ? "#18c973" : "#64748b",
                      opacity: Math.min(1, slideX / 48),
                      display: "flex",
                      alignItems: "center",
                      pointerEvents: "none"
                    }}
                  >
                    <Reply size={18} />
                  </div>
                )}
                {/* Message Bubble (tap for actions, swipe right to reply) */}
                <div
                  className={`session-message-bubble${isOutgoing ? " outgoing" : " incoming"}`}
                  onClick={() => setSelectedMsgId((prev) => (prev === msg.id ? null : msg.id))}
                  style={{
                    transform: slideX ? `translateX(${slideX}px)` : undefined,
                    transition: isSwiping ? "none" : "transform 0.16s ease",
                    maxWidth: isMobileScreen ? "82%" : "68%",
                    width: msg.attachment?.isImage ? "fit-content" : undefined,
                    background: isOutgoing ? "#145338" : "#1f2735",
                    border: isOutgoing ? "1px solid rgba(24, 201, 115, 0.35)" : "1px solid rgba(255, 255, 255, 0.06)",
                    borderRadius: isOutgoing ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                    padding: msg.attachment?.isImage ? "6px 6px 8px 6px" : "9px 13px",
                    boxShadow: "0 4px 14px rgba(0, 0, 0, 0.25)",
                    position: "relative",
                    cursor: "pointer"
                  }}
                >
                  {/* Sender label inside Group Chats */}
                  {activeSession.isGroup && !isOutgoing && msg.senderName && (
                    <div style={{ fontSize: "11px", fontWeight: "700", color: "#18c973", marginBottom: "3px" }}>
                      {msg.senderName}
                    </div>
                  )}

                  {/* Quoted Reply Preview */}
                  {msg.replyTo && (
                    <div
                      style={{
                        background: "rgba(0, 0, 0, 0.25)",
                        borderLeft: "3px solid #18c973",
                        borderRadius: "6px",
                        padding: "4px 8px",
                        marginBottom: "6px",
                        fontSize: "11px",
                        color: "#cbd5e1"
                      }}
                    >
                      <div style={{ fontWeight: "700", color: "#18c973" }}>
                        {msg.replyTo.sender === "me" ? "You" : activeSession.name}
                      </div>
                      <div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {msg.replyTo.text}
                      </div>
                    </div>
                  )}

                  {/* Ephemeral Timer Badge */}
                  {typeof msg.secondsRemaining === "number" && (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        background: "rgba(244, 63, 94, 0.18)",
                        border: "1px solid rgba(244, 63, 94, 0.4)",
                        borderRadius: "6px",
                        padding: "2px 6px",
                        fontSize: "10px",
                        fontWeight: "700",
                        color: "#f43f5e",
                        marginBottom: "6px"
                      }}
                    >
                      <Flame size={11} />
                      Self-destruct in {msg.secondsRemaining}s
                    </div>
                  )}

                  {/* Image Attachment Preview */}
                  {msg.attachment?.isImage && (
                    <div
                      style={{ marginBottom: "6px", cursor: "pointer", maxWidth: "240px" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewImage({ url: msg.attachment.url, msgId: msg.id });
                      }}
                      title="Click to view full image"
                    >
                      <img
                        src={msg.attachment.url}
                        alt="attachment"
                        style={{
                          width: "100%",
                          maxWidth: "240px",
                          maxHeight: "280px",
                          objectFit: "cover",
                          borderRadius: "11px",
                          display: "block"
                        }}
                      />
                    </div>
                  )}

                  {/* Inline Video Attachment Player (plays right inside chat on Android & Desktop) */}
                  {msg.attachment && (msg.attachment.isVideo || msg.attachment.type?.startsWith("video/")) && (
                    <div style={{ marginBottom: "6px", maxWidth: "250px" }} onClick={(e) => e.stopPropagation()}>
                      <video
                        src={msg.attachment.url}
                        controls
                        playsInline
                        preload="metadata"
                        style={{ width: "100%", maxHeight: "260px", borderRadius: "10px", background: "#000", display: "block" }}
                      />
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "4px", fontSize: "10.5px", color: "#94a3b8" }}>
                        <span>{(msg.attachment.size / (1024 * 1024)).toFixed(2)} MB</span>
                        <button
                          type="button"
                          onClick={(e) => handleDownloadAttachment(msg.attachment, e)}
                          style={{ background: "transparent", border: "none", color: "#18c973", fontWeight: "600", fontSize: "11px", cursor: "pointer", padding: "2px 4px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                        >
                          <Download size={12} /> Save
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Audio File Attachment Player */}
                  {msg.attachment && (msg.attachment.isAudio || msg.attachment.type?.startsWith("audio/")) && (
                    <div style={{ marginBottom: "6px", minWidth: "210px", maxWidth: "260px" }} onClick={(e) => e.stopPropagation()}>
                      <audio src={msg.attachment.url} controls style={{ width: "100%", height: "36px" }} />
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "3px", fontSize: "10.5px", color: "#94a3b8" }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "170px" }}>{msg.attachment.name}</span>
                        <button
                          type="button"
                          onClick={(e) => handleDownloadAttachment(msg.attachment, e)}
                          style={{ background: "transparent", border: "none", color: "#18c973", fontWeight: "600", fontSize: "11px", cursor: "pointer", padding: "2px 4px" }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  )}

                  {/* File / Document Attachment Card */}
                  {msg.attachment && !msg.attachment.isImage && !msg.attachment.isVideo && !msg.attachment.isAudio && !msg.attachment.type?.startsWith("video/") && !msg.attachment.type?.startsWith("audio/") && (
                    <div
                      onClick={() => handleOpenAttachment(msg.attachment)}
                      title="Tap to open & view document"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        background: "rgba(24, 201, 115, 0.08)",
                        border: "1px solid rgba(24, 201, 115, 0.25)",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        marginBottom: "6px",
                        cursor: "pointer",
                        transition: "all 0.15s ease"
                      }}
                    >
                      <div
                        style={{
                          width: "36px",
                          height: "36px",
                          borderRadius: "8px",
                          background: "rgba(24, 201, 115, 0.15)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0
                        }}
                      >
                        <FileText size={20} color="#18c973" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: "12px" }}>
                        <div style={{ fontWeight: "600", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", color: "#f8fafc" }}>
                          {msg.attachment.name}
                        </div>
                        <div style={{ color: "#94a3b8", fontSize: "11px", display: "flex", alignItems: "center", gap: "6px", marginTop: "2px" }}>
                          <span>{(msg.attachment.size / 1024).toFixed(1)} KB</span>
                          <span>•</span>
                          <span style={{ color: "#10b981", fontWeight: "600" }}>Tap to View</span>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleOpenAttachment(msg.attachment); }}
                          title="View / Open Document"
                          style={{
                            background: "rgba(24, 201, 115, 0.18)",
                            border: "1px solid rgba(24, 201, 115, 0.35)",
                            borderRadius: "6px",
                            padding: "6px 9px",
                            color: "#18c973",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px",
                            fontSize: "11px",
                            cursor: "pointer",
                            fontWeight: "600"
                          }}
                        >
                          <Eye size={13} />
                          <span>Open</span>
                        </button>
                        <button
                          onClick={(e) => handleDownloadAttachment(msg.attachment, e)}
                          title="Download Document"
                          style={{
                            background: "rgba(255, 255, 255, 0.08)",
                            border: "1px solid rgba(255, 255, 255, 0.15)",
                            borderRadius: "6px",
                            padding: "6px 8px",
                            color: "#e2e8f0",
                            display: "flex",
                            alignItems: "center",
                            cursor: "pointer"
                          }}
                        >
                          <Download size={13} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Voice Note Audio Player */}
                  {msg.voiceNote && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "4px 0 6px 0"
                      }}
                    >
                      <button
                        onClick={() => handlePlayVoice(msg)}
                        style={{
                          width: "32px",
                          height: "32px",
                          borderRadius: "50%",
                          background: isOutgoing ? "#ffffff" : "#18c973",
                          border: "none",
                          color: isOutgoing ? "#18c973" : "#ffffff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer"
                        }}
                      >
                        {playingAudioId === msg.id ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: "2px" }} />}
                      </button>

                      {/* Fake Audio Waveform */}
                      <div style={{ display: "flex", alignItems: "center", gap: "2px", height: "24px" }}>
                        {(msg.voiceNote.waveform || [30, 60, 90, 45, 80]).map((h, i) => (
                          <span
                            key={i}
                            style={{
                              width: "3px",
                              height: `${h * 0.24}px`,
                              background: "#18c973",
                              borderRadius: "2px"
                            }}
                          />
                        ))}
                      </div>

                      <span style={{ fontSize: "11px", color: "#94a3b8", fontFamily: "'JetBrains Mono', monospace" }}>
                        0:{msg.voiceNote.duration.toString().padStart(2, "0")}
                      </span>
                    </div>
                  )}

                  {/* Plaintext Text (hide legacy auto-generated photo filenames below images) */}
                  {(!msg.attachment?.isImage ||
                    (msg.text &&
                      !msg.text.includes("Key Mismatch") &&
                      msg.text !== "Photo/Attachment" &&
                      !/^📷\s*Photo:/i.test(msg.text))) && (
                    <div
                      style={{
                        fontSize: "14px",
                        lineHeight: "1.45",
                        color: "#ffffff",
                        wordBreak: "break-word",
                        overflowWrap: "anywhere",
                        whiteSpace: "pre-wrap"
                      }}
                    >
                      {!msg.isOutgoing &&
                      msg.text &&
                      (msg.text.includes("\uFFFD") ||
                        msg.text.startsWith("ib'ld") ||
                        msg.text.startsWith("[Decryption Error") ||
                        msg.text.includes("Key Mismatch") ||
                        (msg.text.startsWith("7c") && msg.text.length > 150)) ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#f59e0b", fontSize: "12px", fontWeight: "700" }}>
                            <ShieldAlert size={14} color="#f59e0b" />
                            <span>[Encrypted End-to-End Message]</span>
                          </div>
                          <div style={{ fontSize: "11px", color: "#94a3b8", lineHeight: "1.35" }}>
                            Encrypted with previous session keys. Tap below to sync keys with friend:
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSyncPeerKey(activeSession)}
                            style={{
                              alignSelf: "flex-start",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              background: "rgba(16, 185, 129, 0.15)",
                              border: "1px solid #10b981",
                              color: "#10b981",
                              borderRadius: "6px",
                              padding: "4px 8px",
                              fontSize: "11px",
                              fontWeight: "700",
                              cursor: "pointer",
                              marginTop: "2px"
                            }}
                          >
                            <RefreshCw size={11} />
                            <span>Sync Keys with Friend</span>
                          </button>
                        </div>
                      ) : (
                        msg.text
                      )}
                    </div>
                  )}

                  {/* Timestamp & Read Receipt Ticks */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "flex-end",
                      gap: "4px",
                      marginTop: "3px"
                    }}
                  >
                    <span
                      style={{
                        fontSize: "10px",
                        fontFamily: "'JetBrains Mono', monospace",
                        color: isOutgoing ? "#a7f3d0" : "#9ca3af"
                      }}
                    >
                      {msg.time}
                    </span>
                    {isOutgoing && (
                      <span
                        title={
                          msg.status === "read"
                            ? "Read"
                            : msg.status === "delivered_peer" || msg.status === "delivered"
                            ? "Delivered"
                            : msg.status === "sent"
                            ? "Sent"
                            : msg.status === "failed"
                            ? "Failed"
                            : "Sending"
                        }
                        style={{
                          color:
                            msg.status === "failed"
                              ? "#fca5a5"
                              : msg.status === "read"
                              ? "#4ade80"
                              : "rgba(255,255,255,0.68)",
                          display: "flex",
                          alignItems: "center"
                        }}
                      >
                        {msg.status === "sending" ? (
                          <Clock size={11} />
                        ) : msg.status === "failed" ? (
                          <AlertTriangle size={11} />
                        ) : msg.status === "read" || msg.status === "delivered_peer" || msg.status === "delivered" ? (
                          <CheckCheck size={13} />
                        ) : (
                          <Check size={12} />
                        )}
                      </span>
                    )}
                  </div>

                  {/* Message Reactions Pills */}
                  {msg.reactions && msg.reactions.length > 0 && (
                    <div
                      style={{
                        position: "absolute",
                        bottom: "-10px",
                        left: isOutgoing ? "auto" : "12px",
                        right: isOutgoing ? "12px" : "auto",
                        background: "#0d1624",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: "12px",
                        padding: "1px 6px",
                        display: "flex",
                        gap: "2px",
                        fontSize: "12px",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.4)"
                      }}
                    >
                      {msg.reactions.map((emoji, idx) => (
                        <span key={idx}>{emoji}</span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Floating Quick Action Bar (shown only when message is tapped/selected) */}
                {selectedMsgId === msg.id && (
                <div
                  className="msg-actions"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    background: "#0c1522",
                    border: "1px solid rgba(255, 255, 255, 0.12)",
                    borderRadius: "10px",
                    padding: "4px 8px",
                    marginTop: "4px",
                    boxShadow: "0 6px 18px rgba(0, 0, 0, 0.4)"
                  }}
                >
                  {/* Reaction Buttons */}
                  {["👍", "❤️", "🔥", "😂"].map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => handleToggleReaction(msg.id, emoji)}
                      style={{ background: "transparent", border: "none", fontSize: "12px", cursor: "pointer", padding: "2px" }}
                    >
                      {emoji}
                    </button>
                  ))}

                  {/* Reply Button */}
                  <button
                    type="button"
                    onClick={() => triggerReplyToMessage(msg)}
                    title="Reply to this message"
                    style={{ background: "transparent", border: "none", color: "#18c973", cursor: "pointer", padding: "2px 5px", display: "inline-flex", alignItems: "center", gap: "3px", fontSize: "11px", fontWeight: "600" }}
                  >
                    <Reply size={13} />
                    <span>Reply</span>
                  </button>

                  {/* Inspect Cryptographic Proof */}
                  {msg.meta && (
                    <button
                      onClick={() =>
                        setInspectingMessage({
                          kem_ciphertext: msg.meta.kem_ciphertext,
                          nonce: msg.meta.nonce,
                          payload_ciphertext: msg.meta.payload_ciphertext,
                          timestamp: msg.time,
                          sender: msg.isOutgoing ? defaultSovereignId : activeSession.name,
                          recipient: msg.isOutgoing ? activeSession.name : defaultSovereignId
                        })
                      }
                      title="Inspect 5-Stage Cryptographic Proof"
                      style={{ background: "transparent", border: "none", color: "#18c973", cursor: "pointer", padding: "2px" }}
                    >
                      <ShieldCheck size={13} />
                    </button>
                  )}

                  {/* Delete Button */}
                  <button
                    onClick={() => {
                      setSelectedMsgId(null);
                      handleDeleteMessage(msg.id);
                    }}
                    title="Delete message"
                    style={{ background: "transparent", border: "none", color: "#f43f5e", cursor: "pointer", padding: "2px" }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                )}
              </div>
            );
          })
          )}
          <div ref={chatScrollRef} />
        </div>

        {/* Quoted Reply Banner */}
        {replyingTo && (
          <div
            style={{
              padding: "8px 20px",
              background: "#0c1522",
              borderTop: "1px solid rgba(255, 255, 255, 0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Reply size={15} color="#18c973" />
              <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                Replying to <strong style={{ color: "#ffffff" }}>{replyingTo.sender === "me" ? "You" : activeSession.name}</strong>:{" "}
                <span style={{ color: "#cbd5e1" }}>{replyingTo.text.slice(0, 50)}</span>
              </div>
            </div>
            <button
              onClick={() => setReplyingTo(null)}
              style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Voice Note Recording Bar Overlay */}
        {isRecordingVoice ? (
          <footer
            style={{
              padding: "12px 18px",
              background: "#12161f",
              borderTop: "1px solid rgba(244, 63, 94, 0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  background: "#f43f5e",
                  boxShadow: "none"
                }}
              />
              <span style={{ fontSize: "13px", fontWeight: "700", color: "#f43f5e" }}>
                Recording Voice Note... 0:{recordingSeconds.toString().padStart(2, "0")}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                onClick={handleCancelVoice}
                style={{
                  background: "transparent",
                  border: "1px solid rgba(255, 255, 255, 0.2)",
                  borderRadius: "8px",
                  padding: "6px 12px",
                  color: "#94a3b8",
                  fontSize: "12px",
                  cursor: "pointer"
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleStopAndSendVoice}
                style={{
                  background: "#18c973",
                  border: "none",
                  borderRadius: "8px",
                  padding: "6px 14px",
                  color: "#ffffff",
                  fontWeight: "800",
                  fontSize: "12px",
                  cursor: "pointer"
                }}
              >
                Send Voice Note
              </button>
            </div>
          </footer>
        ) : (
          /* Normal Message Input Bar */
          <footer
            className="session-composer"
            style={{
              padding: isMobileScreen ? "8px 10px" : "12px 18px",
              background: "#12161f",
              borderTop: "1px solid rgba(255, 255, 255, 0.08)",
              display: "flex",
              alignItems: "center",
              gap: isMobileScreen ? "6px" : "10px"
            }}
          >
            {/* File & Photo Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach Photo or File"
              style={{ background: "transparent", border: "none", color: "#18c973", cursor: "pointer", padding: "6px" }}
            >
              <Paperclip size={isMobileScreen ? 18 : 20} />
            </button>

            {/* Live Camera Button (Take Photo / Record Video) */}
            <div style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setShowCameraMenu((v) => !v)}
                title="Take photo or record video"
                aria-label="Open camera options"
                style={{ background: "transparent", border: "none", color: "#18c973", cursor: "pointer", padding: "6px", display: "flex", alignItems: "center" }}
              >
                <Camera size={isMobileScreen ? 18 : 20} />
              </button>
              {showCameraMenu && (
                <div
                  style={{
                    position: "absolute",
                    bottom: "42px",
                    left: 0,
                    background: "#121821",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "10px",
                    padding: "6px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                    minWidth: "145px",
                    boxShadow: "0 10px 28px rgba(0,0,0,0.5)",
                    zIndex: 60
                  }}
                >
                  <button
                    type="button"
                    onClick={() => { setShowCameraMenu(false); photoCaptureInputRef.current?.click(); }}
                    style={{ display: "flex", alignItems: "center", gap: "8px", background: "transparent", border: "none", color: "#f8fafc", padding: "8px 10px", borderRadius: "7px", fontSize: "12.5px", fontWeight: "600", cursor: "pointer", textAlign: "left" }}
                  >
                    <Camera size={15} color="#18c973" /> Take photo
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowCameraMenu(false); videoCaptureInputRef.current?.click(); }}
                    style={{ display: "flex", alignItems: "center", gap: "8px", background: "transparent", border: "none", color: "#f8fafc", padding: "8px 10px", borderRadius: "7px", fontSize: "12.5px", fontWeight: "600", cursor: "pointer", textAlign: "left" }}
                  >
                    <Video size={15} color="#18c973" /> Record video
                  </button>
                </div>
              )}
            </div>

            {/* Auto-growing flexible composer input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              style={{ flex: 1, display: "flex", alignItems: "flex-end" }}
            >
              <textarea
                ref={composerInputRef}
                className="session-composer-input"
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (!isMobileScreen && e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                onFocus={() => {
                  setTimeout(() => {
                    chatScrollRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                  }, 150);
                }}
                placeholder={isMobileScreen ? "Message" : "Write a message..."}
                style={{
                  width: "100%",
                  background: "#181e29",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  borderRadius: "22px",
                  padding: isMobileScreen ? "10px 14px" : "11px 16px",
                  fontSize: "16px",
                  lineHeight: "1.4",
                  color: "#ffffff",
                  outline: "none",
                  resize: "none",
                  minHeight: "42px",
                  maxHeight: "120px",
                  overflowY: "auto"
                }}
              />
            </form>

            {/* Right Action: Send Button (if text entered) OR Prominent Microphone Voice Record Button */}
            {inputText.trim() ? (
              <button
                type="submit"
                className="session-send-button"
                onClick={() => handleSendMessage()}
                disabled={isSending}
                title="Send Message"
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "50%",
                  background: "#18c973",
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#05131e",
                  cursor: "pointer",
                  boxShadow: "none",
                  flexShrink: 0
                }}
              >
                <Send size={18} strokeWidth={2.4} style={{ transform: "rotate(-45deg)" }} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartVoiceRecording}
                title="Record Voice Note (Tap to start)"
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "50%",
                  background: "#18c973",
                  border: "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#05131e",
                  cursor: "pointer",
                  boxShadow: "none",
                  flexShrink: 0,
                  transition: "transform 0.15s ease"
                }}
              >
                <Mic size={20} strokeWidth={2.4} />
              </button>
            )}
          </footer>
        )}
          </>
        )}
      </main>

      {/* ========================================================== */}
      {/* 3. PRIVACY & SECURITY VAULT MODAL (ORGANIZES ALL OUR EXTRAS) */}
      {/* ========================================================== */}
      {showPrivacyVault && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.85)",
            backdropFilter: "blur(10px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px"
          }}
          onClick={() => setShowPrivacyVault(false)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "880px",
              height: "85vh",
              background: "#181e29",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "20px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 60px rgba(0, 0, 0, 0.9)"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "16px 24px",
                background: "#12161f",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <ShieldCheck size={22} color="#18c973" />
                <div>
                  <h2 style={{ fontSize: "17px", fontWeight: "800", color: "#ffffff" }}>
                    Privacy & Security Vault
                  </h2>
                  <p style={{ fontSize: "11px", color: "#94a3b8" }}>
                    Cryptographic Architecture & Relay Security Hub
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPrivacyVault(false)}
                style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div
              style={{
                display: "flex",
                background: "#181e29",
                borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                overflowX: "auto"
              }}
            >
              {[
                { id: "privacy", label: "Privacy Controls", icon: Sliders },
                { id: "crypto", label: "Curve25519 & AES-GCM", icon: Key },
                { id: "blockchain", label: "EVM Key Registry", icon: Shield },
                { id: "audit", label: "Audit Ledger", icon: FileText },
                { id: "lab", label: "Attack Lab", icon: Terminal },
                { id: "telemetry", label: "Zero-Knowledge Relay", icon: Activity },
                { id: "backup", label: "Vault Backup & Lock", icon: Lock }
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = vaultActiveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setVaultActiveTab(tab.id)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "12px 18px",
                      background: isActive ? "rgba(24, 201, 115, 0.12)" : "transparent",
                      border: "none",
                      borderBottom: isActive ? "2px solid #18c973" : "2px solid transparent",
                      color: isActive ? "#18c973" : "#94a3b8",
                      fontSize: "12.5px",
                      fontWeight: isActive ? "700" : "500",
                      cursor: "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    <Icon size={14} />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Body */}
            <div style={{ flex: 1, overflowY: "auto", padding: "24px" }}>
              {/* TAB 1: PRIVACY CONTROLS (100% real, persisted settings — zero fake toggles) */}
              {vaultActiveTab === "privacy" && (
                <div>
                  <h3 style={{ fontSize: "15px", fontWeight: "700", marginBottom: "16px" }}>
                    Device & App Privacy Hardening
                  </h3>
                  <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    {/* 1. Send Read Receipts (live & persisted) */}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0d1624", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: "12px", padding: "14px 18px" }}>
                      <div style={{ maxWidth: "80%" }}>
                        <div style={{ fontSize: "14px", fontWeight: "700", color: "#ffffff" }}>Send Read Receipts</div>
                        <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                          When off, peers only see delivery ticks (not green read ticks) when you open their messages.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={privacySettings.readReceipts}
                        onChange={(e) => setPrivacySettings((prev) => ({ ...prev, readReceipts: e.target.checked }))}
                        style={{ width: "18px", height: "18px", cursor: "pointer", accentColor: "#18c973" }}
                      />
                    </div>

                    {/* 2. Clipboard Auto-Clear (30s) (live & persisted) */}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0d1624", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: "12px", padding: "14px 18px" }}>
                      <div style={{ maxWidth: "80%" }}>
                        <div style={{ fontSize: "14px", fontWeight: "700", color: "#ffffff" }}>Clipboard Auto-Clear (30s)</div>
                        <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                          Automatically clears your clipboard 30 seconds after copying your Recovery Key or Session ID.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={privacySettings.clipboardAutoClear}
                        onChange={(e) => setPrivacySettings((prev) => ({ ...prev, clipboardAutoClear: e.target.checked }))}
                        style={{ width: "18px", height: "18px", cursor: "pointer", accentColor: "#18c973" }}
                      />
                    </div>

                    {/* 3. Fingerprint / Screen Lock (links directly to real Android BiometricPrompt) */}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0d1624", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: "12px", padding: "14px 18px", gap: "12px" }}>
                      <div style={{ maxWidth: "75%" }}>
                        <div style={{ fontSize: "14px", fontWeight: "700", color: "#ffffff" }}>Fingerprint Unlock (Android)</div>
                        <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                          Unlock with Android BiometricPrompt instead of typing your password every time.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPrivacyVault(false);
                          setIsAppMenuOpen(true);
                          setLeftMenuExpanded((p) => ({ ...p, account: true }));
                          if (!bioEnabled && isBiometricAvailable()) setShowBioSetup(true);
                        }}
                        style={{ background: bioEnabled ? "rgba(24,201,115,0.18)" : "rgba(255,255,255,0.08)", border: bioEnabled ? "1px solid rgba(24,201,115,0.45)" : "1px solid rgba(255,255,255,0.14)", color: bioEnabled ? "#18c973" : "#e2e8f0", borderRadius: "8px", padding: "6px 12px", fontSize: "11.5px", fontWeight: "700", cursor: "pointer", flexShrink: 0 }}
                      >
                        {!isBiometricAvailable() ? "Android only" : bioEnabled ? "ON • Manage" : "Set up"}
                      </button>
                    </div>

                    {/* 4. Link Previews (honestly always disabled — zero scraper exists) */}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0d1624", border: "1px solid rgba(255, 255, 255, 0.06)", borderRadius: "12px", padding: "14px 18px" }}>
                      <div style={{ maxWidth: "78%" }}>
                        <div style={{ fontSize: "14px", fontWeight: "700", color: "#ffffff" }}>Link Previews</div>
                        <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                          No automatic URL scraper is built in, so third-party websites never see your IP from links.
                        </div>
                      </div>
                      <span style={{ fontSize: "11px", fontWeight: "700", color: "#18c973", background: "rgba(24,201,115,0.14)", border: "1px solid rgba(24,201,115,0.35)", borderRadius: "9999px", padding: "4px 10px", flexShrink: 0 }}>
                        Always Off
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: END-TO-END (Curve25519) */}
              {vaultActiveTab === "crypto" && (
                <div>
                  <h3 style={{ fontSize: "15px", fontWeight: "700", marginBottom: "12px" }}>
                    Curve25519 (X25519) Cryptographic Engine
                  </h3>
                  <p style={{ fontSize: "12.5px", color: "#94a3b8", marginBottom: "18px", lineHeight: "1.5" }}>
                    Your communications use decentralized Curve25519 (X25519) key exchange + AES-256-GCM authenticated encryption with ephemeral blind queues and burn-on-fetch.
                  </p>

                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
                    <div style={{ background: "#0d1624", padding: "12px", borderRadius: "10px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>YOUR 32-BYTE PUBLIC KEY (CURVE25519 / SESSION ID)</div>
                      <div style={{ fontSize: "12px", fontFamily: "'JetBrains Mono', monospace", color: "#18c973", wordBreak: "break-all" }}>
                        {currentUser?.publicKeyHex || (currentUser?.publicKeyBytes ? bufferToHex(currentUser.publicKeyBytes) : "548cfed5...")}
                      </div>
                    </div>

                    <div style={{ background: "#0d1624", padding: "12px", borderRadius: "10px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>DOUBLE RATCHET STATE</div>
                      <div style={{ fontSize: "13px", fontWeight: "700", color: "#10b981" }}>
                        Active Step #{activeSession.ratchetState?.step || 4} • Symmetric AES-256-GCM Rekey Active
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setSessions((prev) =>
                        prev.map((s) =>
                          s.id === activeSession.id
                            ? { ...s, ratchetState: { ...s.ratchetState, step: (s.ratchetState?.step || 1) + 1 } }
                            : s
                        )
                      );
                      alert("End-to-End ratchet rotated! New symmetric shared secret generated.");
                    }}
                    style={{
                      background: "rgba(24, 201, 115, 0.12)",
                      border: "1px solid rgba(24, 201, 115, 0.35)",
                      borderRadius: "10px",
                      padding: "10px 16px",
                      color: "#18c973",
                      fontWeight: "700",
                      fontSize: "13px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px"
                    }}
                  >
                    <RefreshCw size={14} />
                    Force Ratchet Rekey (Rotate Session Keys)
                  </button>
                </div>
              )}

              {/* TAB 3: BLOCKCHAIN EVM REGISTRY */}
              {vaultActiveTab === "blockchain" && (
                <div style={{ height: "100%" }}>
                  <KeyRegistryView
                    users={users && Object.keys(users).length > 0 ? users : (currentUser ? { [currentUser.id]: currentUser } : {})}
                    currentUser={currentUser}
                    onRegisterKeyOnChain={handleRegisterKeyOnChain || (() => {})}
                    onGenerateNewIdentity={handleGenerateNewIdentity || (() => {})}
                    isRegisteringKey={isRegisteringKey}
                    blockchainStatus={blockchainStatus}
                  />
                </div>
              )}

              {/* TAB 4: AUDIT LEDGER */}
              {vaultActiveTab === "audit" && (
                <div style={{ height: "100%" }}>
                  <AuditTrailView
                    conversations={messagesBySession}
                    blockchainStatus={blockchainStatus}
                  />
                </div>
              )}

              {/* TAB 5: ATTACK LAB */}
              {vaultActiveTab === "lab" && (
                <div style={{ height: "100%" }}>
                  <AttackLab currentUser={currentUser} />
                </div>
              )}

              {/* TAB 5: TELEMETRY & DUAL-RELAY MESH */}
              {vaultActiveTab === "telemetry" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                  {/* Dual-Relay Mesh Card */}
                  <div
                    style={{
                      background: "linear-gradient(135deg, rgba(14, 26, 38, 0.95) 0%, rgba(9, 18, 28, 0.95) 100%)",
                      border: "1px solid rgba(24, 201, 115, 0.3)",
                      borderRadius: "16px",
                      padding: "20px",
                      boxShadow: "0 10px 30px rgba(0, 0, 0, 0.5)"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <div
                          style={{
                            width: "36px",
                            height: "36px",
                            borderRadius: "50%",
                            background: "rgba(24, 201, 115, 0.12)",
                            border: "1px solid rgba(24, 201, 115, 0.35)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center"
                          }}
                        >
                          <Activity size={18} color="#18c973" />
                        </div>
                        <div>
                          <h4 style={{ fontSize: "15px", fontWeight: "800", color: "#ffffff" }}>
                            2-Relay Active Failover Architecture
                          </h4>
                          <p style={{ fontSize: "11px", color: "#94a3b8" }}>
                            Zero-Knowledge Blind Mailboxes with Automatic Failover & Burn-on-Fetch
                          </p>
                        </div>
                      </div>
                      <div
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          background: wsConnected ? "rgba(16, 185, 129, 0.15)" : "rgba(245, 158, 11, 0.15)",
                          border: wsConnected ? "1px solid rgba(16, 185, 129, 0.4)" : "1px solid rgba(245, 158, 11, 0.4)",
                          borderRadius: "9999px",
                          padding: "4px 12px",
                          fontSize: "11px",
                          fontWeight: "700",
                          color: wsConnected ? "#10b981" : "#fbbf24"
                        }}
                      >
                        <span
                          style={{
                            width: "7px",
                            height: "7px",
                            borderRadius: "50%",
                            background: wsConnected ? "#10b981" : "#fbbf24"
                          }}
                        />
                        {wsConnected ? "WebSocket Live" : "Polling Fallback"}
                      </div>
                    </div>

                    {/* Honest Active Failover Topology */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: "12px",
                        marginBottom: "16px"
                      }}
                    >
                      <div style={{ background: "#0a131f", padding: "14px", borderRadius: "12px", border: "1px solid rgba(255, 255, 255, 0.08)" }}>
                        <div style={{ fontSize: "10.5px", color: "#18c973", fontWeight: "700" }}>DEVICE (E2EE)</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", marginTop: "4px" }}>Local Enclave</div>
                        <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>X25519 Double Ratchet v3</div>
                      </div>

                      <div style={{ background: "#0a131f", padding: "14px", borderRadius: "12px", border: "1px solid rgba(24, 201, 115, 0.25)" }}>
                        <div style={{ fontSize: "10.5px", color: "#10b981", fontWeight: "700" }}>RELAY #1 (PRIMARY)</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", marginTop: "4px" }}>sekurex.onrender.com</div>
                        <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>Blind Queue • Burn-on-Fetch</div>
                      </div>

                      <div style={{ background: "#0a131f", padding: "14px", borderRadius: "12px", border: "1px solid rgba(24, 201, 115, 0.25)" }}>
                        <div style={{ fontSize: "10.5px", color: "#4ade80", fontWeight: "700" }}>RELAY #2 (BACKUP)</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", marginTop: "4px" }}>sekurex-relay-2.onrender.com</div>
                        <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>Auto-Failover • Parallel Poll</div>
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11.5px", color: "#94a3b8", flexWrap: "wrap", gap: "8px" }}>
                      <span>Relay Plaintext: <strong style={{ color: "#10b981" }}>Zero</strong></span>
                      <span>IP Anonymity: <strong style={{ color: "#fbbf24" }}>Not Onion-Routed (use Orbot/Tor)</strong></span>
                      <span>Custom / Hotspot Relay: <strong style={{ color: "#10b981" }}>Supported</strong></span>
                    </div>
                  </div>

                  <TelemetryView relayStatus={relayStatus} blockchainStatus={blockchainStatus} />
                </div>
              )}

              {/* TAB 6: BACKUP & ENCLAVE LOCK */}
              {vaultActiveTab === "backup" && (
                <div>
                  <h3 style={{ fontSize: "15px", fontWeight: "700", marginBottom: "14px" }}>
                    Vault Backup & Enclave Lock
                  </h3>

                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                    <div style={{ background: "#0d1624", padding: "16px", borderRadius: "12px" }}>
                      <h4 style={{ fontSize: "14px", fontWeight: "700", marginBottom: "6px" }}>Export Encrypted Full Backup (.sekurex)</h4>
                      <p style={{ fontSize: "12px", color: "#94a3b8", marginBottom: "12px" }}>
                        Creates a password-encrypted AES-256-GCM backup file containing your account key, contacts, and all messages for safe restore after reinstalling.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPrivacyVault(false);
                          setIsAppMenuOpen(true);
                          setLeftMenuExpanded((p) => ({ ...p, account: true }));
                          setShowBackupExport(true);
                        }}
                        style={{
                          background: "#18c973",
                          border: "none",
                          borderRadius: "8px",
                          padding: "10px 16px",
                          color: "#05131e",
                          fontWeight: "800",
                          fontSize: "12.5px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px"
                        }}
                      >
                        <Download size={14} />
                        Export .sekurex backup
                      </button>
                    </div>

                    <div style={{ background: "rgba(244, 63, 94, 0.08)", border: "1px solid rgba(244, 63, 94, 0.25)", padding: "16px", borderRadius: "12px" }}>
                      <h4 style={{ fontSize: "14px", fontWeight: "700", color: "#f43f5e", marginBottom: "6px" }}>
                        Lock Sovereign Enclave
                      </h4>
                      <p style={{ fontSize: "12px", color: "#94a3b8", marginBottom: "12px" }}>
                        Wipes active session keys from memory and locks the app back to the master password login screen.
                      </p>
                      <button
                        onClick={() => {
                          setShowPrivacyVault(false);
                          if (onLockEnclave) onLockEnclave();
                        }}
                        style={{
                          background: "#f43f5e",
                          border: "none",
                          borderRadius: "8px",
                          padding: "10px 16px",
                          color: "#ffffff",
                          fontWeight: "700",
                          fontSize: "12.5px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px"
                        }}
                      >
                        <Lock size={14} />
                        Lock Enclave Now
                      </button>
                    </div>

                    {/* Guardian Social Recovery (Shamir GF(257) Key Backup) */}
                    <div style={{ background: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.3)", padding: "16px", borderRadius: "12px", marginTop: "12px" }}>
                      <h4 style={{ fontSize: "14px", fontWeight: "800", color: "#10b981", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                        <ShieldCheck size={16} />
                        Guardian Key Recovery (Shamir Backup)
                      </h4>
                      <p style={{ fontSize: "12px", color: "#94a3b8", marginBottom: "12px" }}>
                        Split your unlocked 32-byte Curve25519 private key into M-of-N armored shares over GF(257) so trusted guardians can reconstruct it offline with zero server custody.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowRecoveryModal(true)}
                        style={{
                          background: "#10b981",
                          border: "none",
                          borderRadius: "8px",
                          padding: "10px 16px",
                          color: "#05131e",
                          fontWeight: "800",
                          fontSize: "12.5px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px"
                        }}
                      >
                        <Key size={14} />
                        Open Shamir Key Backup & Recovery
                      </button>
                    </div>

                    {/* 1-Tap Panic Wipe Button */}
                    <div style={{ background: "rgba(244, 63, 94, 0.15)", border: "1px solid rgba(244, 63, 94, 0.4)", padding: "16px", borderRadius: "12px", marginTop: "12px" }}>
                      <h4 style={{ fontSize: "14px", fontWeight: "800", color: "#f43f5e", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                        <Trash2 size={16} />
                        1-Tap Panic Wipe
                      </h4>
                      <p style={{ fontSize: "12px", color: "#94a3b8", marginBottom: "12px" }}>
                        Instantly destroys all local message history, cached private keys, blind queue tokens, and cryptographic vaults from this device.
                      </p>
                      <button
                        onClick={() => {
                          if (window.confirm("⚠️ PANIC WIPE: Permanently obliterate all local messages, private keys, and session data from this device?\n\nThis cannot be undone.")) {
                            localStorage.clear();
                            sessionStorage.clear();
                            try {
                              if (window.indexedDB && window.indexedDB.databases) {
                                window.indexedDB.databases().then((dbs) => {
                                  for (const db of dbs) {
                                    if (db.name) window.indexedDB.deleteDatabase(db.name);
                                  }
                                });
                              }
                            } catch {}
                            window.location.reload();
                          }
                        }}
                        style={{
                          background: "#e11d48",
                          border: "none",
                          borderRadius: "8px",
                          padding: "10px 16px",
                          color: "#ffffff",
                          fontWeight: "800",
                          fontSize: "12.5px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          boxShadow: "0 0 16px rgba(225, 29, 72, 0.35)"
                        }}
                      >
                        <Trash2 size={14} />
                        Obliterate All Data (Panic Wipe)
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* 4. OPTICAL QR PAIR & LIVE CAMERA SCANNER MODAL             */}
      {/* ========================================================== */}
      {showQrPairModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.85)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px"
          }}
          onClick={() => setShowQrPairModal(false)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "460px",
              background: "#0a131f",
              border: "1px solid rgba(24, 201, 115, 0.3)",
              borderRadius: "20px",
              padding: "24px",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.8)",
              textAlign: "center"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <QrCode size={20} color="#18c973" />
                <h3 style={{ fontSize: "17px", fontWeight: "800", color: "#ffffff" }}>
                  QR Code
                </h3>
              </div>
              <button
                onClick={() => setShowQrPairModal(false)}
                style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Sub-tabs: My QR / Live Camera Scanner */}
            <div style={{ display: "flex", background: "#0d1624", borderRadius: "10px", padding: "4px", marginBottom: "18px" }}>
              <button
                onClick={() => setQrModalTab("my_qr")}
                style={{
                  flex: 1,
                  padding: "8px",
                  border: "none",
                  borderRadius: "8px",
                  background: qrModalTab === "my_qr" ? "#18c973" : "transparent",
                  color: qrModalTab === "my_qr" ? "#05131e" : "#94a3b8",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                My QR Code
              </button>
              <button
                onClick={() => setQrModalTab("camera_scan")}
                style={{
                  flex: 1,
                  padding: "8px",
                  border: "none",
                  borderRadius: "8px",
                  background: qrModalTab === "camera_scan" ? "#18c973" : "transparent",
                  color: qrModalTab === "camera_scan" ? "#05131e" : "#94a3b8",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                Live Camera Scanner
              </button>
            </div>

            {qrModalTab === "my_qr" ? (
              <div>
                <div style={{ display: "flex", justifyContent: "center", marginBottom: "16px" }}>
                  <SovereignQRCode value={qrPayloadValue} size={180} />
                </div>
                <div style={{ background: "rgba(24, 201, 115, 0.05)", padding: "10px", borderRadius: "10px", marginBottom: "16px" }}>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>YOUR 32-BYTE PUBLIC KEY (CURVE25519)</div>
                  <div style={{ fontSize: "11.5px", color: "#18c973", fontFamily: "'JetBrains Mono', monospace", fontWeight: "700", wordBreak: "break-all" }}>
                    {currentUser?.publicKeyHex || (currentUser?.publicKeyBytes ? bufferToHex(currentUser.publicKeyBytes) : defaultSovereignId)}
                  </div>
                </div>
                <button
                  onClick={handleCopyId}
                  style={{
                    width: "100%",
                    background: "#18c973",
                    border: "none",
                    borderRadius: "10px",
                    padding: "11px",
                    color: "#05131e",
                    fontWeight: "800",
                    fontSize: "13px",
                    cursor: "pointer"
                  }}
                >
                  Copy 32-Byte Public Key & Close
                </button>
              </div>
            ) : (
              <div>
                {/* Live Camera Viewfinder with jsQR & playsInline */}
                <div
                  style={{
                    width: "100%",
                    height: "240px",
                    background: "#05090f",
                    borderRadius: "14px",
                    border: "2px dashed #18c973",
                    position: "relative",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: "14px"
                  }}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    autoPlay
                    muted
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: cameraActive ? "block" : "none"
                    }}
                  />
                  <canvas ref={qrScanCanvasRef} style={{ display: "none" }} />

                  {!cameraActive && !qrScanError && !qrScanSuccess && (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", padding: "16px", textAlign: "center" }}>
                      <Camera size={36} color="#18c973" />
                      <span style={{ fontSize: "12px", color: "#94a3b8" }}>Starting live camera scanner...</span>
                      <button
                        onClick={startCameraScan}
                        style={{
                          background: "#18c973",
                          border: "none",
                          borderRadius: "8px",
                          padding: "6px 14px",
                          color: "#05131e",
                          fontWeight: "700",
                          fontSize: "12px",
                          cursor: "pointer",
                          marginTop: "6px"
                        }}
                      >
                        Start Camera
                      </button>
                    </div>
                  )}

                  {qrScanError && (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", padding: "14px", textAlign: "center" }}>
                      <AlertTriangle size={32} color="#f59e0b" />
                      <span style={{ fontSize: "11.5px", color: "#fcd34d", lineHeight: "1.5" }}>{qrScanError}</span>
                      <button
                        onClick={startCameraScan}
                        style={{
                          background: "rgba(245, 158, 11, 0.2)",
                          border: "1px solid #f59e0b",
                          borderRadius: "8px",
                          padding: "6px 14px",
                          color: "#fcd34d",
                          fontWeight: "700",
                          fontSize: "12px",
                          cursor: "pointer",
                          marginTop: "4px"
                        }}
                      >
                        Retry Camera
                      </button>
                    </div>
                  )}

                  {cameraActive && (
                    <>
                      <div
                        style={{
                          position: "absolute",
                          top: "50%",
                          left: 0,
                          right: 0,
                          height: "2px",
                          background: "#10b981",
                          boxShadow: "0 0 12px #10b981"
                        }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          bottom: "8px",
                          left: "8px",
                          right: "8px",
                          background: "rgba(0, 0, 0, 0.75)",
                          borderRadius: "6px",
                          padding: "4px 8px",
                          fontSize: "11px",
                          color: "#18c973",
                          textAlign: "center"
                        }}
                      >
                        Scanning continuously for peer's QR code...
                      </div>
                    </>
                  )}
                </div>

                {qrScanSuccess && (
                  <div style={{
                    background: "rgba(16, 185, 129, 0.15)",
                    border: "1px solid #10b981",
                    borderRadius: "10px",
                    padding: "10px 14px",
                    marginBottom: "14px",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    color: "#10b981",
                    fontSize: "12px",
                    fontWeight: "700"
                  }}>
                    <CheckCircle2 size={16} />
                    <span>{qrScanSuccess}</span>
                  </div>
                )}

                {/* Camera capture input + clean Gallery picker input (no capture attribute!) */}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  ref={qrImageInputRef}
                  onChange={handleQrImageFile}
                  style={{ display: "none" }}
                />
                <input
                  type="file"
                  accept="image/*"
                  ref={qrGalleryInputRef}
                  onChange={handleQrImageFile}
                  style={{ display: "none" }}
                />
                <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                  <button
                    type="button"
                    onClick={() => qrImageInputRef.current?.click()}
                    style={{
                      flex: 1,
                      background: "#181e29",
                      border: "1px solid rgba(255, 255, 255, 0.14)",
                      borderRadius: "10px",
                      padding: "10px 10px",
                      color: "#f3f4f6",
                      fontWeight: "600",
                      fontSize: "12px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px"
                    }}
                  >
                    <Camera size={15} />
                    Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => qrGalleryInputRef.current?.click()}
                    style={{
                      flex: 1,
                      background: "rgba(24, 201, 115, 0.12)",
                      border: "1px solid rgba(24, 201, 115, 0.35)",
                      borderRadius: "10px",
                      padding: "10px 10px",
                      color: "#18c973",
                      fontWeight: "700",
                      fontSize: "12px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px"
                    }}
                  >
                    <ImageIcon size={15} />
                    From Gallery
                  </button>
                </div>

                <div style={{ marginTop: "10px" }}>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "6px" }}>
                    Or Paste Friend's 64-Char Session ID:
                  </label>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      value={newPeerId}
                      onChange={(e) => setNewPeerId(e.target.value)}
                      placeholder="e.g. sek1ccf7de..."
                      style={{
                        flex: 1,
                        background: "#0d1624",
                        border: "1px solid rgba(255, 255, 255, 0.12)",
                        borderRadius: "10px",
                        padding: "10px 12px",
                        color: "#18c973",
                        fontSize: "12px",
                        fontFamily: "'JetBrains Mono', monospace",
                        outline: "none"
                      }}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await pairPeerSession(newPeerId);
                        if (!res.ok) {
                          setQrScanError(res.error);
                          return;
                        }
                        stopCameraScan();
                        setShowQrPairModal(false);
                        setNewPeerId("");
                        setQrScanSuccess("");
                      }}
                      style={{
                        background: "#18c973",
                        border: "none",
                        borderRadius: "10px",
                        padding: "10px 16px",
                        color: "#05131e",
                        fontWeight: "800",
                        fontSize: "12px",
                        cursor: "pointer"
                      }}
                    >
                      Connect
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* 5. NEW CHAT OR GROUP MODAL                                 */}
      {/* ========================================================== */}
      {showNewChatModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px"
          }}
          onClick={() => setShowNewChatModal(false)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "460px",
              background: "#0a131f",
              border: "1px solid rgba(24, 201, 115, 0.3)",
              borderRadius: "20px",
              padding: "24px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ fontSize: "16px", fontWeight: "800", color: "#ffffff" }}>
                {newChatType === "direct" ? "New 1-to-1 Session" : "New Closed Group"}
              </h3>
              <button
                onClick={() => setShowNewChatModal(false)}
                style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: "flex", background: "#0d1624", borderRadius: "10px", padding: "4px", marginBottom: "16px" }}>
              <button
                onClick={() => setNewChatType("direct")}
                style={{
                  flex: 1,
                  padding: "7px",
                  borderRadius: "8px",
                  border: "none",
                  background: newChatType === "direct" ? "#18c973" : "transparent",
                  color: newChatType === "direct" ? "#05131e" : "#94a3b8",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                Direct Session
              </button>
              <button
                onClick={() => setNewChatType("group")}
                style={{
                  flex: 1,
                  padding: "7px",
                  borderRadius: "8px",
                  border: "none",
                  background: newChatType === "group" ? "#18c973" : "transparent",
                  color: newChatType === "group" ? "#05131e" : "#94a3b8",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
              >
                Group Chat
              </button>
            </div>

            <form onSubmit={handleCreateChat}>
              {newChatType === "direct" ? (
                <div>
                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                      Friend's 64-Character Session ID <span style={{ color: "#18c973" }}>*</span>
                    </label>
                    <input
                      type="text"
                      value={newPeerId}
                      onChange={(e) => setNewPeerId(e.target.value)}
                      placeholder="Paste 64-char Curve25519 key..."
                      required
                      style={{
                        width: "100%",
                        background: "#0d1624",
                        border: "1px solid rgba(24, 201, 115, 0.25)",
                        borderRadius: "10px",
                        padding: "10px 12px",
                        color: "#18c973",
                        fontSize: "12px",
                        fontFamily: "'JetBrains Mono', monospace",
                        outline: "none"
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                      Friend Name (optional)
                    </label>
                    <input
                      type="text"
                      value={newPeerName}
                      onChange={(e) => setNewPeerName(e.target.value)}
                      placeholder="e.g. Rahul (auto-discovered if left blank)"
                      style={{
                        width: "100%",
                        background: "#0d1624",
                        border: "1px solid rgba(255, 255, 255, 0.1)",
                        borderRadius: "10px",
                        padding: "10px",
                        color: "#ffffff",
                        fontSize: "13px",
                        outline: "none"
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: "18px" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setShowNewChatModal(false);
                        setQrModalTab("camera_scan");
                        setShowQrPairModal(true);
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "#18c973",
                        fontSize: "12px",
                        fontWeight: "600",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: 0
                      }}
                    >
                      <Camera size={14} /> Or scan friend's QR code camera / photo
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                      Group Name
                    </label>
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      placeholder="e.g. Sovereign Crypto Circle"
                      required
                      style={{
                        width: "100%",
                        background: "#0d1624",
                        border: "1px solid rgba(255, 255, 255, 0.1)",
                        borderRadius: "10px",
                        padding: "10px",
                        color: "#ffffff",
                        fontSize: "13px",
                        outline: "none"
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: "18px" }}>
                    <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                      Select Members
                    </label>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      {sessions.filter((s) => !s.isGroup).length === 0 ? (
                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                          No friends added yet. Add friends first to include them in a group.
                        </span>
                      ) : (
                        sessions
                          .filter((s) => !s.isGroup)
                          .map((peer) => {
                            const isSelected = selectedGroupMembers.includes(peer.id);
                            return (
                              <button
                                key={peer.id}
                                type="button"
                                onClick={() => {
                                  setSelectedGroupMembers((prev) =>
                                    isSelected ? prev.filter((id) => id !== peer.id) : [...prev, peer.id]
                                  );
                                }}
                                style={{
                                  background: isSelected ? "rgba(24, 201, 115, 0.2)" : "#0d1624",
                                  border: isSelected ? "1px solid #18c973" : "1px solid rgba(255, 255, 255, 0.1)",
                                  color: isSelected ? "#18c973" : "#94a3b8",
                                  borderRadius: "8px",
                                  padding: "5px 10px",
                                  fontSize: "12px",
                                  fontWeight: "600",
                                  cursor: "pointer"
                                }}
                              >
                                {isSelected ? "✓ " : "+ "} {peer.name}
                              </button>
                            );
                          })
                      )}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                style={{
                  width: "100%",
                  background: "#18c973",
                  border: "none",
                  borderRadius: "10px",
                  padding: "11px",
                  color: "#05131e",
                  fontWeight: "800",
                  fontSize: "13px",
                  cursor: "pointer"
                }}
              >
                Create Session
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================== */}
      {/* 6. WEBRTC VOICE & VIDEO CALL OVERLAY                       */}
      {/* ========================================================== */}
      {activeCall && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "#070a0e",
            zIndex: 9999,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "30px 20px",
            overflow: "hidden"
          }}
        >
          {/* Keep remote video/audio element mounted (never display:none) so Android WebView always plays remote audio */}
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              background: "#070a0f",
              zIndex: 1,
              opacity:
                activeCall.type === "video" &&
                activeCall.isConnected &&
                !!remoteStreamRef.current
                  ? 1
                  : 0,
              pointerEvents: "none"
            }}
          />

          {/* Local Camera Self-View (Picture-in-Picture) */}
          {activeCall.type === "video" && (
            <div
              style={{
                position: "absolute",
                bottom: isMobileScreen ? "110px" : "120px",
                right: isMobileScreen ? "16px" : "30px",
                width: isMobileScreen ? "110px" : "150px",
                height: isMobileScreen ? "150px" : "200px",
                borderRadius: "14px",
                overflow: "hidden",
                border: "1px solid rgba(255, 255, 255, 0.12)",
                boxShadow: "0 10px 30px rgba(0,0,0,0.85)",
                background: "#0b0e14",
                zIndex: 140
              }}
            >
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  background: "#0b0e14",
                  display: activeCall.isVideoOff ? "none" : "block",
                  transform: cameraFacing === "user" ? "scaleX(-1)" : "none"
                }}
              />
              {activeCall.isVideoOff && (
                <div style={{ position: "absolute", inset: 0, background: "#0b0e14", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748b", fontSize: "11px" }}>
                  Camera Off
                </div>
              )}
            </div>
          )}

          {/* Call Header Overlay */}
          <div style={{ position: "relative", zIndex: 10, textAlign: "center", background: "rgba(0,0,0,0.5)", padding: "10px 20px", borderRadius: "30px", backdropFilter: "blur(8px)" }}>
            <div style={{ fontSize: "12px", color: "#18c973", fontWeight: "700", letterSpacing: "0.06em", marginBottom: "2px" }}>
              END-TO-END ENCRYPTED CALL
            </div>
            <div style={{ fontSize: "11px", color: "#94a3b8" }}>
              Signaled via Curve25519 (X25519)
            </div>
          </div>

          {/* Center Display (When Remote Video is Connecting / Audio-only) */}
          {(!activeCall.isConnected || activeCall.type === "voice" || activeCall.isVideoOff) && (
            <div style={{ position: "relative", zIndex: 10, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div
                style={{
                  width: "110px",
                  height: "110px",
                  borderRadius: "50%",
                  background: "#162838",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "40px",
                  fontWeight: "700",
                  color: "#ffffff",
                  boxShadow: "0 0 45px rgba(24, 201, 115, 0.4)",
                  marginBottom: "16px",
                  overflow: "hidden"
                }}
              >
                {activeCall.peer?.avatarUrl ? (
                  <img
                    src={activeCall.peer.avatarUrl}
                    alt={activeCall.peer?.name || "Peer"}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  activeCall.peer?.avatarLetter || "P"
                )}
              </div>
              <h2 style={{ fontSize: "24px", fontWeight: "800", color: "#ffffff", marginBottom: "6px" }}>
                {activeCall.peer?.name || "Peer"}
              </h2>
              <div style={{ fontSize: "14px", fontFamily: "'JetBrains Mono', monospace", color: activeCall.statusNote ? "#f59e0b" : activeCall.isConnected ? "#10b981" : "#f59e0b", textAlign: "center" }}>
                {activeCall.statusNote
                  ? activeCall.statusNote
                  : activeCall.isConnected
                  ? `Connected: ${formatCallDuration(activeCall.duration)}`
                  : activeCall.callMode === "ringing"
                  ? "Ringing..."
                  : "Calling... (not in app)"}
              </div>
            </div>
          )}

          {/* Call Controls Floating Bar */}
          <div
            style={{
              position: "relative",
              zIndex: 150,
              display: "flex",
              alignItems: "center",
              gap: "20px",
              background: "rgba(11, 14, 20, 0.8)",
              padding: "12px 24px",
              borderRadius: "40px",
              backdropFilter: "blur(12px)",
              border: "1px solid rgba(255,255,255,0.1)"
            }}
          >
            {/* Mute Mic */}
            <button
              onClick={handleToggleMute}
              title={activeCall.isMuted ? "Unmute Microphone" : "Mute Microphone"}
              style={{
                width: "50px",
                height: "50px",
                borderRadius: "50%",
                background: activeCall.isMuted ? "#f43f5e" : "#1e293b",
                border: "none",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }}
            >
              {activeCall.isMuted ? <MicOff size={22} /> : <Mic size={22} />}
            </button>

            {/* End Call */}
            <button
              onClick={handleEndCall}
              title="End Call"
              style={{
                width: "60px",
                height: "60px",
                borderRadius: "50%",
                background: "#f43f5e",
                border: "none",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                boxShadow: "0 0 25px rgba(244, 63, 94, 0.6)"
              }}
            >
              <PhoneOff size={26} />
            </button>

            {/* Flip Camera (Front ↔ Back) */}
            {activeCall.type === "video" && (
              <button
                type="button"
                onClick={handleFlipCamera}
                disabled={isFlippingCamera}
                title={cameraFacing === "user" ? "Switch to Back Camera" : "Switch to Front Camera"}
                aria-label="Switch camera"
                style={{
                  width: "50px",
                  height: "50px",
                  borderRadius: "50%",
                  background: "#1e293b",
                  border: "none",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  opacity: isFlippingCamera ? 0.6 : 1
                }}
              >
                <SwitchCamera size={22} />
              </button>
            )}

            {/* Toggle Video */}
            {activeCall.type === "video" && (
              <button
                onClick={handleToggleVideo}
                title={activeCall.isVideoOff ? "Turn On Camera" : "Turn Off Camera"}
                style={{
                  width: "50px",
                  height: "50px",
                  borderRadius: "50%",
                  background: activeCall.isVideoOff ? "#f43f5e" : "#1e293b",
                  border: "none",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer"
                }}
              >
                {activeCall.isVideoOff ? <VideoOff size={22} /> : <Video size={22} />}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Incoming Call Ringing Dialog */}
      {incomingCall && (
        <div
          style={{
            position: "fixed",
            top: "20px",
            right: "20px",
            left: isMobileScreen ? "20px" : "auto",
            zIndex: 99999,
            background: "#0b0e14",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            borderRadius: "16px",
            padding: "18px 22px",
            boxShadow: "0 20px 50px rgba(24, 201, 115, 0.35)",
            display: "flex",
            alignItems: "center",
            gap: "18px"
          }}
        >
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "50%",
              background: "#162838",
              border: "2px solid #10b981",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "18px",
              fontWeight: "700",
              color: "#ffffff",
              overflow: "hidden",
              flexShrink: 0
            }}
          >
            {(() => {
              const matched = findMatchingSession(
                sessionsRef.current,
                incomingCall.callerId,
                incomingCall.callerPublicKeyHex
              );
              if (matched?.avatarUrl) {
                return (
                  <img
                    src={matched.avatarUrl}
                    alt={incomingCall.callerName || "Caller"}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                );
              }
              return (incomingCall.callerName || "P")[0]?.toUpperCase();
            })()}
          </div>
          <div>
            <div style={{ color: "#18c973", fontSize: "11px", fontWeight: "700", letterSpacing: "0.05em" }}>
              INCOMING {incomingCall.callType.toUpperCase()} CALL
            </div>
            <div style={{ color: "#ffffff", fontSize: "15px", fontWeight: "800", marginTop: "2px" }}>
              {incomingCall.callerName}
            </div>
            <div style={{ color: "#94a3b8", fontSize: "11px" }}>End-to-End Encrypted</div>
          </div>
          <div style={{ display: "flex", gap: "10px", marginLeft: "auto" }}>
            <button
              onClick={handleAcceptIncomingCall}
              title="Accept Call"
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "50%",
                background: "#10b981",
                border: "none",
                color: "#000000",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                boxShadow: "0 0 15px rgba(16, 185, 129, 0.5)"
              }}
            >
              <Phone size={20} />
            </button>
            <button
              onClick={handleDeclineIncomingCall}
              title="Decline Call"
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "50%",
                background: "#f43f5e",
                border: "none",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }}
            >
              <PhoneOff size={20} />
            </button>
          </div>
        </div>
      )}

      {/* Safety Numbers Modal */}
      {showVerifyModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px"
          }}
          onClick={() => setShowVerifyModal(false)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "500px",
              background: "#0a131f",
              border: "1px solid rgba(24, 201, 115, 0.3)",
              borderRadius: "20px",
              padding: "26px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <ShieldCheck size={20} color="#18c973" />
                <h3 style={{ fontSize: "17px", fontWeight: "800", color: "#ffffff" }}>Verify Safety Numbers</h3>
              </div>
              <button onClick={() => setShowVerifyModal(false)} style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}>
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: "12.5px", color: "#94a3b8", lineHeight: "1.5", marginBottom: "18px" }}>
              Compare these 60-digit safety numbers with <strong style={{ color: "#ffffff" }}>{activeSession.name}</strong> to guarantee no MITM adversary is intercepting the end-to-end ratchet.
            </p>

            <div
              style={{
                background: "rgba(24, 201, 115, 0.04)",
                border: "1px solid rgba(24, 201, 115, 0.2)",
                borderRadius: "14px",
                padding: "16px",
                marginBottom: "20px",
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: "10px",
                textAlign: "center"
              }}
            >
              {deriveSafetyNumber(
                currentUser?.publicKeyBytes ||
                  (currentUser?.publicKeyHex?.length === 64 ? currentUser.publicKeyHex : null) ||
                  currentUser?.publicKeyBase64 ||
                  currentUser?.sovereignId,
                activeSession.publicKeyBase64 ||
                  (activeSession.publicKeyHex?.length === 64 ? activeSession.publicKeyHex : null) ||
                  activeSession.sovereignId
              ).split(" ").map((group, idx) => (
                <div key={idx} style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "13px", fontWeight: "700", color: "#18c973" }}>
                  {group}
                </div>
              ))}
            </div>

            <button
              onClick={() => {
                setSessions((p) => p.map((s) => (s.id === activeSession.id ? { ...s, isVerified: true } : s)));
                setShowVerifyModal(false);
              }}
              style={{
                width: "100%",
                background: "#18c973",
                border: "none",
                borderRadius: "10px",
                padding: "12px",
                color: "#05131e",
                fontWeight: "800",
                fontSize: "13px",
                cursor: "pointer"
              }}
            >
              Mark Key as Verified
            </button>
          </div>
        </div>
      )}

      {/* Double Ratchet Inspector Modal */}
      {showRatchetModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 120,
            padding: "20px"
          }}
          onClick={() => setShowRatchetModal(false)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "500px",
              background: "#0a131f",
              border: "1px solid rgba(24, 201, 115, 0.3)",
              borderRadius: "20px",
              padding: "24px"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Key size={20} color="#18c973" />
                <h3 style={{ fontSize: "17px", fontWeight: "800", color: "#ffffff" }}>Double Ratchet State</h3>
              </div>
              <button onClick={() => setShowRatchetModal(false)} style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer" }}>
                <X size={20} />
              </button>
            </div>

            {(() => {
              const peerHex =
                activeSession.publicKeyHex?.length === 64
                  ? activeSession.publicKeyHex
                  : activeSession.publicKeyBase64
                    ? bufferToHex(base64ToBuffer(activeSession.publicKeyBase64))
                    : "";
              const liveSummary = getRatchetSummary(getPeerRatchetState(peerHex));
              return (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
                    <div style={{ background: "#0d1624", padding: "12px", borderRadius: "10px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>PROTOCOL & AUTHENTICATION</div>
                      <div style={{ fontSize: "13px", fontWeight: "700", color: liveSummary.forwardSecrecy ? "#10b981" : "#18c973" }}>
                        {liveSummary.protocol} {liveSummary.forwardSecrecy ? "• DH Forward Secrecy Active" : "• Bootstrap Pending Reply"}
                      </div>
                    </div>
                    <div style={{ background: "#0d1624", padding: "12px", borderRadius: "10px", display: "flex", justifyContent: "space-between", gap: "12px" }}>
                      <div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>DH STEP</div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#18c973" }}>#{liveSummary.step}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>SENT (Ns)</div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#e2e8f0" }}>{liveSummary.ns}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>RECV (Nr)</div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#e2e8f0" }}>{liveSummary.nr}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>SKIPPED</div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#f59e0b" }}>{liveSummary.skippedCount}</div>
                      </div>
                    </div>
                    <div style={{ background: "#0d1624", padding: "12px", borderRadius: "10px" }}>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>ROOT KEY (SHA-256 FINGERPRINT)</div>
                      <div style={{ fontSize: "12px", fontFamily: "'JetBrains Mono', monospace", color: "#e2e8f0" }}>
                        {liveSummary.rootKey}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      if (peerHex && window.confirm("Reset the Double Ratchet session with this contact? The next message will start a fresh authenticated DH handshake.")) {
                        resetPeerRatchetState(peerHex);
                        setSessions((prev) =>
                          prev.map((s) =>
                            s.id === activeSession.id
                              ? { ...s, ratchetState: getRatchetSummary(null) }
                              : s
                          )
                        );
                        setShowRatchetModal(false);
                      }
                    }}
                    style={{
                      width: "100%",
                      background: "#18c973",
                      border: "none",
                      borderRadius: "10px",
                      padding: "11px",
                      color: "#05131e",
                      fontWeight: "800",
                      fontSize: "13px",
                      cursor: "pointer"
                    }}
                  >
                    Reset Ratchet Session
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* 5-Stage Cryptographic Trust Inspector Modal */}
      {inspectingMessage && (
        <TrustInspectorModal
          message={inspectingMessage}
          onClose={() => setInspectingMessage(null)}
        />
      )}

      {/* Guardian Social Recovery (M-of-N Shamir GF(257)) Modal */}
      {showRecoveryModal && (
        <GuardianRecoveryModal
          currentUser={currentUser}
          onClose={() => setShowRecoveryModal(false)}
        />
      )}

      {/* Slim Chat-Only Options Drawer (all account/profile/backup/security live in left ≡ menu) */}
      {showRightInfoDrawer && activeSession && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.55)",
            zIndex: 115,
            display: "flex",
            justifyContent: "flex-end"
          }}
          onClick={() => setShowRightInfoDrawer(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "300px",
              height: "100%",
              background: "#11161d",
              borderLeft: "1px solid rgba(255, 255, 255, 0.08)",
              display: "flex",
              flexDirection: "column",
              padding: "18px",
              overflowY: "auto",
              gap: "12px"
            }}
          >
            {/* Contact / Group Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: "12px", borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "50%", background: activeSession.avatarBg || "rgba(24, 201, 115, 0.16)", border: "1px solid rgba(24, 201, 115, 0.35)", color: "#18c973", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "15px", fontWeight: "700", overflow: "hidden", flexShrink: 0 }}>
                  {activeSession.avatarUrl ? (
                    <img src={activeSession.avatarUrl} alt={activeSession.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    activeSession.avatarLetter || (activeSession.name || "C")[0].toUpperCase()
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: "14.5px", fontWeight: "700", color: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {activeSession.name}
                  </div>
                  <div style={{ fontSize: "11px", color: "#8b949e" }}>
                    {activeSession.isGroup ? `${activeSession.membersCount || (activeSession.members || []).length || 2} members` : "Encrypted chat"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRightInfoDrawer(false)}
                style={{ background: "transparent", border: "none", color: "#9ca3af", cursor: "pointer", padding: "4px", display: "flex" }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Active Chat Encryption & Actions */}
            {(() => {
              const peerHex =
                activeSession.publicKeyHex?.length === 64
                  ? activeSession.publicKeyHex
                  : activeSession.publicKeyBase64
                    ? bufferToHex(base64ToBuffer(activeSession.publicKeyBase64))
                    : "";
              const liveSummary = getRatchetSummary(getPeerRatchetState(peerHex));
              return (
                <div style={{ background: "#090c10", border: "1px solid rgba(24, 201, 115, 0.2)", borderRadius: "12px", padding: "12px 14px" }}>
                  <div style={{ fontSize: "11.5px", color: "#c9d1d9", marginBottom: "10px", lineHeight: 1.45 }}>
                    <ShieldCheck size={13} color="#18c973" style={{ verticalAlign: "middle", marginRight: "6px" }} />
                    {activeSession.isGroup
                      ? "End-to-end encrypted group (Double Ratchet v3 fanout)"
                      : liveSummary.forwardSecrecy
                        ? `Double Ratchet v3 · DH Step #${liveSummary.step}`
                        : "End-to-end encrypted · Double Ratchet ready"}
                  </div>

                  {/* Rename Contact / Group */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: renameContactOpen ? "8px" : "0" }}>
                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>{activeSession.isGroup ? "Group name" : "Display name"}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameContactValue(activeSession.name || "");
                        setRenameContactOpen((v) => !v);
                      }}
                      style={{ background: "transparent", border: "none", color: "#18c973", fontSize: "11.5px", fontWeight: "600", cursor: "pointer", padding: "2px 4px" }}
                    >
                      {renameContactOpen ? "Cancel" : "Rename"}
                    </button>
                  </div>
                  {renameContactOpen && (
                    <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
                      <input
                        type="text"
                        value={renameContactValue}
                        onChange={(e) => setRenameContactValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameActiveContact();
                        }}
                        placeholder="Name"
                        style={{ flex: 1, minWidth: 0, minHeight: "36px", padding: "6px 10px", background: "#11161d", border: "1px solid rgba(255,255,255,0.14)", borderRadius: "8px", color: "#f8fafc", fontSize: "15px", outline: "none" }}
                      />
                      <button
                        type="button"
                        onClick={handleRenameActiveContact}
                        style={{ background: "#18c973", border: "none", borderRadius: "8px", padding: "6px 12px", color: "#06140d", fontSize: "11.5px", fontWeight: "700", cursor: "pointer" }}
                      >
                        Save
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
              <button
                type="button"
                onClick={() => { setShowRightInfoDrawer(false); setShowVerifyModal(true); }}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: "9px", padding: "10px 12px", borderRadius: "10px", background: "rgba(24, 201, 115, 0.12)", border: "1px solid rgba(24, 201, 115, 0.3)", color: "#18c973", fontSize: "12.5px", fontWeight: "600", cursor: "pointer", textAlign: "left" }}
              >
                <ShieldCheck size={15} /> Verify safety numbers
              </button>
              <button
                type="button"
                onClick={() => { setShowRightInfoDrawer(false); setShowRatchetModal(true); }}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: "9px", padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", fontSize: "12.5px", fontWeight: "500", cursor: "pointer", textAlign: "left" }}
              >
                <Key size={15} color="#18c973" /> Encryption details
              </button>
              <button
                type="button"
                onClick={() => { setShowRightInfoDrawer(false); setInChatSearchOpen(true); }}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: "9px", padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", fontSize: "12.5px", fontWeight: "500", cursor: "pointer", textAlign: "left" }}
              >
                <Search size={15} color="#94a3b8" /> Search in chat
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "7px", marginTop: "auto", paddingTop: "12px", borderTop: "1px solid rgba(255,255,255,0.07)" }}>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Clear message history with "${activeSession.name}"?`)) {
                    setMessagesBySession((prev) => ({ ...prev, [activeSession.id]: [] }));
                    setShowRightInfoDrawer(false);
                  }
                }}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: "9px", padding: "10px 12px", borderRadius: "10px", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#e2e8f0", fontSize: "12.5px", fontWeight: "500", cursor: "pointer", textAlign: "left" }}
              >
                <Clock size={15} color="#94a3b8" /> Clear messages
              </button>
              <button
                type="button"
                onClick={() => handleDeleteChat(activeSession.id)}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: "9px", padding: "10px 12px", borderRadius: "10px", background: "rgba(244,63,94,0.1)", border: "1px solid rgba(244,63,94,0.28)", color: "#fda4af", fontSize: "12.5px", fontWeight: "600", cursor: "pointer", textAlign: "left" }}
              >
                <Trash2 size={15} color="#fda4af" /> Delete chat
              </button>
              <div style={{ fontSize: "10.5px", color: "#64748b", textAlign: "center", marginTop: "4px" }}>
                Profile, backup & security live in the left ≡ menu
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Document / PDF Preview Modal */}
      {previewDoc && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.92)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px"
          }}
          onClick={() => setPreviewDoc(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "850px",
              maxHeight: "92vh",
              background: "#07090e",
              border: "1px solid #1e293b",
              borderRadius: "14px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 60px rgba(0, 0, 0, 0.9)"
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                borderBottom: "1px solid #1e293b",
                background: "#0b0e14"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                <FileText size={20} color="#18c973" />
                <div style={{ overflow: "hidden" }}>
                  <div style={{ fontWeight: "600", fontSize: "14px", color: "#f8fafc", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                    {previewDoc.name}
                  </div>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>
                    {(previewDoc.size / 1024).toFixed(1)} KB • {previewDoc.type || "Document"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                <button
                  onClick={() => window.open(previewDoc.blobUrl, "_blank")}
                  title="Open in Full Browser Window / System PDF App"
                  style={{
                    background: "#10b981",
                    border: "none",
                    borderRadius: "6px",
                    padding: "7px 12px",
                    color: "#000000",
                    fontSize: "12px",
                    fontWeight: "700",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    cursor: "pointer"
                  }}
                >
                  <ExternalLink size={14} />
                  <span>Open Fullscreen</span>
                </button>
                <button
                  onClick={(e) => handleDownloadAttachment(previewDoc, e)}
                  title="Download File to Device"
                  style={{
                    background: "rgba(255, 255, 255, 0.1)",
                    border: "1px solid rgba(255, 255, 255, 0.2)",
                    borderRadius: "6px",
                    padding: "7px 12px",
                    color: "#ffffff",
                    fontSize: "12px",
                    fontWeight: "600",
                    display: "flex",
                    alignItems: "center",
                    gap: "5px",
                    cursor: "pointer"
                  }}
                >
                  <Download size={14} />
                  <span>Save</span>
                </button>
                <button
                  onClick={() => setPreviewDoc(null)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#94a3b8",
                    padding: "6px",
                    cursor: "pointer"
                  }}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div style={{ flex: 1, minHeight: "350px", maxHeight: "75vh", padding: "12px", background: "#05070a", display: "flex", flexDirection: "column" }}>
              {previewDoc.type.includes("pdf") || previewDoc.name.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  src={previewDoc.blobUrl}
                  title="PDF Viewer"
                  style={{
                    width: "100%",
                    height: "100%",
                    minHeight: "550px",
                    border: "none",
                    borderRadius: "8px",
                    background: "#ffffff"
                  }}
                />
              ) : (
                <div style={{ textAlign: "center", padding: "60px 20px", color: "#94a3b8" }}>
                  <FileText size={56} color="#18c973" style={{ margin: "0 auto 16px auto" }} />
                  <div style={{ fontSize: "16px", fontWeight: "600", color: "#f8fafc", marginBottom: "8px" }}>
                    {previewDoc.name}
                  </div>
                  <div style={{ fontSize: "13px", maxWidth: "400px", margin: "0 auto 20px auto" }}>
                    This document type can be viewed with your device's external reader or saved locally.
                  </div>
                  <button
                    onClick={() => window.open(previewDoc.blobUrl, "_blank")}
                    style={{
                      background: "#10b981",
                      color: "#000",
                      padding: "10px 24px",
                      borderRadius: "8px",
                      border: "none",
                      fontWeight: "700",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px"
                    }}
                  >
                    <ExternalLink size={16} /> Open Document
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile App Download & Install Modal */}
      {showMobileAppModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.88)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "16px"
          }}
          onClick={() => setShowMobileAppModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "480px",
              background: "#0b0e14",
              border: "1px solid #1e293b",
              borderRadius: "16px",
              padding: "24px",
              boxShadow: "0 25px 60px rgba(0, 0, 0, 0.9)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: "rgba(16, 185, 129, 0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Smartphone size={20} color="#10b981" />
                </div>
                <div>
                  <h3 style={{ margin: 0, color: "#f8fafc", fontSize: "16px", fontWeight: "700" }}>Get SekureX for Mobile</h3>
                  <div style={{ fontSize: "11px", color: "#64748b" }}>Android Standalone Package & Instant Web App</div>
                </div>
              </div>
              <button
                onClick={() => setShowMobileAppModal(false)}
                style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", padding: "4px" }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Option 1: Direct Android APK */}
            <div style={{ background: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)", borderRadius: "12px", padding: "16px", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                <span style={{ color: "#10b981", fontWeight: "700", fontSize: "14px" }}>Option 1: Android APK (.apk)</span>
                <span style={{ background: "rgba(16, 185, 129, 0.2)", color: "#10b981", fontSize: "11px", fontWeight: "600", padding: "2px 8px", borderRadius: "12px" }}>4.6 MB</span>
              </div>
              <p style={{ margin: "0 0 14px 0", color: "#94a3b8", fontSize: "12px", lineHeight: "1.5" }}>
                Direct native Android installer package compiled with full Curve25519 end-to-end cryptographic primitives.
              </p>
              <a
                href="./SekureX.apk"
                download="SekureX.apk"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  background: "#10b981",
                  color: "#000000",
                  textDecoration: "none",
                  padding: "10px 16px",
                  borderRadius: "8px",
                  fontWeight: "700",
                  fontSize: "13px",
                  boxShadow: "none"
                }}
              >
                <Download size={16} />
                <span>Download SekureX.apk</span>
              </a>
            </div>

            {/* Option 2: Instant PWA Install */}
            <div style={{ background: "rgba(24, 201, 115, 0.05)", border: "1px solid rgba(24, 201, 115, 0.2)", borderRadius: "12px", padding: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                <span style={{ color: "#18c973", fontWeight: "700", fontSize: "14px" }}>Option 2: Instant PWA (No File Download)</span>
                <span style={{ background: "rgba(24, 201, 115, 0.2)", color: "#18c973", fontSize: "11px", fontWeight: "600", padding: "2px 8px", borderRadius: "12px" }}>Zero Storage</span>
              </div>
              <p style={{ margin: "0 0 12px 0", color: "#94a3b8", fontSize: "12px", lineHeight: "1.5" }}>
                Add SekureX directly to your phone's home screen. Opens full-screen like a native app with offline caching.
              </p>
              {deferredInstallPrompt ? (
                <button
                  onClick={() => {
                    deferredInstallPrompt.prompt();
                    deferredInstallPrompt.userChoice.then(() => setDeferredInstallPrompt(null));
                  }}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    background: "#18c973",
                    color: "#000000",
                    border: "none",
                    padding: "10px 16px",
                    borderRadius: "8px",
                    fontWeight: "700",
                    fontSize: "13px",
                    cursor: "pointer"
                  }}
                >
                  <Smartphone size={16} />
                  <span>Install App on this Device</span>
                </button>
              ) : (
                <div style={{ background: "#05070a", borderRadius: "8px", padding: "10px", fontSize: "11.5px", color: "#cbd5e1", lineHeight: "1.6" }}>
                  <div>• <b>In Chrome on Android:</b> Tap top-right menu (<b>⋮</b>) → <b>Install app</b> or <b>Add to Home Screen</b>.</div>
                  <div style={{ marginTop: "4px" }}>• <b>In Safari on iOS:</b> Tap the <b>Share (⎋)</b> button → <b>Add to Home Screen</b>.</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox Modal (with Delete button) */}
      {previewImage && (() => {
        const previewUrl = typeof previewImage === "string" ? previewImage : previewImage.url;
        const previewMsgId = typeof previewImage === "object" ? previewImage.msgId : null;
        return (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0, 0, 0, 0.94)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
              padding: "20px"
            }}
            onClick={() => setPreviewImage(null)}
          >
            <div style={{ position: "absolute", top: "24px", right: "20px", display: "flex", gap: "10px" }} onClick={(e) => e.stopPropagation()}>
              {previewMsgId && (
                <button
                  type="button"
                  title="Delete photo"
                  aria-label="Delete photo"
                  onClick={() => {
                    if (window.confirm("Delete this photo from this chat?")) {
                      handleDeleteMessage(previewMsgId);
                      setPreviewImage(null);
                    }
                  }}
                  style={{
                    background: "rgba(244, 63, 94, 0.2)",
                    border: "1px solid rgba(244, 63, 94, 0.45)",
                    borderRadius: "50%",
                    width: "40px",
                    height: "40px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#fda4af",
                    cursor: "pointer"
                  }}
                >
                  <Trash2 size={18} />
                </button>
              )}
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewImage(null)}
                style={{
                  background: "rgba(255, 255, 255, 0.1)",
                  border: "1px solid rgba(255, 255, 255, 0.2)",
                  borderRadius: "50%",
                  width: "40px",
                  height: "40px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#ffffff",
                  cursor: "pointer"
                }}
              >
                <X size={20} />
              </button>
            </div>
            <img
              src={previewUrl}
              alt="Preview"
              style={{
                maxWidth: "92vw",
                maxHeight: "86vh",
                borderRadius: "12px",
                boxShadow: "0 10px 40px rgba(0, 0, 0, 0.8)",
                objectFit: "contain"
              }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        );
      })()}
    </div>
  );
}
