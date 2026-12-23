const TURNSTILE = "https://challenges.cloudflare.com";

// Email iframes inherit this policy, so it has to allow their inline styles and the images the reader asks for.
// Their own stricter policy (mail-html.ts) still blocks scripts and remote images.
export function contentSecurityPolicy(nonce: string, development: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https: http:",
    "font-src 'self'",
    `connect-src 'self' ${TURNSTILE}`,
    `frame-src 'self' ${TURNSTILE}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
