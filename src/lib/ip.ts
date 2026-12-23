export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1);
  return (headers.get("x-nf-client-connection-ip") ?? forwarded ?? "unknown").trim().slice(0, 64);
}
