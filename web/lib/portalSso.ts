import { SignJWT, jwtVerify } from 'jose';

import { prisma } from './db';
import { hashPassword } from './auth';
import { findUserByUsername } from './findUserByUsername';
import type { SessionPayload } from './session';
import { normalizeUserRole } from './userRoles';

export const PORTAL_SSO_MAX_AGE_SEC = 180;

export type PortalSsoClaims = {
  sid: string;
  name: string;
  pwd: string;
};

function portalSsoSecretKey() {
  const secret = process.env.PORTAL_SSO_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('PORTAL_SSO_SECRET is missing or too short');
  }
  return new TextEncoder().encode(secret);
}

/** Issue a short-lived HS256 JWT (tests / internal tools). */
export async function sealPortalSsoToken(
  claims: PortalSsoClaims,
  maxAgeSec = PORTAL_SSO_MAX_AGE_SEC
): Promise<string> {
  const sid = claims.sid.trim();
  const pwd = claims.pwd.trim();
  const name = (claims.name || sid).trim() || sid;
  if (!sid || !pwd) {
    throw new Error('sid and pwd are required');
  }

  return new SignJWT({ sid, name, pwd })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSec}s`)
    .sign(portalSsoSecretKey());
}

export async function verifyPortalSsoToken(token: string): Promise<PortalSsoClaims | null> {
  const result = await verifyPortalSsoTokenDetailed(token);
  return result.ok ? result.claims : null;
}

export type PortalSsoVerifyFailure = 'missing' | 'expired' | 'invalid';

/** Like verifyPortalSsoToken but returns why verification failed (for redirects). */
export async function verifyPortalSsoTokenDetailed(
  token: string
): Promise<{ ok: true; claims: PortalSsoClaims } | { ok: false; reason: PortalSsoVerifyFailure }> {
  const raw = String(token || '').trim();
  if (!raw) return { ok: false, reason: 'missing' };

  try {
    const { payload } = await jwtVerify(raw, portalSsoSecretKey(), {
      algorithms: ['HS256'],
      clockTolerance: 60,
    });
    const sid = typeof payload.sid === 'string' ? payload.sid.trim() : '';
    const pwd = typeof payload.pwd === 'string' ? payload.pwd.trim() : '';
    const nameRaw = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!sid || !pwd) return { ok: false, reason: 'invalid' };
    return { ok: true, claims: { sid, name: nameRaw || sid, pwd } };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : '';
    if (code === 'ERR_JWT_EXPIRED') return { ok: false, reason: 'expired' };
    return { ok: false, reason: 'invalid' };
  }
}

/**
 * Find or create student by portal SID (= username).
 * First SSO: create account with portal access code as password.
 * Later SSO: refresh displayName + portalLinkedAt only — keep game password
 * so students can change it and still log in from the web.
 * Refuses to touch admin accounts.
 */
export async function upsertPortalStudent(claims: PortalSsoClaims): Promise<SessionPayload> {
  const username = claims.sid.trim();
  const displayName = (claims.name || username).trim() || username;
  const password = claims.pwd.trim();
  if (!username || !password) {
    throw Object.assign(new Error('Token SSO thiếu sid hoặc pwd'), { status: 400 });
  }

  const existing = await findUserByUsername(username);
  if (existing?.role === 'admin') {
    throw Object.assign(new Error('Không thể đăng nhập SSO vào tài khoản quản trị'), {
      status: 403,
    });
  }
  if (existing?.archivedAt) {
    throw Object.assign(new Error('Tài khoản đã bị vô hiệu hóa'), { status: 403 });
  }

  const portalLinkedAt = new Date();

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { displayName, portalLinkedAt },
      })
    : await prisma.user.create({
        data: {
          username,
          displayName,
          passwordHash: await hashPassword(password),
          role: 'WewinStudent',
          portalLinkedAt,
        },
      });

  return {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    role: normalizeUserRole(user.role),
  };
}
