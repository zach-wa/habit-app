import type { MetadataRoute } from "next";

// Brief §2: "standalone display, dark background color #0b0c0e, portrait
// orientation." Icons point at the generated icon.tsx/apple-icon.tsx
// routes (brief §12's placeholder — swap for a real icon later).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Weeks",
    short_name: "Weeks",
    description: "A calm, precise habit tracker.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b0c0e",
    theme_color: "#0b0c0e",
    icons: [
      { src: "/icon", sizes: "32x32", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
