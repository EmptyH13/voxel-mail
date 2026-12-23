import "server-only";
import { headers } from "next/headers";
import type { Locale } from "./i18n";

// The proxy sets this header on every page: English in the panel, the visitor's language elsewhere.
export const requestLocale = async (): Promise<Locale> =>
  (await headers()).get("x-locale") === "es" ? "es" : "en";
