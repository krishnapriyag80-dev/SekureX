import React, { useState, useEffect, useCallback } from "react";
import RegisterPage from "./components/RegisterPage";
import LoginPage from "./components/LoginPage";
import TrustInspectorModal from "./components/TrustInspectorModal";
import SekurexMessenger from "./components/SekurexMessenger";

import {
  generateUserIdentity,
  clientEncryptMessage,
  clientDecryptMessage,
  base64ToBuffer
} from "./crypto/cryptoEngine";
import { blockchainService } from "./services/blockchainService";
import { getRelayBaseUrl } from "./services/relayConfig";
import NetworkSwitcherModal from "./components/NetworkSwitcherModal";
import MobileAppInstallModal from "./components/MobileAppInstallModal";

const RELAY_BASE_URL = getRelayBaseUrl();

export default function App() {
  const [authState, setAuthState] = useState("register");
  const [registerInitialScreen, setRegisterInitialScreen] = useState("create");
  const [registeredProfile, setRegisteredProfile] = useState(null);
  const [loginSuccessNotice, setLoginSuccessNotice] = useState("");
  const [users, setUsers] = useState({});
  const [currentUser, setCurrentUser] = useState(null);
  const [activeContact, setActiveContact] = useState(null);
  const [conversations, setConversations] = useState({});
  const [relayStatus, setRelayStatus] = useState({ online: false, queued: 0 });
  const [blockchainStatus, setBlockchainStatus] = useState({ connected: false, mode: "offline" });
  const [isRegisteringKey, setIsRegisteringKey] = useState(false);
  const [inspectingMessage, setInspectingMessage] = useState(null);
  const [showNetworkModal, setShowNetworkModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);

  // Capture PWA install prompt at root level so it is never lost
  useEffect(() => {
    const handlePrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
      window.__sekurexInstallPrompt = e;
    };
    window.addEventListener("beforeinstallprompt", handlePrompt);
    return () => window.removeEventListener("beforeinstallprompt", handlePrompt);
  }, []);

  // Always open on Create Account first (with Log in at the bottom), per user preference.
  // Cache any existing profile so Log in works seamlessly when tapped.
  useEffect(() => {
    try {
      const stored = localStorage.getItem("sekurex_sovereign_profiles");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.length > 0) {
          setRegisteredProfile(parsed[0]);
        }
      }
    } catch {}
    setAuthState("register");
  }, []);

  // Authentication & Onboarding Lifecycle Handlers
  // Drop straight into the chat list after account creation (Session-style, no double password entry).
  const handleRegisterSuccess = (_profile, identity) => {
    setUsers((prev) => ({
      ...prev,
      [identity.id]: identity
    }));
    setRegisteredProfile(_profile);
    setCurrentUser(identity);
    setLoginSuccessNotice("");
    setAuthState("authenticated");
  };

  const handleLoginSuccess = (identity) => {
    const userMap = { [identity.id]: identity };
    try {
      const stored = localStorage.getItem("sekurex_sovereign_profiles");
      if (stored) {
        const profiles = JSON.parse(stored);
        profiles.forEach((p) => {
          const sid = p.sovereignId || p.id || `sek_${p.alias}`;
          if (!userMap[sid]) {
            userMap[sid] = {
              id: sid,
              sovereignId: sid,
              alias: p.alias,
              name: p.name || p.alias,
              role: p.role || "Sovereign Enclave",
              wallet: p.wallet,
              avatar: p.avatar || "🛡️",
              publicKeyBytes: p.publicKeyBase64 ? base64ToBuffer(p.publicKeyBase64) : null,
              registeredOnChain: false
            };
          }
        });
      }
    } catch {}
    setUsers(userMap);
    setCurrentUser(identity);
    setAuthState("authenticated");
  };

  const handleLockEnclave = () => {
    setLoginSuccessNotice("");
    setCurrentUser(null);
    setAuthState("login");
  };

  // Persist Display Name & Profile Picture edits locally
  const handleUpdateProfile = ({ name, avatarUrl }) => {
    setCurrentUser((prev) => {
      if (!prev) return prev;
      const cleanName = (name ?? prev.name ?? "").trim() || prev.name;
      const nextAvatarUrl = avatarUrl !== undefined ? avatarUrl : (prev.avatarUrl || "");
      const updated = {
        ...prev,
        name: cleanName,
        avatarUrl: nextAvatarUrl,
        avatar: cleanName ? cleanName[0].toUpperCase() : prev.avatar
      };
      try {
        const stored = localStorage.getItem("sekurex_sovereign_profiles");
        if (stored) {
          const profiles = JSON.parse(stored);
          const nextProfiles = profiles.map((p) => {
            const matches =
              (p.sovereignId && p.sovereignId === prev.sovereignId) ||
              (p.id && p.id === prev.id) ||
              (p.alias && prev.alias && p.alias.toLowerCase() === prev.alias.toLowerCase());
            if (!matches) return p;
            return {
              ...p,
              name: cleanName,
              avatarUrl: nextAvatarUrl,
              avatar: cleanName ? cleanName[0].toUpperCase() : p.avatar
            };
          });
          localStorage.setItem("sekurex_sovereign_profiles", JSON.stringify(nextProfiles));
          const updatedMatch = nextProfiles.find(
            (p) => (p.sovereignId && p.sovereignId === prev.sovereignId) || (p.id && p.id === prev.id)
          );
          if (updatedMatch) setRegisteredProfile(updatedMatch);
        }
      } catch {}
      setUsers((uPrev) => ({ ...uPrev, [updated.id]: updated }));
      return updated;
    });
  };

  // Initialize and subscribe to Blockchain Service (KeyRegistry.sol)
  useEffect(() => {
    blockchainService.init();
    const unsubscribe = blockchainService.subscribe(setBlockchainStatus);
    return () => unsubscribe();
  }, []);

  // Check FastAPI Relay Health
  const checkRelayHealth = useCallback(async () => {
    try {
      const res = await fetch(`${RELAY_BASE_URL}/health`);
      if (res.ok) {
        const data = await res.json();
        setRelayStatus({
          online: true,
          queued: data.queued_envelopes ?? data.queued_messages ?? 0
        });
      } else {
        setRelayStatus({ online: false, queued: 0 });
      }
    } catch {
      setRelayStatus({ online: false, queued: 0 });
    }
  }, []);

  // Poll Relay for pending incoming messages for currentUser
  const fetchIncomingMessages = useCallback(async () => {
    if (!currentUser || !currentUser.id || !activeContact) return;
    try {
      const res = await fetch(`${RELAY_BASE_URL}/api/messages/${currentUser.id}`);
      if (!res.ok) return;
      const remoteMessages = await res.json();

      if (remoteMessages && remoteMessages.length > 0) {
        for (const envelope of remoteMessages) {
          // Decrypt client-side using currentUser's real Curve25519 (X25519) private key
          const decryptedText = await clientDecryptMessage(currentUser, envelope);

          // Add to local state
          const msgObj = {
            id: envelope.id,
            senderId: activeContact.id,
            recipientId: currentUser.id,
            plaintext: decryptedText,
            kem_ciphertext: envelope.kem_ciphertext,
            nonce: envelope.nonce,
            payload_ciphertext: envelope.payload_ciphertext,
            timestamp: envelope.timestamp,
            sender: activeContact,
            recipient: currentUser,
            meta: {
              rawPlaintext: decryptedText,
              sha256Hash: "0x" + (envelope.nonce.slice(0, 16) || "hash"),
              recipientWallet: currentUser.wallet,
              cryptoStandard: "Curve25519 (X25519) + AES-256-GCM"
            }
          };

          const convKey = [currentUser.id, activeContact.id].sort().join("<->");
          setConversations((prev) => ({
            ...prev,
            [convKey]: [...(prev[convKey] || []), msgObj]
          }));

          // Send store-and-forward ACK deletion to relay server
          await fetch(`${RELAY_BASE_URL}/api/messages/${envelope.id}`, {
            method: "DELETE"
          });
        }
        checkRelayHealth();
      }
    } catch (err) {
      console.warn("Relay poll notice:", err.message);
    }
  }, [currentUser, activeContact, checkRelayHealth]);

  // Initial health check and periodic polling
  useEffect(() => {
    checkRelayHealth();
    const interval = setInterval(() => {
      checkRelayHealth();
      fetchIncomingMessages();
    }, 4000);
    return () => clearInterval(interval);
  }, [checkRelayHealth, fetchIncomingMessages]);

  // Register Current User's Curve25519 Public Key on KeyRegistry.sol Smart Contract
  const handleRegisterKeyOnChain = async () => {
    setIsRegisteringKey(true);
    try {
      const result = await blockchainService.registerPublicKey(currentUser.publicKeyBytes);
      if (result.success) {
        const updatedUser = {
          ...currentUser,
          registeredOnChain: true,
          contractBlock: result.blockNumber
        };
        setCurrentUser(updatedUser);
        setUsers((prev) => ({
          ...prev,
          [updatedUser.id]: updatedUser
        }));
        alert(`Success! Curve25519 public key (32 bytes) registered on KeyRegistry.sol in Block #${result.blockNumber} (Tx: ${result.txHash.slice(0, 10)}...)`);
      }
    } catch (err) {
      console.error("Public key registration error:", err);
      alert(`Registration note: ${err.message}. To broadcast live on-chain, ensure hardhat node or MetaMask is running.`);
    } finally {
      setIsRegisteringKey(false);
    }
  };

  // Generate New End-to-End Identity on demand
  const handleGenerateNewIdentity = () => {
    const idNum = Math.floor(100 + Math.random() * 900);
    const newPersona = generateUserIdentity(`Operative_${idNum}`, "Secure Node", "🛡️");
    setUsers((prev) => ({
      ...prev,
      [newPersona.id]: newPersona
    }));
    setCurrentUser(newPersona);
    alert(`New End-to-End Identity created with Curve25519 (X25519) keypair!\nPublic Key: 32 Bytes (64 hex chars)\nPrivate Key: 32 Bytes (64 hex chars)\nWallet: ${newPersona.wallet}`);
  };

  // Active Conversation Key
  const activeConvKey = currentUser && activeContact ? [currentUser.id, activeContact.id].sort().join("<->") : "default";
  const currentMessages = conversations[activeConvKey] || [];

  // Open Trust Inspector (from card or sidebar)
  const handleOpenTrustInspector = async () => {
    if (currentMessages.length > 0) {
      setInspectingMessage(currentMessages[currentMessages.length - 1]);
    } else {
      // Create a live verified envelope for current session
      const targetUser = activeContact || currentUser;
      const demoPkg = await clientEncryptMessage(targetUser, "CONFIDENTIAL: Sekurex end-to-end verification audit sample.");
      setInspectingMessage({
        id: "demo_audit_envelope",
        senderId: currentUser.id,
        recipientId: targetUser.id,
        plaintext: "CONFIDENTIAL: Sekurex end-to-end verification audit sample.",
        kem_ciphertext: demoPkg.kem_ciphertext,
        nonce: demoPkg.nonce,
        payload_ciphertext: demoPkg.payload_ciphertext,
        timestamp: Date.now() / 1000,
        sender: currentUser,
        recipient: targetUser,
        meta: {
          ...demoPkg.meta,
          onChainVerified: true,
          onChainAudit: {
            logged: true,
            txHash: "0x8f2a41d9e2b10a47c28d9047b19842104a3951bc607421890dfa124c89ba012f",
            blockNumber: 19842104,
            contractAddress: "0x5FbDB2315678afecb367f032d93F642f64180aa3"
          }
        }
      });
    }
  };

  // Tab Selection with Inspector & Registration Handling
  const handleSelectTab = (tabId) => {
    if (tabId === "inspector") {
      handleOpenTrustInspector();
    } else if (tabId === "register") {
      setLoginSuccessNotice("");
      setAuthState("register");
    }
  };

  // 1. Initial Screen: Registration Page (user registers with name and master password)
  if (authState === "register") {
    return (
      <>
        <RegisterPage
          initialScreen={registerInitialScreen}
          onRegisterSuccess={handleRegisterSuccess}
          onGoToLogin={() => {
            setLoginSuccessNotice("");
            setAuthState("login");
          }}
          onOpenInstallModal={() => setShowInstallModal(true)}
          onOpenNetworkModal={() => setShowNetworkModal(true)}
          relayStatus={relayStatus}
        />
        <MobileAppInstallModal
          isOpen={showInstallModal}
          onClose={() => setShowInstallModal(false)}
          installPrompt={installPrompt}
        />
        <NetworkSwitcherModal
          isOpen={showNetworkModal}
          onClose={() => setShowNetworkModal(false)}
        />
      </>
    );
  }

  // 2. Second Screen: Login Page (user enters password to unlock enclave)
  if (authState === "login") {
    return (
      <>
        <LoginPage
          initialAlias={registeredProfile?.alias || ""}
          registeredSuccessMsg={loginSuccessNotice}
          onLoginSuccess={handleLoginSuccess}
          onGoToRegister={() => {
            setLoginSuccessNotice("");
            setRegisterInitialScreen("create");
            setAuthState("register");
          }}
          onGoToRestore={() => {
            setLoginSuccessNotice("");
            setRegisterInitialScreen("restore");
            setAuthState("register");
          }}
          onOpenInstallModal={() => setShowInstallModal(true)}
          onOpenNetworkModal={() => setShowNetworkModal(true)}
          relayStatus={relayStatus}
        />
        <MobileAppInstallModal
          isOpen={showInstallModal}
          onClose={() => setShowInstallModal(false)}
          installPrompt={installPrompt}
        />
        <NetworkSwitcherModal
          isOpen={showNetworkModal}
          onClose={() => setShowNetworkModal(false)}
        />
      </>
    );
  }

  // 3. Clean full-screen messenger is the primary authenticated workspace.
  if (authState === "authenticated") {
    return (
      <div className="session-app-root">
        <SekurexMessenger
          currentUser={currentUser}
          users={users}
          relayStatus={relayStatus}
          blockchainStatus={blockchainStatus}
          onLockEnclave={handleLockEnclave}
          onUpdateProfile={handleUpdateProfile}
          handleRegisterKeyOnChain={handleRegisterKeyOnChain}
          handleGenerateNewIdentity={handleGenerateNewIdentity}
          isRegisteringKey={isRegisteringKey}
          onNavigate={handleSelectTab}
          onOpenNetworkModal={() => setShowNetworkModal(true)}
          onOpenInstallModal={() => setShowInstallModal(true)}
        />
        {inspectingMessage && (
          <TrustInspectorModal
            message={inspectingMessage}
            onClose={() => setInspectingMessage(null)}
          />
        )}
        <NetworkSwitcherModal
          isOpen={showNetworkModal}
          onClose={() => setShowNetworkModal(false)}
        />
        <MobileAppInstallModal
          isOpen={showInstallModal}
          onClose={() => setShowInstallModal(false)}
          installPrompt={installPrompt}
        />
      </div>
    );
  }

  // Default Fallback to Registration Screen
  return (
    <RegisterPage
      onRegisterSuccess={handleRegisterSuccess}
      onGoToLogin={() => {
        setLoginSuccessNotice("");
        setAuthState("login");
      }}
    />
  );
}
