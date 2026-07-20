import { ImageResponse } from "next/og";

// Placeholder icon (brief §12): "a 2×2 of palette circles on the dark
// background would be on-language." Generated via next/og rather than a
// static asset so it stays trivial to swap for a real icon later — no
// external image tooling involved.
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

const DOT = 12;
const GAP = 3;

export default function Icon() {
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
