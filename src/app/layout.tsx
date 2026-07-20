import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegistration } from "@/components/service-worker-registration/ServiceWorkerRegistration";
import "./globals.css";

// No explicit `manifest`/`icons` metadata fields here — src/app/manifest.ts
// and icon.tsx/apple-icon.tsx (the file-based conventions) already inject
// the right <link> tags automatically. Declaring them again here would
// produce duplicate <link rel="manifest">/<link rel="icon"> tags.
export const metadata: Metadata = {
  title: "Weeks",
  description: "A calm, precise habit tracker.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Weeks",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0b0c0e",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
