import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { BRAND_DESCRIPTION, BRAND_NAME } from "@/constants/brand";
import { PreferencesProvider } from "@/lib/preferences";

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: BRAND_DESCRIPTION,
  icons: [{ rel: "icon", url: "/icon.svg", type: "image/svg+xml" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#020617",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const preferenceBootScript = `
    try {
      var theme = localStorage.getItem("prysmilo:theme") || "dark";
      var language = localStorage.getItem("prysmilo:language") || "en";
      document.documentElement.classList.toggle("dark", theme !== "light");
      document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
      document.documentElement.style.colorScheme = theme === "light" ? "light" : "dark";
    } catch (_) {}
  `;

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: preferenceBootScript }} />
      </head>
      <body
        className="antialiased"
        style={{
          fontFamily:
            '"SF Pro Display","SF Pro Text","PingFang SC","Microsoft YaHei","Helvetica Neue",sans-serif',
        }}
      >
        <PreferencesProvider>
          <Toaster position="top-center" richColors offset={48} />
          <AppShell>{children}</AppShell>
        </PreferencesProvider>
      </body>
    </html>
  );
}
