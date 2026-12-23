"use client";

import { createContext, type ReactNode, useContext, useMemo } from "react";
import { dictionaries, type Locale } from "@/lib/i18n";

const LocaleContext = createContext<Locale>("en");

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  return useMemo(() => {
    const t = dictionaries[locale];
    return { locale, t, translate: (text: string) => t.server[text] ?? text };
  }, [locale]);
}
