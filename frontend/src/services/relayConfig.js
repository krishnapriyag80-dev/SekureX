// Centralized Relay Configuration & Network Mode Switcher
import { DEFAULT_RELAY_POOL, relayPool } from "./relayPool.js";

export const DEFAULT_PUBLIC_RELAY = DEFAULT_RELAY_POOL[0];
export const DEFAULT_HOTSPOT_RELAY = "http://192.168.10.80:8000";

const MODE_KEY = "sekurex_network_mode";
const CUSTOM_URL_KEY = "sekurex_custom_relay_url";

export function isNativeMobileApp() {
  if (typeof window === "undefined") return false;
  return (
    !!window.Capacitor?.isNativePlatform?.() ||
    (window.location?.origin === "https://localhost" && !window.electronAPI) ||
    window.location?.origin === "capacitor://localhost"
  );
}

export function getNetworkMode() {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === "hotspot" || saved === "custom" || saved === "swarm" || saved === "internet") {
      return saved;
    }
  } catch {}
  return "swarm";
}

export function setNetworkMode(mode, customUrl = "") {
  try {
    localStorage.setItem(MODE_KEY, mode);
    if (customUrl) {
      localStorage.setItem(CUSTOM_URL_KEY, customUrl.replace(/\/+$/, ""));
      relayPool.addNode(customUrl);
    }
    window.dispatchEvent(new Event("sekurex-network-change"));
  } catch {}
}

export function getCustomRelayUrl() {
  try {
    return localStorage.getItem(CUSTOM_URL_KEY) || "";
  } catch {
    return "";
  }
}

export function getRelayBaseUrl() {
  // 1. Environment variable override
  if (typeof import.meta !== "undefined" && import.meta.env?.VITE_RELAY_URL) {
    return import.meta.env.VITE_RELAY_URL.replace(/\/+$/, "");
  }

  const custom = getCustomRelayUrl();
  const mode = getNetworkMode();

  // 2. Custom User-Defined URL
  if (custom && (mode === "custom" || isNativeMobileApp())) {
    return custom.replace(/\/+$/, "");
  }

  // 3. Native mobile app default
  if (isNativeMobileApp()) {
    return custom ? custom.replace(/\/+$/, "") : DEFAULT_HOTSPOT_RELAY;
  }

  // 4. Local Hotspot / Wi-Fi Mesh Mode
  if (mode === "hotspot") {
    if (typeof window !== "undefined" && window.location) {
      if (
        window.location.hostname &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
      ) {
        return `http://${window.location.hostname}:8000`;
      }
    }
    return DEFAULT_HOTSPOT_RELAY;
  }

  // 5. Browser / Electron local node fallback
  if (typeof window !== "undefined" && window.location) {
    if (window.location.protocol === "file:" || !!window.electronAPI?.isElectron) {
      return "http://localhost:8000";
    }
    if (window.location.hostname && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return `http://${window.location.hostname}:8000`;
    }
    if (window.location.port === "5173") {
      return "http://localhost:8000";
    }
  }

  return "http://localhost:8000";
}

export function getRelayWsUrl(queueId) {
  const base = getRelayBaseUrl();
  const protocol = base.startsWith("https://") ? "wss:" : "ws:";
  const cleanHost = base.replace(/^https?:\/\//, "");
  return `${protocol}//${cleanHost}/ws/queue/${queueId}`;
}

export async function checkRelayEndpointHealth(urlToTest) {
  const target = urlToTest ? urlToTest.replace(/\/+$/, "") : getRelayBaseUrl();
  return relayPool.checkNode(target);
}
