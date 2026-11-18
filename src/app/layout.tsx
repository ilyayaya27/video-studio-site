import type { Metadata, Viewport } from "next";
import "./fonts.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "eyecatcher — видеостудия для блогеров",
  description:
    "Съёмка видео для блога, видеоподкасты, интервью и монтаж.",
  // Keep the test site out of search indexes. Tailscale controls network access.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#252723" };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
