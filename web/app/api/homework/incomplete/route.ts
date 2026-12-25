import { NextResponse } from 'next/server';

import { publicApiErrorMessage, requireSession } from '@/lib/auth';
import { notArchived } from '@/lib/admin/notArchived';
import {
  assignmentDisplayTitle,
  computeAssignmentProgress,
  computeMultiGameAssignmentProgress,
  courseKeysForAssignment,
  homeworkPlayHref,
  type ExperienceGrantSnapshot,
} from '@/lib/classHomework';
import {
  loadHomeworkContentIndex,
  loadHomeworkCourses,
  questionCountForGameSkill,
  resolveHomeworkPlayTarget,
} from '@/lib/homeworkContent';
import { formatVnDateTime } from '@/lib/vnDateTime';
import { prisma } from '@/lib/db';
import { isStudentAccountRole, normalizeUserRole } from '@/lib/userRoles';

function errorResponse(err: unknown) {
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
      ? err.status
      : 500;
  return NextResponse.json(
    { success: false, message: publicApiErrorMessage(err) },
    { status }
  );
}

/** Incomplete homework for the logged-in student across all classes. */
export async function GET() {
  try {
    const session = await requireSession();
    if (!isStudentAccountRole(normalizeUserRole(session.role))) {
      return NextResponse.json({ success: true, items: [], count: 0 });
    }

    const memberships = await prisma.classMember.findMany({
      where: { userId: session.userId },
      select: {
        classId: true,
        class: { select: { id: true, name: true } },
      },
    });

    if (!memberships.length) {
      return NextResponse.json({ success: true, items: [], count: 0 });
    }

    const classIds = memberships.map((m) => m.classId);
    const assignments = await prisma.classAssignment.findMany({
      where: { classId: { in: classIds }, course: notArchived },
      orderBy: [{ deadlineAt: 'asc' }, { createdAt: 'asc' }],
    });

    if (!assignments.length) {
      return NextResponse.json({ success: true, items: [], count: 0 });
    }

    const courseIds = [...new Set(assignments.map((a) => a.courseId))];
    const [contentIndex, courses] = await Promise.all([
      loadHomeworkContentIndex(courseIds),
      loadHomeworkCourses(courseIds),
    ]);
    const courseById = new Map(courses.map((course) => [course.id, course]));

    const resolved = assignments.map((assignment) => {
      const target = resolveHomeworkPlayTarget(
        assignment,
        courseById.get(assignment.courseId),
        contentIndex
      );
      return { assignment, target };
    });

    const courseKeySet = new Set<string>();
    for (const a of assignments) {
      for (const key of courseKeysForAssignment(a.courseName, a.levelName)) {
        courseKeySet.add(key);
      }
    }

    const grantGames = [
      ...new Set(resolved.flatMap(({ target }) => target.gameKeys).filter(Boolean)),
    ];

    const grants = grantGames.length
      ? await prisma.experienceGrant.findMany({
          where: {
            userId: session.userId,
            course: { in: [...courseKeySet] },
            game: { in: grantGames },
          },
          select: {
            course: true,
            game: true,
            correctCount: true,
            answeredCount: true,
            createdAt: true,
          },
        })
      : [];

    const classNameById = new Map(memberships.map((m) => [m.classId, m.class.name]));

    const incomplete = [];
    for (const { assignment, target } of resolved) {
      const keys = courseKeysForAssignment(assignment.courseName, assignment.levelName);
      const grantsForGame = (gameKey: string): ExperienceGrantSnapshot[] =>
        grants
          .filter((g) => g.game === gameKey && keys.includes(g.course))
          .map((g) => ({
            correctCount: g.correctCount,
            answeredCount: g.answeredCount,
            createdAt: g.createdAt,
          }));

      const progress =
        target.kind === 'skill'
          ? computeMultiGameAssignmentProgress({
              games: target.gameKeys.map((gameKey) => ({
                grants: grantsForGame(gameKey),
                totalQuestions: questionCountForGameSkill(
                  contentIndex,
                  assignment.courseId,
                  gameKey,
                  target.skillId
                ),
              })),
              deadlineAt: assignment.deadlineAt,
            })
          : computeAssignmentProgress({
              grants: grantsForGame(assignment.gameKey),
              totalQuestions: questionCountForGameSkill(
                contentIndex,
                assignment.courseId,
                assignment.gameKey,
                assignment.skillId
              ),
              deadlineAt: assignment.deadlineAt,
            });

      if (progress.status === 'done') continue;

      const href = homeworkPlayHref({
        courseId: assignment.courseId,
        gameKey: target.kind === 'skill' ? '' : target.gameKey,
        skillId: target.skillId,
      });
      if (!href) continue;

      const gameLabel = target.kind === 'skill' ? '' : assignment.gameLabel;
      incomplete.push({
        assignmentId: assignment.id,
        classId: assignment.classId,
        className: classNameById.get(assignment.classId) || '',
        title: assignmentDisplayTitle({
          courseName: assignment.courseName,
          gameLabel,
          skillLabel: assignment.skillLabel,
        }),
        courseName: assignment.courseName,
        gameLabel,
        skillLabel: assignment.skillLabel,
        levelName: assignment.levelName,
        deadlineAt: assignment.deadlineAt.toISOString(),
        deadlineDisplay: formatVnDateTime(assignment.deadlineAt),
        href,
      });
    }

    return NextResponse.json({
      success: true,
      displayName: session.displayName,
      count: incomplete.length,
      items: incomplete,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
