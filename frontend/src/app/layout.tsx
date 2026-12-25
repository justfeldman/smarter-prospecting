import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "Smarter Prospecting",
    template: "%s | Smarter Prospecting",
  },
  description: "Business development intelligence for commercial bankers.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0e2925",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={plex.variable}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
