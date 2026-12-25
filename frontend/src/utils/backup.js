import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { gcm } from "@noble/ciphers/aes.js";
import {
  base64ToBuffer,
  bufferToBase64,
  bufferToHex,
  deriveQueueId,
  fillRandomBytes,
  getSubtleCrypto
} from "../crypto/cryptoEngine";
import { loadMessagesPersistent, saveMessagesPersistent } from "./messageStore";

const PROFILES_KEY = "sekurex_sovereign_profiles";

async function deriveBackupAesKey(password, salt) {
  const enc = new TextEncoder();
  const subtle = getSubtleCrypto();
  if (subtle) {
    const keyMat = await subtle.importKey("raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveKey"]);
    const aesKey = await subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
      keyMat,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    return { subtle, aesKey };
  }
  const rawKey = pbkdf2(nobleSha256, enc.encode(password), salt, { c: 100000, dkLen: 32 });
  return { subtle: null, rawKey };
}

/**
 * Exports an AES-256-GCM encrypted backup bundle containing:
 * - Account profile (encrypted vault + name + avatar)
 * - All paired friends / sessions
 * - All chat messages
 * - Encrypted Double Ratchet states
 */
export async function exportEncryptedBackup(currentUser, password) {
  if (!currentUser) throw new Error("No active account.");
  if (!password || password.length < 4) {
    throw new Error("Backup password must be at least 4 characters.");
  }

  const sid = currentUser.sovereignId || currentUser.id;
  let profile = null;
  try {
    const profiles = JSON.parse(localStorage.getItem(PROFILES_KEY) || "[]");
    profile =
      profiles.find(
        (p) =>
          (p.sovereignId && p.sovereignId === sid) ||
          (p.id && p.id === sid) ||
          (p.alias && currentUser.alias && p.alias.toLowerCase() === currentUser.alias.toLowerCase())
      ) || null;
  } catch {}

  if (!profile) {
    throw new Error("Could not find local profile vault to back up.");
  }

  const storedMessages = await loadMessagesPersistent(sid, currentUser?.privateKeyBytes || null);
  const payload = {
    version: "sekurex-backup-v1",
    exportedAt: new Date().toISOString(),
    sovereignId: sid,
    profile,
    sessions: JSON.parse(localStorage.getItem(`sekurex_sessions_${sid}`) || "[]"),
    messages: storedMessages || {},
    ratchetRaw: localStorage.getItem(`sekurex_ratchet_${sid}`) || ""
  };

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  fillRandomBytes(salt);
  fillRandomBytes(iv);

  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const { subtle, aesKey, rawKey } = await deriveBackupAesKey(password, salt);

  let ciphertextBytes;
  if (subtle) {
    ciphertextBytes = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, aesKey, plaintext));
  } else {
    ciphertextBytes = gcm(rawKey, iv).encrypt(plaintext);
  }

  const envelope = {
    format: "sekurex-encrypted-backup",
    version: 1,
    salt: bufferToBase64(salt),
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(ciphertextBytes)
  };

  const dateTag = new Date().toISOString().slice(0, 10);
  const safeAlias = String(currentUser.alias || "account").replace(/[^a-z0-9_-]/gi, "");
  return {
    filename: `SekureX-Backup-${safeAlias}-${dateTag}.sekurex`,
    content: JSON.stringify(envelope),
    stats: {
      contacts: payload.sessions.length,
      threads: Object.keys(payload.messages).length
    }
  };
}

/**
 * Decrypts and restores an exported .sekurex encrypted backup into localStorage,
 * returning the unlocked identity ready to enter the messenger with ALL friends & messages.
 */
export async function importEncryptedBackup(fileText, password) {
  if (!fileText || !fileText.trim()) throw new Error("Choose a .sekurex backup file first.");
  if (!password) throw new Error("Enter the password used to create this backup.");

  let envelope;
  try {
    envelope = JSON.parse(fileText);
  } catch {
    throw new Error("Invalid backup file format.");
  }

  if (envelope.format !== "sekurex-encrypted-backup" || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error("This file is not a valid SekureX backup.");
  }

  const salt = base64ToBuffer(envelope.salt);
  const iv = base64ToBuffer(envelope.iv);
  const ciphertextBytes = base64ToBuffer(envelope.ciphertext);
  const { subtle, aesKey, rawKey } = await deriveBackupAesKey(password, salt);

  let plaintextBytes;
  try {
    if (subtle) {
      plaintextBytes = new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv }, aesKey, ciphertextBytes));
    } else {
      plaintextBytes = gcm(rawKey, iv).decrypt(ciphertextBytes);
    }
  } catch {
    throw new Error("Incorrect backup password or corrupted file.");
  }

  const payload = JSON.parse(new TextDecoder().decode(plaintextBytes));
  if (!payload || !payload.profile || !payload.profile.vault) {
    throw new Error("Backup contents are incomplete.");
  }

  const prof = payload.profile;
  const sid = payload.sovereignId || prof.sovereignId || prof.id;

  // Merge profile into localStorage
  let existingProfiles = [];
  try {
    existingProfiles = JSON.parse(localStorage.getItem(PROFILES_KEY) || "[]");
  } catch {}
  const filtered = existingProfiles.filter(
    (p) => p.sovereignId !== sid && p.id !== sid && (p.alias || "").toLowerCase() !== (prof.alias || "").toLowerCase()
  );
  localStorage.setItem(PROFILES_KEY, JSON.stringify([prof, ...filtered]));

  // Restore contacts, chat history (encrypted in IndexedDB), and encrypted ratchet state
  localStorage.setItem(`sekurex_sessions_${sid}`, JSON.stringify(payload.sessions || []));
  let restoredPrivBytes = null;
  try {
    const pSalt = base64ToBuffer(prof.vault.salt);
    const pIv = base64ToBuffer(prof.vault.iv);
    const pEnc = base64ToBuffer(prof.vault.encryptedKey);
    const pkRes = await deriveBackupAesKey(password, pSalt);
    if (pkRes.subtle) {
      restoredPrivBytes = new Uint8Array(await pkRes.subtle.decrypt({ name: "AES-GCM", iv: pIv }, pkRes.aesKey, pEnc));
    } else {
      restoredPrivBytes = gcm(pkRes.rawKey, pIv).decrypt(pEnc);
    }
  } catch {}
  await saveMessagesPersistent(sid, payload.messages || {}, restoredPrivBytes ? restoredPrivBytes.subarray(0, 32) : null);
  if (payload.ratchetRaw) {
    localStorage.setItem(`sekurex_ratchet_${sid}`, payload.ratchetRaw);
  }
  localStorage.setItem(`sekurex_backup_ack_${sid}`, "1");

  // Unlock private key using the profile's own password (same as backup password if unchanged)
  if (!restoredPrivBytes) {
    return {
      unlockedIdentity: null,
      profile: prof,
      contacts: (payload.sessions || []).length
    };
  }
  const privateKeyBytes = restoredPrivBytes;

  const publicKeyBytes = base64ToBuffer(prof.publicKeyBase64);
  const pubHex = bufferToHex(publicKeyBytes);
  const unlockedIdentity = {
    id: sid,
    sovereignId: sid,
    alias: prof.alias,
    name: prof.name || prof.alias,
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

  return {
    unlockedIdentity,
    profile: prof,
    contacts: (payload.sessions || []).length
  };
}
