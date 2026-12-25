import { beforeEach, describe, expect, it, vi } from 'vitest';

const findMany = vi.fn();

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      findMany: (...args: unknown[]) => findMany(...args),
    },
  },
}));

import {
  findUserByUsername,
  findUsernameConflict,
} from './findUserByUsername';

describe('findUserByUsername', () => {
  beforeEach(() => {
    findMany.mockReset();
  });

  it('matches username without caring about letter case', async () => {
    findMany.mockResolvedValue([
      { id: 'u1', username: 'WeWIN01-HV-1602', archivedAt: null },
    ]);

    await expect(findUserByUsername('wewin01-hv-1602')).resolves.toMatchObject({
      id: 'u1',
      username: 'WeWIN01-HV-1602',
    });
    expect(findMany).toHaveBeenCalledWith({
      where: { username: { equals: 'wewin01-hv-1602', mode: 'insensitive' } },
    });
  });

  it('ignores ILIKE false positives from underscore wildcards', async () => {
    findMany.mockResolvedValue([
      { id: 'u1', username: 'abXc', archivedAt: null },
      { id: 'u2', username: 'ab_c', archivedAt: null },
    ]);

    await expect(findUserByUsername('AB_C')).resolves.toMatchObject({ id: 'u2' });
  });

  it('detects a case-insensitive username conflict', async () => {
    findMany.mockResolvedValue([{ id: 'other', username: 'Admin' }]);
    await expect(findUsernameConflict('admin', 'self')).resolves.toMatchObject({
      id: 'other',
    });
  });
});
