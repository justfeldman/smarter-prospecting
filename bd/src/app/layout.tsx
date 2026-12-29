import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { MainNav } from "@/components/main-nav";
import { Bell } from "@/features/notices/bell";
import "./globals.css";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "Prospect Map", template: "%s | Prospect Map" },
  description: "Find, research and contact businesses.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0e2925",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={plex.variable}>
      <body>
        <div className="flex h-dvh flex-col-reverse lg:flex-row print:block print:h-auto">
          <MainNav />
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto print:overflow-visible">
            {children}
          </main>
          <Bell />
        </div>
      </body>
    </html>
  );
}
