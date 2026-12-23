import { dictionaries, type Locale } from "./i18n";

const relative = {
  en: new Intl.RelativeTimeFormat("en", { numeric: "always" }),
  es: new Intl.RelativeTimeFormat("es", { numeric: "always" }),
};
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

export function timeAgo(date: string | Date, now = Date.now(), locale: Locale = "en"): string {
  const seconds = Math.max(0, (now - new Date(date).getTime()) / 1000);
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return relative[locale].format(-Math.floor(seconds / size), unit);
  }
  return dictionaries[locale].justNow;
}

export function formatBytes(bytes: number, locale: Locale = "en"): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value.toLocaleString(locale, { maximumFractionDigits: value < 10 && unit ? 1 : 0 })} ${units[unit]}`;
}

export const formatDate = (date: string, locale: Locale = "en") =>
  new Date(date).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
