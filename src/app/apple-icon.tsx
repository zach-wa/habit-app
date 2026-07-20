import { ImageResponse } from "next/og";

// Same 2x2-palette-circles placeholder as icon.tsx, scaled up for the iOS
// home-screen icon. iOS rounds the corners itself, so this stays a plain
// full-bleed square.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const DOT = 64;
const GAP = 16;

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#0b0c0e",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
          <div style={{ display: "flex", gap: GAP }}>
            <div style={{ width: DOT, height: DOT, borderRadius: "50%", background: "#e26a5f" }} />
            <div style={{ width: DOT, height: DOT, borderRadius: "50%", background: "#55bdd9" }} />
          </div>
          <div style={{ display: "flex", gap: GAP }}>
            <div style={{ width: DOT, height: DOT, borderRadius: "50%", background: "#aec95f" }} />
            <div style={{ width: DOT, height: DOT, borderRadius: "50%", background: "#ba7ee4" }} />
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
