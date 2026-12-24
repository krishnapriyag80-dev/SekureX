// Reliable clipboard helper that works on desktop browsers AND Android Capacitor WebView
export async function copyTextReliable(text) {
  const value = String(text ?? "");
  if (!value) return false;

  // 1. Modern Clipboard API
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback (needed in some Android WebViews)
  }

  // 2. Classic hidden textarea + execCommand('copy') fallback
  try {
    const el = document.createElement("textarea");
    el.value = value;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.top = "-9999px";
    el.style.left = "-9999px";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.focus();
    el.select();
    el.setSelectionRange(0, value.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
