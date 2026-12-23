import { isIPv6 } from "node:net";

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",").at(-1);
  return (headers.get("x-nf-client-connection-ip") ?? forwarded ?? "unknown").trim().slice(0, 64);
}

// One IPv6 customer owns a whole /64, so limits count the network and not the single address.
export function ipKey(ip: string): string {
  if (!isIPv6(ip) || ip.includes(".")) return ip;
  const [head = "", tail] = ip.toLowerCase().split("%")[0]!.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const gap = tail === undefined ? 0 : 8 - start.length - end.length;
  const groups = [...start, ...Array<string>(gap).fill("0"), ...end];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")}::/64`;
}
