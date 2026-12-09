import { hashPassword } from '@/lib/auth';
import { prisma } from '@/lib/db';
import {
  fetchAllHubRoster,
  type HubRosterStudent,
} from '@/lib/hub/roster-client';

export type RosterSyncResult = {
  dryRun: boolean;
  hubTotal: number;
  active: number;
  inactive: number;
  createdUsers: number;
  updatedUsers: number;
  archivedUsers: number;
  createdClasses: number;
  membershipAdds: number;
  membershipRemoves: number;
  classes: number;
};

async function resolveCreatorUserId(): Promise<string> {
  const admin = await prisma.user.findFirst({
    where: { role: 'admin', archivedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (admin) return admin.id;
  const any = await prisma.user.findFirst({
    where: { archivedAt: null },
    select: { id: true },
  });
  if (!any) throw new Error('No user available as class creator');
  return any.id;
}

async function findClassByCode(code: string) {
  const hits = await prisma.schoolClass.findMany({
    where: {
      OR: [
        { name: code },
        { name: { startsWith: `${code} —` } },
        { name: { startsWith: `${code} -` } },
      ],
    },
    select: { id: true, name: true },
    orderBy: { createdAt: 'asc' },
  });
  return hits[0] ?? null;
}

function buildClassBlocks(students: HubRosterStudent[]) {
  const byClass = new Map<string, { username: string; displayName: string }[]>();
  for (const s of students) {
    if (s.accountStatus !== 'ACTIVE') continue;
    const displayName = (s.fullName || s.username).trim();
    for (const code of s.classCodes) {
      const list = byClass.get(code) ?? [];
      list.push({ username: s.username, displayName });
      byClass.set(code, list);
    }
  }
  return [...byClass.entries()]
    .map(([code, members]) => ({ code, name: code, students: members }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** Apply IELTS Hub roster to elearning DB. Never overwrites passwordHash. */
export async function applyIeltsRosterSync(options?: {
  dryRun?: boolean;
}): Promise<RosterSyncResult> {
  const dryRun = Boolean(options?.dryRun);
  const roster = await fetchAllHubRoster({ status: 'ALL' });
  const active = roster.filter((s) => s.accountStatus === 'ACTIVE');
  const inactive = roster.filter((s) => s.accountStatus === 'INACTIVE');
  const classes = buildClassBlocks(roster);

  const result: RosterSyncResult = {
    dryRun,
    hubTotal: roster.length,
    active: active.length,
    inactive: inactive.length,
    createdUsers: 0,
    updatedUsers: 0,
    archivedUsers: 0,
    createdClasses: 0,
    membershipAdds: 0,
    membershipRemoves: 0,
    classes: classes.length,
  };

  if (dryRun) return result;

  const creatorId = await resolveCreatorUserId();
  const uniqueActive = new Map<string, HubRosterStudent>();
  for (const s of active) uniqueActive.set(s.username.toUpperCase(), s);

  const rosterUsernames = [
    ...new Set(roster.map((s) => s.username.trim()).filter(Boolean)),
  ];
  const existingUsers: {
    id: string;
    username: string;
    role: string;
    archivedAt: Date | null;
  }[] = [];
  const CHUNK = 80;
  for (let i = 0; i < rosterUsernames.length; i += CHUNK) {
    const slice = rosterUsernames.slice(i, i + CHUNK);
    const batch = await prisma.user.findMany({
      where: {
        OR: slice.map((username) => ({
          username: { equals: username, mode: 'insensitive' as const },
        })),
      },
      select: { id: true, username: true, role: true, archivedAt: true },
    });
    existingUsers.push(...batch);
  }
  const userByUpper = new Map(
    existingUsers.map((u) => [u.username.toUpperCase(), u]),
  );

  for (const student of uniqueActive.values()) {
    const key = student.username.toUpperCase();
    const found = userByUpper.get(key);
    const displayName = (student.fullName || student.username).trim();
    if (found) {
      if (found.role !== 'admin') {
        await prisma.user.update({
          where: { id: found.id },
          data: {
            displayName,
            role: 'WewinStudent',
            archivedAt: null,
          },
        });
        result.updatedUsers += 1;
      }
      continue;
    }
    try {
      const passwordHash = await hashPassword(student.username);
      const created = await prisma.user.create({
        data: {
          username: student.username,
          displayName,
          passwordHash,
          role: 'WewinStudent',
        },
        select: { id: true, username: true, role: true, archivedAt: true },
      });
      userByUpper.set(created.username.toUpperCase(), created);
      result.createdUsers += 1;
    } catch (err) {
      // Race / case-variant unique: reload and continue
      const again = await prisma.user.findFirst({
        where: { username: { equals: student.username, mode: 'insensitive' } },
        select: { id: true, username: true, role: true, archivedAt: true },
      });
      if (!again) throw err;
      userByUpper.set(again.username.toUpperCase(), again);
      result.updatedUsers += 1;
    }
  }

  for (const s of inactive) {
    const found = userByUpper.get(s.username.toUpperCase());
    if (!found || found.role === 'admin' || found.archivedAt) continue;
    await prisma.user.update({
      where: { id: found.id },
      data: { archivedAt: new Date() },
    });
    result.archivedUsers += 1;
  }

  for (const block of classes) {
    let schoolClass = await findClassByCode(block.code);
    if (!schoolClass) {
      schoolClass = await prisma.schoolClass.create({
        data: { name: block.code, createdByUserId: creatorId },
        select: { id: true, name: true },
      });
      result.createdClasses += 1;
    }

    const desiredIds = new Set<string>();
    for (const s of block.students) {
      const u = userByUpper.get(s.username.toUpperCase());
      if (u) desiredIds.add(u.id);
    }

    const current = await prisma.classMember.findMany({
      where: { classId: schoolClass.id },
      select: { userId: true },
    });
    const currentIds = new Set(current.map((m) => m.userId));
    const toAdd = [...desiredIds].filter((id) => !currentIds.has(id));
    const toRemove = [...currentIds].filter((id) => !desiredIds.has(id));

    if (toAdd.length) {
      const r = await prisma.classMember.createMany({
        data: toAdd.map((userId) => ({ classId: schoolClass!.id, userId })),
        skipDuplicates: true,
      });
      result.membershipAdds += r.count;
    }
    if (toRemove.length) {
      const r = await prisma.classMember.deleteMany({
        where: { classId: schoolClass.id, userId: { in: toRemove } },
      });
      result.membershipRemoves += r.count;
    }
  }

  return result;
}
