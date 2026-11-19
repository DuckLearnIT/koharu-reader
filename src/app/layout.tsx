import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { WeeklyLockGate } from "@/components/WeeklyLockGate";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  display: "swap",
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "Koharu Reader — Đọc truyện tranh Tiếng Việt & Google Drive",
  description:
    "Thư viện truyện tranh cá nhân phong cách MimiHentai, đồng bộ Google Drive & lọc AI Tag thông minh.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Koharu",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 3,
  viewportFit: "cover",
  themeColor: "#09090b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${inter.variable} ${jetbrainsMono.variable} dark h-full`}>
      <head>
        <link rel="dns-prefetch" href="https://lh3.googleusercontent.com" />
        <link
          rel="preconnect"
          href="https://lh3.googleusercontent.com"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full bg-[#09090b] text-zinc-100 antialiased selection:bg-[#ff79c6]/30 selection:text-white">
        <WeeklyLockGate>{children}</WeeklyLockGate>
      </body>
    </html>
  );
}
