import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { SESSION_COOKIE } from "@/lib/admin-config";
import { env } from "@/lib/env";
import { findSession } from "@/lib/session";

export default async function LoginPage() {
  const base = `/${env().ADMIN_PATH}`;
  if (await findSession((await cookies()).get(SESSION_COOKIE)?.value)) redirect(base);
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <LoginForm base={base} />
    </main>
  );
}
