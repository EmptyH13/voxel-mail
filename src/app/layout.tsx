import type { Metadata } from "next";
import { Jersey_15 } from "next/font/google";
import type { ReactNode } from "react";
import { LocaleProvider } from "@/components/locale";
import { dictionaries } from "@/lib/i18n";
import { requestLocale } from "@/lib/request-locale";
import "./globals.css";

const pixel = Jersey_15({ weight: "400", subsets: ["latin"], variable: "--font-jersey" });

// The CSP nonce changes on every request, so no page can be prerendered.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = dictionaries[await requestLocale()];
  return { title, description };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} className={pixel.variable}>
      <body>
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
