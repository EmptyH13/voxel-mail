import type { Metadata } from "next";
import { Jersey_15 } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const pixel = Jersey_15({ weight: "400", subsets: ["latin"], variable: "--font-jersey" });

// The CSP nonce changes on every request, so no page can be prerendered.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open your inbox",
  description: "Read the mail sent to an address on this domain. No password needed.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={pixel.variable}>
      <body>{children}</body>
    </html>
  );
}
