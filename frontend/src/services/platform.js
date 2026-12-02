/**
 * Platform Detection Utility for SekureX
 * Accurately detects whether the client is running inside:
 * 1. An installed Native Android/iOS APK (Capacitor)
 * 2. An installed Standalone Progressive Web App (PWA)
 * 3. An installed Electron Desktop Application
 * 
 * If installed, install prompts & banners must be hidden.
 */

export function isAppAlreadyInstalled() {
  if (typeof window === "undefined") return false;

  try {
    // 1. Native Capacitor App (Android APK / iOS)
    if (
      window.Capacitor?.isNativePlatform?.() ||
      window.Capacitor?.getPlatform?.() === "android" ||
      window.Capacitor?.getPlatform?.() === "ios" ||
      window.Capacitor?.platform === "android" ||
      window.Capacitor?.platform === "ios"
    ) {
      return true;
    }

    // 2. Installed Standalone PWA (Home screen icon)
    if (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches ||
      window.navigator.standalone === true ||
      (typeof document !== "undefined" && document.referrer.includes("android-app://"))
    ) {
      return true;
    }

    // 3. Electron Desktop App
    if (
      window.process?.versions?.electron ||
      window.navigator.userAgent.includes("Electron") ||
      Boolean(window.electronAPI)
    ) {
      return true;
    }
  } catch (err) {
    console.warn("Platform check error:", err);
  }

  return false;
}

