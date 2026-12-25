import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const findMany = vi.fn();
const create = vi.fn();
const update = vi.fn();

vi.mock('./db', () => ({
  prisma: {
    user: {
      findMany: (...args: unknown[]) => findMany(...args),
      create: (...args: unknown[]) => create(...args),
      update: (...args: unknown[]) => update(...args),
    },
  },
}));

vi.mock('./auth', () => ({
  hashPassword: vi.fn(async (plain: string) => `hash:${plain}`),
}));

describe('portalSso', () => {
  beforeEach(() => {
    process.env.PORTAL_SSO_SECRET = 'test-portal-sso-secret-32chars!!';
    findMany.mockReset();
    create.mockReset();
    update.mockReset();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it('seals and verifies a short-lived token', async () => {
    const { sealPortalSsoToken, verifyPortalSsoToken } = await import('./portalSso');
    const token = await sealPortalSsoToken({
      sid: 'WeWIN01-HV-1602',
      name: 'Lê Quang Khôi',
      pwd: '123',
    });
    const claims = await verifyPortalSsoToken(token);
    expect(claims).toEqual({
      sid: 'WeWIN01-HV-1602',
      name: 'Lê Quang Khôi',
      pwd: '123',
    });
  });

  it('rejects forged or garbage tokens', async () => {
    const { verifyPortalSsoToken } = await import('./portalSso');
    expect(await verifyPortalSsoToken('not.a.jwt')).toBeNull();
    expect(await verifyPortalSsoToken('')).toBeNull();
  });

  it('creates a new student on first SSO', async () => {
    findMany.mockResolvedValue([]);
    create.mockResolvedValue({
      id: 'u1',
      username: 'WeWIN01-HV-1602',
      displayName: 'Lê Quang Khôi',
      role: 'WewinStudent',
    });

    const { upsertPortalStudent } = await import('./portalSso');
    const session = await upsertPortalStudent({
      sid: 'WeWIN01-HV-1602',
      name: 'Lê Quang Khôi',
      pwd: '123',
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          role: 'WewinStudent',
          portalLinkedAt: expect.any(Date),
        }),
      })
    );
    expect(session).toMatchObject({
      userId: 'u1',
      username: 'WeWIN01-HV-1602',
      displayName: 'Lê Quang Khôi',
      role: 'WewinStudent',
    });
  });

  it('updates existing student name but keeps password', async () => {
    findMany.mockResolvedValue([
      {
        id: 'u1',
        username: 'WeWIN01-HV-1602',
        displayName: 'Old',
        role: 'WewinStudent',
        archivedAt: null,
      },
    ]);
    update.mockResolvedValue({
      id: 'u1',
      username: 'WeWIN01-HV-1602',
      displayName: 'Lê Quang Khôi',
      role: 'WewinStudent',
    });

    const { upsertPortalStudent } = await import('./portalSso');
    await upsertPortalStudent({
      sid: 'WeWIN01-HV-1602',
      name: 'Lê Quang Khôi',
      pwd: '123',
    });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'u1' },
        data: {
          displayName: 'Lê Quang Khôi',
          portalLinkedAt: expect.any(Date),
        },
      })
    );
    expect(update.mock.calls[0][0].data.passwordHash).toBeUndefined();
  });

  it('refuses SSO into admin username', async () => {
    findMany.mockResolvedValue([
      {
        id: 'a1',
        username: 'admin',
        role: 'admin',
        archivedAt: null,
      },
    ]);

    const { upsertPortalStudent } = await import('./portalSso');
    await expect(
      upsertPortalStudent({ sid: 'admin', name: 'Admin', pwd: '123' })
    ).rejects.toMatchObject({ status: 403 });
  });
});
