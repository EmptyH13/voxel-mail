import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PanelProvider } from "@/components/admin/panel";
import { SESSION_COOKIE } from "@/lib/admin-config";
import { env } from "@/lib/env";
import { findSession } from "@/lib/session";

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const { ADMIN_PATH, MAIL_DOMAIN } = env();
  const session = await findSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect(`/${ADMIN_PATH}/login`);
  return (
    <PanelProvider
      base={`/${ADMIN_PATH}`}
      domain={MAIL_DOMAIN}
      username={session.admin.username}
      owner={session.admin.owner}
    >
      {children}
    </PanelProvider>
  );
}
