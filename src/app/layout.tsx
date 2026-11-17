import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "Koharu Reader",
  description: "Đọc truyện lướt dọc & bấm trang tối ưu cho iPhone 11, tự động đồng bộ Google Drive",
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
  themeColor: "#07070b",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${inter.variable} ${jetbrainsMono.variable} dark h-full`}>
      <body className="min-h-full bg-[#07070b] text-zinc-100 antialiased selection:bg-rose-500/30">
        {children}
      </body>
    </html>
  );
}
