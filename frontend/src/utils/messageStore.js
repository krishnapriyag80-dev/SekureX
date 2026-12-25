// Persistent IndexedDB message storage (hundreds of MB / GBs limit vs 5 MB localStorage limit).
// Eliminates silent QuotaExceededError message loss after sending photos, videos, or audio files.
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

export async function loadMessagesPersistent(sovereignId) {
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
        saveMessagesPersistent(sovereignId, parsed).catch(() => {});
        return parsed;
      }
    }
  } catch {}

  return {};
}

export async function saveMessagesPersistent(sovereignId, messagesBySession) {
  const key = `sekurex_messages_${sovereignId}`;
  let savedToIdb = false;
  try {
    const db = await openMessageDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const req = tx.objectStore(STORE_NAME).put(messagesBySession || {}, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    savedToIdb = true;
  } catch {}

  // Keep localStorage synced only if payload stays safely under ~2 MB
  try {
    const json = JSON.stringify(messagesBySession || {});
    if (json.length < 2 * 1024 * 1024) {
      localStorage.setItem(key, json);
    } else if (savedToIdb) {
      // Remove stale truncated localStorage entry so IndexedDB is the single source of truth
      localStorage.removeItem(key);
    }
  } catch {
    // Never lose data when localStorage quota is full — IndexedDB already holds it
  }
}
