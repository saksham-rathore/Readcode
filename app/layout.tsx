import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Sans } from "next/font/google";
import "./globals.css";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
  style: "normal",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: "500",
  style: "normal",
});

export const metadata: Metadata = {
  title: "readcode — Your AI coding workspace",
  description: "Explore projects, understand code, and make your next move with an AI coding partner.",
  applicationName: "readcode",
  openGraph: {
    title: "readcode — Your AI coding workspace",
    description: "Explore projects, understand code, and make your next move with an AI coding partner.",
    siteName: "readcode",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${geist.variable} ${geistMono.variable} ${instrumentSans.variable}`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
