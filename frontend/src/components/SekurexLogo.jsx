import React from "react";

/**
 * SekureX Sovereign Brand Logo
 * Features the signature geometric S-X dual-ribbon cryptographic monogram
 * with the bold "Sekure" (white) + "X" (emerald green #00d26a) wordmark.
 */
export default function SekurexLogo({
  size = 44,
  withText = false,
  textPosition = "side", // "side" or "below"
  subtitle = "",
  color = "#00d26a",
  className = "",
  style = {}
}) {
  const isVertical = textPosition === "below";

  return (
    <div
      className={`sekurex-logo-container ${className}`}
      style={{
        display: "inline-flex",
        flexDirection: isVertical ? "column" : "row",
        alignItems: "center",
        justifyContent: "center",
        gap: withText ? (isVertical ? "10px" : "10px") : "0",
        ...style
      }}
    >
      {/* SekureX Sovereign Cryptographic Monogram SVG */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        width={size}
        height={size}
        style={{
          width: `${size}px`,
          height: `${size}px`,
          display: "block",
          flexShrink: 0
        }}
      >
        <defs>
          <linearGradient id="sx-green-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="50%" stopColor="#00d26a" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <filter id="sx-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#00d26a" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* Outer Squircle Ring */}
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="16"
          fill="#0c1017"
          stroke="url(#sx-green-grad)"
          strokeWidth="2.2"
        />

        {/* Piece 1 (Top-Left Ribbon) */}
        <path
          d="M 36.65 11 L 45.77 15.64 L 21 30.5 L 35.5 39.5 L 35.5 42 L 29.85 45.26 L 15.37 37.04 L 14 34.89 L 14 23.63 L 15.37 21.49 Z"
          fill="url(#sx-green-grad)"
          filter="url(#sx-glow)"
        />

        {/* Piece 2 (Bottom-Right Ribbon: 180 deg rotation) */}
        <g transform="rotate(180 32 32)">
          <path
            d="M 36.65 11 L 45.77 15.64 L 21 30.5 L 35.5 39.5 L 35.5 42 L 29.85 45.26 L 15.37 37.04 L 14 34.89 L 14 23.63 L 15.37 21.49 Z"
            fill="url(#sx-green-grad)"
            filter="url(#sx-glow)"
          />
        </g>
      </svg>

      {withText && (
        <div style={{ display: "flex", flexDirection: "column", alignItems: isVertical ? "center" : "flex-start" }}>
          <div
            style={{
              fontSize: size <= 32 ? "17px" : isVertical ? "24px" : "20px",
              fontWeight: "900",
              letterSpacing: "1.2px",
              display: "flex",
              alignItems: "center",
              fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
            }}
          >
            <span style={{ color: "#ffffff" }}>SEKURE</span>
            <span style={{ color: "#00d26a", marginLeft: "2px", textShadow: "0 0 10px rgba(0, 210, 106, 0.5)" }}>X</span>
          </div>
          {subtitle && (
            <span
              style={{
                fontSize: "11px",
                color: "#8e8e93",
                fontWeight: "500",
                letterSpacing: "0.5px"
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
