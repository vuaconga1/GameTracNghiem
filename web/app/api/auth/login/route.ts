import { NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/auth';
import { findUserByUsername } from '@/lib/findUserByUsername';
import { setSessionCookie } from '@/lib/session';
import { recordTeacherLogin } from '@/lib/teacherAudit';
import { homeHrefForRole, normalizeUserRole } from '@/lib/userRoles';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username || '').trim();
    const password = String(body.password || '').trim();
    if (!username || !password) {
      return NextResponse.json(
        { success: false, message: 'Vui lòng nhập username và password' },
        { status: 400 }
      );
    }

    const user = await findUserByUsername(username);
    if (
      !user ||
      user.archivedAt ||
      !(await verifyPassword(password, user.passwordHash))
    ) {
      return NextResponse.json(
        { success: false, message: 'Sai username hoặc password' },
        { status: 401 }
      );
    }

    const role = normalizeUserRole(user.role);

    await setSessionCookie({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role,
    });

    await recordTeacherLogin({
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      role,
    });

    return NextResponse.json({
      success: true,
      username: user.username,
      name: user.displayName,
      role,
      homePath: homeHrefForRole(role),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi hệ thống';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
