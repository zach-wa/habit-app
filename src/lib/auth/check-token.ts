import "server-only";
import { timingSafeEqual } from "node:crypto";

// Single shared secret authorizes both the web client and the Siri
// endpoint (brief §2). Constant-time comparison so response timing can't
// leak how much of the token matched.
export function isAuthorized(token: string | null): boolean {
  const expected = process.env.APP_TOKEN;
  if (!expected || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
