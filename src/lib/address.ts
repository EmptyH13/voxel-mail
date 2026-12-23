import { z } from "zod";

export const localPartSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/, "Invalid alias")
  .refine((value) => !value.includes(".."), "Invalid alias");

export function parseAddress(address: string): { localPart: string; domain: string } | null {
  const at = address.lastIndexOf("@");
  if (at < 1) return null;
  const localPart = localPartSchema.safeParse(address.slice(0, at));
  if (!localPart.success) return null;
  return { localPart: localPart.data, domain: address.slice(at + 1).trim().toLowerCase() };
}
