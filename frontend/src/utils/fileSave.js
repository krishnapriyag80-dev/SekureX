// Saves text/backup files reliably on BOTH Android Capacitor WebView (Downloads folder)
// and desktop/web browsers (<a download>).
export function saveTextFileReliable(filename, mimeType, content) {
  try {
    if (
      typeof window !== "undefined" &&
      window.SekurexNative &&
      typeof window.SekurexNative.saveTextFile === "function"
    ) {
      const result = String(window.SekurexNative.saveTextFile(filename, mimeType, content) || "");
      if (result.startsWith("OK:")) {
        return { ok: true, location: result.slice(3) };
      }
      return { ok: false, error: result.replace(/^ERROR:\s*/, "") || "Save failed." };
    }
  } catch (err) {
    return { ok: false, error: err?.message || "Native save failed." };
  }

  try {
    const blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return { ok: true, location: filename };
  } catch (err) {
    return { ok: false, error: err?.message || "Browser download failed." };
  }
}

export function saveBase64FileReliable(filename, mimeType, dataUrl) {
  try {
    if (
      typeof window !== "undefined" &&
      window.SekurexNative &&
      typeof window.SekurexNative.saveBase64File === "function"
    ) {
      const result = String(window.SekurexNative.saveBase64File(filename, mimeType, dataUrl) || "");
      if (result.startsWith("OK:")) {
        return { ok: true, location: result.slice(3) };
      }
      return { ok: false, error: result.replace(/^ERROR:\s*/, "") || "Save failed." };
    }
  } catch (err) {
    return { ok: false, error: err?.message || "Native save failed." };
  }

  try {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename || "downloaded-file";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { ok: true, location: filename };
  } catch (err) {
    return { ok: false, error: err?.message || "Browser download failed." };
  }
}
