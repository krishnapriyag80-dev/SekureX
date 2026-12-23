import React, { useState, useEffect } from "react";
import { Smartphone, Download, X, Sparkles, ShieldCheck, QrCode, ExternalLink, CheckCircle2 } from "lucide-react";
import QRCodeLib from "qrcode";

export default function MobileAppInstallModal({ isOpen, onClose, installPrompt }) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [isCopied, setIsCopied] = useState(false);

  // Detect whether currently viewing from a mobile device or desktop
  const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  // Compute best phone URL without hardcoded stale LAN IPs or broken fallback links
  const getPhoneTargetUrl = () => {
    if (typeof import.meta !== "undefined" && import.meta.env?.VITE_APP_URL) {
      return import.meta.env.VITE_APP_URL.replace(/\/+$/, "");
    }
    if (typeof window !== "undefined" && window.location) {
      const loc = window.location;
      if (loc.hostname && loc.hostname !== "localhost" && loc.hostname !== "127.0.0.1") {
        return `${loc.protocol}//${loc.host}`;
      }
      return loc.origin;
    }
    return "http://localhost:5173";
  };

  const apkDownloadUrl =
    typeof import.meta !== "undefined" && import.meta.env?.VITE_APK_URL
      ? import.meta.env.VITE_APK_URL
      : "./SekureX.apk";

  const phoneUrl = getPhoneTargetUrl();

  useEffect(() => {
    if (isOpen) {
      QRCodeLib.toDataURL(phoneUrl, {
        width: 220,
        margin: 2,
        color: {
          dark: "#000000",
          light: "#ffffff"
        }
      })
        .then((url) => setQrDataUrl(url))
        .catch((err) => console.error("QR Code generation error:", err));
    }
  }, [isOpen, phoneUrl]);

  if (!isOpen) return null;

  const handlePwaInstall = async () => {
    if (installPrompt) {
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          onClose();
        }
      } catch (err) {
        console.error("Install prompt error:", err);
      }
    }
  };

  const handleCopyUrl = () => {
    try {
      navigator.clipboard.writeText(phoneUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0, 0, 0, 0.88)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: "16px"
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "520px",
          maxHeight: "92vh",
          overflowY: "auto",
          background: "#0b0e14",
          border: "1px solid #1e293b",
          borderRadius: "20px",
          padding: "24px",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.95)",
          color: "#f8fafc"
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "12px",
                background: "rgba(0, 210, 106, 0.15)",
                border: "1px solid rgba(0, 210, 106, 0.35)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <Smartphone size={22} color="#00d26a" />
            </div>
            <div>
              <h3 style={{ margin: 0, color: "#f8fafc", fontSize: "17px", fontWeight: "700" }}>
                Install SekureX on Mobile
              </h3>
              <div style={{ fontSize: "12px", color: "#64748b" }}>
                {isMobile ? "Add to your phone for instant sovereign messaging" : "Scan from your phone camera to download & install"}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255, 255, 255, 0.05)",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              borderRadius: "8px",
              color: "#94a3b8",
              cursor: "pointer",
              padding: "6px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* LAPTOP / DESKTOP VIEW: Show Phone QR Code prominently */}
        {!isMobile && (
          <div
            style={{
              background: "linear-gradient(135deg, rgba(0, 210, 106, 0.12) 0%, rgba(0, 240, 255, 0.08) 100%)",
              border: "1px solid rgba(0, 210, 106, 0.35)",
              borderRadius: "16px",
              padding: "20px",
              textAlign: "center",
              marginBottom: "18px"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", marginBottom: "6px" }}>
              <QrCode size={18} color="#00d26a" />
              <span style={{ color: "#00d26a", fontWeight: "800", fontSize: "15px" }}>
                Step 1: Scan With Your Phone Camera
              </span>
            </div>
            <p style={{ margin: "0 0 14px 0", color: "#94a3b8", fontSize: "12.5px", lineHeight: "1.5" }}>
              Point your Android phone camera or QR scanner at the code below to open SekureX on your phone:
            </p>

            {qrDataUrl ? (
              <div
                style={{
                  display: "inline-block",
                  padding: "10px",
                  background: "#ffffff",
                  borderRadius: "14px",
                  border: "2px solid #e2e8f0",
                  boxShadow: "0 8px 30px rgba(0, 0, 0, 0.4)"
                }}
              >
                <img
                  src={qrDataUrl}
                  alt="SekureX Phone Access QR"
                  style={{ width: "190px", height: "190px", display: "block", borderRadius: "6px" }}
                />
              </div>
            ) : (
              <div style={{ padding: "30px", color: "#64748b", fontSize: "13px" }}>Generating QR code...</div>
            )}

            <div style={{ marginTop: "14px", fontSize: "12px", color: "#cbd5e1" }}>
              <div>Or open this address in Chrome on your phone:</div>
              <div
                onClick={handleCopyUrl}
                style={{
                  marginTop: "6px",
                  padding: "6px 14px",
                  background: "rgba(0, 0, 0, 0.6)",
                  border: "1px solid rgba(0, 240, 255, 0.3)",
                  borderRadius: "8px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontFamily: "monospace",
                  color: "#00f0ff",
                  fontWeight: "700",
                  cursor: "pointer"
                }}
                title="Click to copy URL"
              >
                <span>{phoneUrl}</span>
                <span style={{ fontSize: "10px", color: isCopied ? "#10b981" : "#64748b" }}>
                  {isCopied ? "✓ Copied" : "(click to copy)"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Option 1: 1-Tap Home Screen Web App */}
        <div
          style={{
            background: "linear-gradient(135deg, rgba(0, 240, 255, 0.08) 0%, rgba(0, 210, 106, 0.05) 100%)",
            border: "1px solid rgba(0, 240, 255, 0.3)",
            borderRadius: "14px",
            padding: "16px",
            marginBottom: "14px"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Sparkles size={16} color="#00f0ff" />
              <span style={{ color: "#00f0ff", fontWeight: "700", fontSize: "14px" }}>
                Option 1: 1-Tap Web App (Recommended)
              </span>
            </div>
            <span
              style={{
                background: "rgba(0, 240, 255, 0.2)",
                color: "#00f0ff",
                fontSize: "10.5px",
                fontWeight: "700",
                padding: "2px 8px",
                borderRadius: "10px",
                textTransform: "uppercase"
              }}
            >
              Zero Hassle
            </span>
          </div>

          <p style={{ margin: "0 0 12px 0", color: "#94a3b8", fontSize: "12px", lineHeight: "1.5" }}>
            Opens full-screen like a native app on your home screen. Fast, automatic updates, and no file downloads.
          </p>

          {installPrompt ? (
            <button
              onClick={handlePwaInstall}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                background: "linear-gradient(90deg, #00f0ff 0%, #00d26a 100%)",
                color: "#000000",
                border: "none",
                padding: "11px 16px",
                borderRadius: "10px",
                fontWeight: "800",
                fontSize: "13.5px",
                cursor: "pointer",
                boxShadow: "0 0 20px rgba(0, 240, 255, 0.35)"
              }}
            >
              <Smartphone size={16} />
              <span>Install SekureX on this Device</span>
            </button>
          ) : (
            <div
              style={{
                background: "rgba(5, 7, 10, 0.75)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderRadius: "10px",
                padding: "10px 12px",
                fontSize: "11.5px",
                color: "#cbd5e1",
                lineHeight: "1.6"
              }}
            >
              <div>
                👉 <b>In Chrome on Android:</b> Tap top-right menu (<b>⋮</b>) &rarr; tap <b>"Install app"</b> or <b>"Add to Home screen"</b>.
              </div>
              <div style={{ marginTop: "4px" }}>
                👉 <b>In Safari on iPhone:</b> Tap Share (<b>⎋</b>) &rarr; tap <b>"Add to Home Screen"</b>.
              </div>
            </div>
          )}
        </div>

        {/* Option 2: Native Android APK */}
        <div
          style={{
            background: "rgba(0, 210, 106, 0.05)",
            border: "1px solid rgba(0, 210, 106, 0.25)",
            borderRadius: "14px",
            padding: "16px"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <ShieldCheck size={16} color="#00d26a" />
              <span style={{ color: "#00d26a", fontWeight: "700", fontSize: "14px" }}>
                Option 2: Native Android Package (.apk)
              </span>
            </div>
            <span
              style={{
                background: "rgba(0, 210, 106, 0.2)",
                color: "#00d26a",
                fontSize: "10.5px",
                fontWeight: "700",
                padding: "2px 8px",
                borderRadius: "10px"
              }}
            >
              Android APK
            </span>
          </div>

          <p style={{ margin: "0 0 12px 0", color: "#94a3b8", fontSize: "12px", lineHeight: "1.5" }}>
            {isMobile
              ? "Download the direct APK installer onto this phone."
              : "Direct Android package. Once you open the link on your phone via the QR code above, tap Download."}
          </p>

          <a
            href={apkDownloadUrl}
            download="SekureX.apk"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              background: "#00d26a",
              color: "#000000",
              textDecoration: "none",
              padding: "11px 16px",
              borderRadius: "10px",
              fontWeight: "800",
              fontSize: "13px",
              boxShadow: "0 0 20px rgba(0, 210, 106, 0.35)",
              marginBottom: "8px"
            }}
          >
            <Download size={16} />
            <span>Download SekureX.apk</span>
          </a>

          <div style={{ fontSize: "11px", color: "#64748b", lineHeight: "1.4" }}>
            💡 <b>Android Tip:</b> If prompted with <i>"File might be harmful"</i>, choose <b>Download anyway</b>, then open and tap <b>Install</b>.
          </div>
        </div>
      </div>
    </div>
  );
}
