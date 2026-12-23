import { isIPv6 } from "node:net";
import type { NextFunction, Request, Response } from "express";

/**
 * What address-based limits count. One IPv6 customer normally holds a whole /64, so that is one
 * client; an IPv4 address written as IPv6 stays itself.
 */
export function addressKey(ip = "unknown"): string {
  if (!isIPv6(ip)) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  const [head, tail] = ip.split("%")[0]!.split("::");
  const before = head ? head.split(":") : [];
  const after = tail ? tail.split(":") : [];
  const zeros = Array<string>(Math.max(0, 8 - before.length - after.length)).fill("0");
  const network = [...before, ...zeros, ...after].slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${network.join(":")}::/64`;
}

/**
 * TRUST_PROXY controls how Express resolves `req.ip`. Off by default: only the
 * socket address can be trusted. Behind a proxy set the hop count or its CIDR,
 * so Express walks X-Forwarded-For from the right and discards the spoofable
 * leftmost entries. `true` trusts every hop and is only safe when the proxy
 * overwrites the header instead of appending to it.
 */
export function trustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY?.trim().toLowerCase();
  if (!raw || raw === "false") return false;
  if (raw === "true") return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * Better Auth reads the client address from X-Forwarded-For. A caller can set
 * that header itself, and a multi-hop value makes Better Auth refuse to
 * resolve any address at all, collapsing every client into one rate-limit
 * bucket. Replace the header with Express's already-resolved address before
 * the auth handler runs, so the limiter keys on the real peer.
 */
export function clientIp(req: Request, _res: Response, next: NextFunction) {
  if (req.ip) req.headers["x-forwarded-for"] = req.ip;
  next();
}
