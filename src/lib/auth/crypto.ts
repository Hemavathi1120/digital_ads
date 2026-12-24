import crypto from "node:crypto";

const FALLBACK_DEV_SECRET = "datai2i-dev-preview-hmac-key-2026";

function getSecret(): string {
  return process.env.DATAI2I_SESSION_SECRET || FALLBACK_DEV_SECRET;
}

export function hashPassword(password: string, salt?: string): string {
  const usedSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, usedSalt, 64).toString("hex");
  return `${usedSalt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface PreviewSessionPayload {
  userId: string;
  email: string;
  roleKey: string;
  exp: number;
}

export function signSessionToken(payload: PreviewSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): PreviewSessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac("sha256", getSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as PreviewSessionPayload;
    if (!parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signClientReviewToken(projectId: string): string {
  const encoded = Buffer.from(JSON.stringify({ k: "cr", p: projectId }), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSecret()).update(`cr:${encoded}`).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyClientReviewToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac("sha256", getSecret()).update(`cr:${encoded}`).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as { k?: string; p?: string };
    if (parsed.k !== "cr" || !parsed.p) return null;
    return parsed.p;
  } catch {
    return null;
  }
}

export function getClientApprovalPath(projectId: string): string {
  return `/client-review/${signClientReviewToken(projectId)}`;
}

export interface CanvasInviteTokenPayload {
  projectId: string;
  inviteId: string;
  email: string;
}

export function signCanvasInviteToken(payload: CanvasInviteTokenPayload): string {
  const encoded = Buffer.from(
    JSON.stringify({
      k: "ci",
      p: payload.projectId,
      i: payload.inviteId,
      e: payload.email.trim().toLowerCase(),
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`ci:${encoded}`)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyCanvasInviteToken(
  token: string | undefined | null
): CanvasInviteTokenPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(`ci:${encoded}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { k?: string; p?: string; i?: string; e?: string };
    if (parsed.k !== "ci" || !parsed.p || !parsed.i || !parsed.e) return null;
    return {
      projectId: parsed.p,
      inviteId: parsed.i,
      email: parsed.e.trim().toLowerCase(),
    };
  } catch {
    return null;
  }
}

export function signCanvasGuestSession(payload: CanvasInviteTokenPayload): string {
  const encoded = Buffer.from(
    JSON.stringify({
      k: "cg",
      p: payload.projectId,
      i: payload.inviteId,
      e: payload.email.trim().toLowerCase(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 14,
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`cg:${encoded}`)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyCanvasGuestSession(
  cookieVal: string | undefined | null,
  expectedInvite: CanvasInviteTokenPayload
): boolean {
  if (!cookieVal) return false;
  const parts = cookieVal.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(`cg:${encoded}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return false;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { k?: string; p?: string; i?: string; e?: string; exp?: number };
    if (parsed.k !== "cg" || !parsed.exp || Date.now() > parsed.exp) return false;
    return (
      parsed.p === expectedInvite.projectId &&
      parsed.i === expectedInvite.inviteId &&
      (parsed.e || "").toLowerCase() === expectedInvite.email.toLowerCase()
    );
  } catch {
    return false;
  }
}

