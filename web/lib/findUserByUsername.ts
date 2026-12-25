import { prisma } from '@/lib/db';

function normalizeUsername(value: string): string {
  return String(value || '').trim();
}

function sameUsername(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

/**
 * Prisma `mode: 'insensitive'` uses ILIKE, so `_` is a wildcard.
 * Fetch candidates, then keep exact case-insensitive matches.
 */
export async function findUsersByUsernameInsensitive(username: string) {
  const trimmed = normalizeUsername(username);
  if (!trimmed) return [];

  const rows = await prisma.user.findMany({
    where: { username: { equals: trimmed, mode: 'insensitive' } },
  });
  return rows.filter((row) => sameUsername(row.username, trimmed));
}

/** Exact match wins; otherwise a unique case-insensitive match. */
export async function findUserByUsername(username: string) {
  const trimmed = normalizeUsername(username);
  if (!trimmed) return null;

  const matches = await findUsersByUsernameInsensitive(trimmed);
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0]!;
  return matches.find((row) => row.username === trimmed) || matches[0]!;
}

export async function findUsernameConflict(username: string, exceptUserId?: string) {
  const matches = await findUsersByUsernameInsensitive(username);
  return matches.find((row) => row.id !== exceptUserId) || null;
}
