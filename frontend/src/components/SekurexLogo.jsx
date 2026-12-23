import React from "react";

/**
 * SekurexLogo - Renders the official SekureX app icon (./icon-192.png)
 * with consistent squircle alignment across auth screens and chat UI.
 */
export default function SekurexLogo({
  size = 48,
  withText = false,
  textPosition = "side", // "side" | "below"
  subtitle = "",
  className = "",
  style = {}
}) {
  const isVertical = textPosition === "below";
  const radius = Math.round(size * 0.25);

  return (
    <div
      className={`sekurex-logo-container ${className}`}
      style={{
        display: "inline-flex",
        flexDirection: isVertical ? "column" : "row",
        alignItems: "center",
        justifyContent: "center",
        gap: withText ? (isVertical ? "12px" : "10px") : "0",
        ...style
      }}
    >
      <img
        src="./icon-192.png"
        alt="SekureX"
        width={size}
        height={size}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: `${radius}px`,
          objectFit: "cover",
          display: "block",
          flexShrink: 0,
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.45)",
          border: "1px solid rgba(255, 255, 255, 0.08)"
        }}
      />

      {withText && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: isVertical ? "center" : "flex-start",
            lineHeight: 1.15
          }}
        >
          <div
            style={{
              fontSize: isVertical ? "24px" : size <= 36 ? "17px" : "20px",
              fontWeight: "800",
              letterSpacing: "-0.3px",
              color: "#f8fafc",
              fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
            }}
          >
            Sekure<span style={{ color: "#18c973" }}>X</span>
          </div>
          {subtitle && (
            <span
              style={{
                fontSize: "11.5px",
                color: "#8b949e",
                fontWeight: "500",
                marginTop: "2px"
              }}
            >
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
