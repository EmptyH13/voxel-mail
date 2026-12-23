import "server-only";
import { db } from "./db";

export const AUDIT_ACTIONS = {
  login: "Signed in",
  login_failed: "Failed sign-in",
  login_locked: "Sign-in locked for new devices",
  logout: "Signed out",
  admin_provisioned: "Admin created or reset",
  password_change: "Password changed",
  mailbox_create: "Address created",
  mailbox_update: "Address changed",
  mailbox_delete: "Address deleted",
  messages_delete: "Messages deleted",
  mailbox_empty: "Inbox emptied",
  account_create: "Account created",
  account_update: "Account edited",
  account_delete: "Account deleted",
  account_reveal: "Secret revealed",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export async function audit(entry: {
  action: AuditAction;
  adminId?: string | null;
  ip?: string | null;
  targetType?: string;
  targetId?: string;
  meta?: Record<string, string | number | boolean | null>;
}) {
  await db().auditLog.create({ data: entry });
}
