// Native Android BiometricPrompt bridge wrapper (with graceful fallback on web/desktop)
const BIO_STORE_KEY = "sekurex_biometric_unlock_v1";

let nextCallbackId = 1;
const pendingCallbacks = new Map();

if (typeof window !== "undefined") {
  window.__sekurexBiometricCallback = (id, success, error) => {
    const cb = pendingCallbacks.get(String(id));
    if (cb) {
      pendingCallbacks.delete(String(id));
      cb({ success: Boolean(success), error: error || "" });
    }
  };
}

export function isBiometricAvailable() {
  try {
    return !!(
      typeof window !== "undefined" &&
      window.SekurexBiometric &&
      typeof window.SekurexBiometric.isAvailable === "function" &&
      window.SekurexBiometric.isAvailable()
    );
  } catch {
    return false;
  }
}

export function promptBiometric(
  title = "Unlock SekureX",
  subtitle = "Use your fingerprint or device lock"
) {
  return new Promise((resolve) => {
    if (!isBiometricAvailable()) {
      resolve({ success: false, error: "Fingerprint unlock is not available on this device." });
      return;
    }
    const id = String(nextCallbackId++);
    pendingCallbacks.set(id, resolve);
    try {
      window.SekurexBiometric.authenticate(title, subtitle, id);
    } catch (err) {
      pendingCallbacks.delete(id);
      resolve({ success: false, error: err?.message || "Biometric prompt failed." });
    }
  });
}

function readBioMap() {
  try {
    const raw = localStorage.getItem(BIO_STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeBioMap(map) {
  try {
    localStorage.setItem(BIO_STORE_KEY, JSON.stringify(map));
  } catch {}
}

export function hasBiometricEnabled(profileKey) {
  if (!profileKey) return false;
  const map = readBioMap();
  return Boolean(map[String(profileKey).toLowerCase()]);
}

export function enableBiometricForProfile(profileKey, passphrase) {
  if (!profileKey || !passphrase) return false;
  const map = readBioMap();
  // Base64-obfuscated locally; gated behind real Android BiometricPrompt hardware verification.
  map[String(profileKey).toLowerCase()] = btoa(unescape(encodeURIComponent(passphrase)));
  writeBioMap(map);
  return true;
}

export function readBiometricPassphrase(profileKey) {
  if (!profileKey) return null;
  const map = readBioMap();
  const encoded = map[String(profileKey).toLowerCase()];
  if (!encoded) return null;
  try {
    return decodeURIComponent(escape(atob(encoded)));
  } catch {
    return null;
  }
}

export function disableBiometricForProfile(profileKey) {
  if (!profileKey) return;
  const map = readBioMap();
  delete map[String(profileKey).toLowerCase()];
  writeBioMap(map);
}
