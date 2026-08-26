import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/app-shell";
import { RoutineProvider } from "@/lib/routine-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "Routine — 毎日のルーティーン",
  description: "毎日やりたいことを、無理なく記録する。",
  applicationName: "routine",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "routine",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  themeColor: "#15364a",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>
        <RoutineProvider>
          <AppShell>{children}</AppShell>
        </RoutineProvider>
      </body>
    </html>
  );
}
