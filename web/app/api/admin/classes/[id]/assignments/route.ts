import { requireAdminOrTeacher } from '@/lib/auth';
import { adminErrorResponse } from '@/lib/admin/http';
import { requireClassAccess } from '@/lib/classAccess';
import { notArchived } from '@/lib/admin/notArchived';
import {
  parseHomeworkActivityKey,
  skillLabelForId,
} from '@/lib/classHomework';
import { ALL_GAME_KEYS } from '@/lib/gameCatalog';
import {
  gameHasPlayableContent,
  labelForHomeworkActivity,
  loadHomeworkContentIndex,
  playableGameKeysForSkill,
} from '@/lib/homeworkContent';
import { isSkillId, type SkillId } from '@/lib/skillCatalog';
import { recordTeacherHomeworkAssigned } from '@/lib/teacherAudit';
import { parseHoChiMinhDateTime } from '@/lib/vnDateTime';
import { prisma } from '@/lib/db';

type Params = { params: Promise<{ id: string }> };

type AssignmentInput = {
  courseId?: unknown;
  gameKey?: unknown;
  skillId?: unknown;
  deadlineAt?: unknown;
};

export async function POST(req: Request, { params }: Params) {
  try {
    const session = await requireAdminOrTeacher();
    const { id } = await params;
    const schoolClass = await requireClassAccess(session, id);
    const body = await req.json();

    const rawItems: AssignmentInput[] = Array.isArray(body.assignments)
      ? body.assignments
      : [body];

    if (!rawItems.length) {
      return Response.json(
        { success: false, message: 'Vui lòng chọn ít nhất một bài tập' },
        { status: 400 }
      );
    }

    const prepared: Array<{
      courseId: string;
      gameKey: string;
      skillId: string | null;
      deadlineAt: Date;
      levelName: string;
      courseName: string;
      gameLabel: string;
      skillLabel: string | null;
    }> = [];

    const parsedItems: Array<{
      courseId: string;
      gameKey: string;
      skillId: SkillId | null;
      deadlineAt: Date;
    }> = [];

    for (const item of rawItems) {
      const courseId = String(item.courseId || '').trim();
      const gameKey = String(item.gameKey || '').trim();
      const skillRaw = String(item.skillId || '').trim();
      const skillId = skillRaw && isSkillId(skillRaw) ? skillRaw : null;
      const deadlineAt = parseHoChiMinhDateTime(item.deadlineAt);

      if (!courseId || !deadlineAt || (!gameKey && !skillId)) {
        return Response.json(
          {
            success: false,
            message: 'Mỗi bài tập cần khóa học, phần hoặc game, và hạn nộp (giờ Việt Nam)',
          },
          { status: 400 }
        );
      }
      if (gameKey && !ALL_GAME_KEYS.includes(parseHomeworkActivityKey(gameKey).gameKey)) {
        return Response.json(
          { success: false, message: `Game không hợp lệ: ${gameKey}` },
          { status: 400 }
        );
      }

      parsedItems.push({ courseId, gameKey, skillId, deadlineAt });
    }

    const courseIds = [...new Set(parsedItems.map((item) => item.courseId))];
    const [courses, index] = await Promise.all([
      prisma.course.findMany({
        where: { id: { in: courseIds }, ...notArchived },
        select: {
          id: true,
          name: true,
          levelName: true,
          enabledGames: true,
          enabledSkills: true,
          gameSkills: true,
        },
      }),
      loadHomeworkContentIndex(courseIds),
    ]);
    const courseById = new Map(courses.map((course) => [course.id, course]));

    for (const item of parsedItems) {
      const course = courseById.get(item.courseId);
      if (!course) {
        return Response.json(
          { success: false, message: 'Không tìm thấy khóa/unit' },
          { status: 400 }
        );
      }

      if (item.gameKey) {
        if (!gameHasPlayableContent(course, item.gameKey, item.skillId, index)) {
          return Response.json(
            {
              success: false,
              message: `Game không có nội dung trong unit này: ${labelForHomeworkActivity(course, item.gameKey, item.skillId, index)}`,
            },
            { status: 400 }
          );
        }
      } else if (
        !item.skillId ||
        playableGameKeysForSkill(course, item.skillId, index).length === 0
      ) {
        return Response.json(
          {
            success: false,
            message: 'Phần đã chọn chưa có game nào để giao',
          },
          { status: 400 }
        );
      }

      prepared.push({
        courseId: course.id,
        gameKey: item.gameKey,
        skillId: item.skillId,
        deadlineAt: item.deadlineAt,
        levelName: course.levelName,
        courseName: course.name,
        gameLabel: item.gameKey
          ? labelForHomeworkActivity(course, item.gameKey, item.skillId, index)
          : '',
        skillLabel: skillLabelForId(item.skillId),
      });
    }

    const created = await prisma.$transaction(
      prepared.map((item) =>
        prisma.classAssignment.create({
          data: {
            classId: id,
            courseId: item.courseId,
            gameKey: item.gameKey,
            skillId: item.skillId,
            levelName: item.levelName,
            courseName: item.courseName,
            gameLabel: item.gameLabel,
            skillLabel: item.skillLabel,
            deadlineAt: item.deadlineAt,
            createdByUserId: session.userId,
          },
        })
      )
    );

    await recordTeacherHomeworkAssigned(
      {
        userId: session.userId,
        username: session.username,
        displayName: session.displayName,
        role: session.role,
      },
      created.map((a) => ({
        assignmentId: a.id,
        classId: schoolClass.id,
        className: schoolClass.name,
        levelName: a.levelName,
        courseName: a.courseName,
        skillLabel: a.skillLabel,
        gameLabel: a.gameLabel,
        deadlineAt: a.deadlineAt,
      })),
    );

    return Response.json({
      success: true,
      items: created.map((a) => ({
        id: a.id,
        courseId: a.courseId,
        gameKey: a.gameKey,
        skillId: a.skillId,
        levelName: a.levelName,
        courseName: a.courseName,
        gameLabel: a.gameLabel,
        skillLabel: a.skillLabel,
        deadlineAt: a.deadlineAt.toISOString(),
        createdAt: a.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return adminErrorResponse(err);
  }
}
