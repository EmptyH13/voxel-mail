import { expect, it } from "vitest";
import { findCode } from "@/lib/find-code";
import { dictionaries, pickLocale } from "@/lib/i18n";
import { matchTotp, totpAt } from "@/lib/totp";

it.each([
  ["Your GitHub launch code: 48151623", "48151623"],
  ["481516 is your verification code", "481516"],
  ["Tu código de verificación es 481 516. Caduca en 10 minutos.", "481516"],
  ["Enter this code: 4 8 1 5 1 6", "481516"],
  ["Your security code is G-481516", "G-481516"],
  ["Use code X7K2P9 to sign in", "X7K2P9"],
  ["© 2026 Company. Your PIN is 4815.", "4815"],
  ["Order 99887766 shipped. Security code 123456", "123456"],
])("finds the code in %j", (text, code) => expect(findCode(text)).toBe(code));

it.each([
  "Your order 99887766 has shipped",
  "Your token was revoked in 2026",
  "Use code SUMMER for 20% off. Total: $1500",
  "Security update for https://example.com/123456",
  "Hello, how are you?",
])("suggests nothing for %j", (text) => expect(findCode(text)).toBeNull());

it("picks the language the browser prefers", () => {
  expect(pickLocale("es-MX,es;q=0.9,en;q=0.8")).toBe("es");
  expect(pickLocale("en-US,en;q=0.9,es;q=0.8")).toBe("en");
  expect(pickLocale("fr-FR,es;q=0.4,en;q=0.7")).toBe("en");
  expect(pickLocale("es;q=0,fr")).toBe("en");
  expect(pickLocale(null)).toBe("en");
});

it("translates every known text", () => {
  expect(Object.keys(dictionaries.es)).toEqual(Object.keys(dictionaries.en));
});

it("matches the RFC 6238 test vector and one step around", () => {
  const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  expect(totpAt(secret, 1)).toBe("287082");
  expect(matchTotp(secret, "287082", 59_000)).toBe(1);
  expect(matchTotp(secret, "287082", 89_000)).toBe(1);
  expect(matchTotp(secret, "287082", 150_000)).toBeNull();
});
