import { requireAdminOrTeacher } from '@/lib/auth';
import { adminErrorResponse } from '@/lib/admin/http';
import { notArchived } from '@/lib/admin/notArchived';
import { prisma } from '@/lib/db';
import {
  buildHomeworkCatalog,
  loadHomeworkContentIndex,
} from '@/lib/homeworkContent';

/**
 * Catalog for homework picker: levels → units → skills → games that actually have content.
 */
export async function GET() {
  try {
    await requireAdminOrTeacher();

    const [levels, courses] = await Promise.all([
      prisma.classLevel.findMany({
        where: { ...notArchived, active: true },
        select: { id: true, levelName: true },
        orderBy: { levelName: 'asc' },
      }),
      prisma.course.findMany({
        where: { ...notArchived, active: true },
        select: {
          id: true,
          name: true,
          levelName: true,
          enabledGames: true,
          enabledSkills: true,
          gameSkills: true,
        },
      }),
    ]);

    const index = await loadHomeworkContentIndex(courses.map((course) => course.id));
    const items = buildHomeworkCatalog(levels, courses, index);

    return Response.json({ success: true, items });
  } catch (err) {
    return adminErrorResponse(err);
  }
}
