import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { LoginScene, MailboxIcon } from "@/components/admin/login-scene";
import { SESSION_COOKIE } from "@/lib/admin-config";
import { env } from "@/lib/env";
import { findSession } from "@/lib/session";

export default async function LoginPage() {
  const { ADMIN_PATH, MAIL_DOMAIN, TURNSTILE_SITE_KEY } = env();
  const base = `/${ADMIN_PATH}`;
  if (await findSession((await cookies()).get(SESSION_COOKIE)?.value)) redirect(base);
  return (
    <main className="relative grid min-h-dvh place-items-center bg-[#0b1026] p-4">
      <LoginScene />
      <div className="relative flex w-full max-w-sm flex-col items-center">
        <MailboxIcon />
        <LoginForm base={base} domain={MAIL_DOMAIN} siteKey={TURNSTILE_SITE_KEY} />
      </div>
    </main>
  );
}
