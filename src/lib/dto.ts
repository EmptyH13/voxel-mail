export type Visibility = "PUBLIC" | "PRIVATE";

export interface Page<T> {
  total: number;
  pageSize: number;
  items: T[];
}

export interface MailboxDto {
  id: string;
  address: string;
  visibility: Visibility;
  active: boolean;
  createdAt: string;
  messages: number;
  accounts: number;
}

export interface MessageSummaryDto {
  id: string;
  fromAddress: string;
  fromName: string | null;
  subject: string;
  receivedAt: string;
  attachments: number;
}

export interface AttachmentDto {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  status: "STORED" | "BLOCKED_TYPE" | "TOO_LARGE" | "TOO_MANY" | "STORAGE_FULL";
}

export interface MessageDto {
  id: string;
  fromAddress: string;
  fromName: string | null;
  toAddress: string;
  subject: string;
  text: string | null;
  html: string | null;
  truncated: boolean;
  receivedAt: string;
  attachments: AttachmentDto[];
}

export type SecretField = "password" | "keyRecovery" | "securityMail";

export interface AccountDto {
  id: string;
  platform: string;
  mail: string;
  notes: string | null;
  publishedAt: string;
  editedAt: string | null;
  has: Record<SecretField, boolean>;
  mailbox: { id: string; address: string; visibility: Visibility } | null;
}

export interface AuditDto {
  id: string;
  action: string;
  username: string | null;
  ip: string | null;
  meta: Record<string, string | number | boolean | null> | null;
  createdAt: string;
}

export interface StatsDto {
  activeMailboxes: number;
  mailboxes: number;
  today: number;
  messages: number;
  accounts: number;
  storageBytes: number;
  storageLimitBytes: number;
  passwordKnown: { ip: string | null; createdAt: string } | null;
  failedSignIns: { count: number; ip: string | null; createdAt: string } | null;
  lastBackup: string | null;
}

export interface AdminDto {
  id: string;
  username: string;
  owner: boolean;
  twoStep: boolean;
  createdAt: string;
  mailboxes: number;
}

export interface BlockedSenderDto {
  id: string;
  pattern: string;
  createdAt: string;
}
