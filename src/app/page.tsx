import { Home } from "@/components/public/home";
import { env } from "@/lib/env";


export default function HomePage() {
  const { MAIL_DOMAIN, TURNSTILE_SITE_KEY } = env();
  return <Home domain={MAIL_DOMAIN} siteKey={TURNSTILE_SITE_KEY} />;
}
