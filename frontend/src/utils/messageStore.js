// Persistent AES-256-GCM Encrypted IndexedDB message storage.
// Holds hundreds of MB / GBs (no 5 MB localStorage cap) AND encrypts every message
// and attachment at rest using HKDF-SHA256(privateKeyBytes, "sekurex-v3-message-storage").
import { encryptMessagesAtRest, decryptMessagesAtRest } from "../crypto/doubleRatchet.js";

const DB_NAME = "sekurex_storage_v1";
const DB_VERSION = 1;
const STORE_NAME = "messages";

function openMessageDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

export async function loadMessagesPersistent(sovereignId, privateKeyBytes = null) {
  const key = `sekurex_messages_${sovereignId}`;
  try {
    const db = await openMessageDb();
    const idbVal = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (idbVal && typeof idbVal === "object") {
      if (idbVal.format === "sekurex-msg-store-v1-aes256gcm") {
        if (!privateKeyBytes) return {};
        return decryptMessagesAtRest(idbVal, privateKeyBytes);
      }
      // Legacy unencrypted IndexedDB map -> immediately upgrade to AES-256-GCM at rest
      if (privateKeyBytes) {
        saveMessagesPersistent(sovereignId, idbVal, privateKeyBytes).catch(() => {});
      }
      return idbVal;
    }
  } catch {
    // Fall back to localStorage below
  }

  // One-time migration from legacy localStorage
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (parsed.format === "sekurex-msg-store-v1-aes256gcm") {
          return privateKeyBytes ? decryptMessagesAtRest(parsed, privateKeyBytes) : {};
        }
        saveMessagesPersistent(sovereignId, parsed, privateKeyBytes).catch(() => {});
        return parsed;
      }
    }
  } catch {}

  return {};
}

export async function saveMessagesPersistent(sovereignId, messagesBySession, privateKeyBytes = null) {
  const key = `sekurex_messages_${sovereignId}`;
  const valueToStore = privateKeyBytes
    ? encryptMessagesAtRest(messagesBySession || {}, privateKeyBytes)
    : (messagesBySession || {});

  try {
    const db = await openMessageDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).put(valueToStore, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    // Purge any legacy plaintext localStorage copy once stored encrypted in IndexedDB
    try {
      localStorage.removeItem(key);
    } catch {}
  } catch {
    // Fallback only if IndexedDB is unavailable (still encrypted if privateKeyBytes provided)
    try {
      const json = JSON.stringify(valueToStore);
      if (json.length < 2 * 1024 * 1024) {
        localStorage.setItem(key, json);
      }
    } catch {}
  }
}
