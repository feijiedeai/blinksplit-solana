import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";
import { SolanaProviders } from "@/components/SolanaProviders";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BlinkSplit · Solana Locked-FX Bill Splitting & Blinks",
  description:
    "Consumer-grade Solana bill splitting and shareable Solana Blinks with live CoinGecko API market data, Volatility Shield, and instant Solscan receipts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="terminal-backdrop font-sans text-slate-100 antialiased selection:bg-[#14F195]/25 selection:text-[#14F195]">
        <SolanaProviders>{children}</SolanaProviders>
      </body>
    </html>
  );
}
