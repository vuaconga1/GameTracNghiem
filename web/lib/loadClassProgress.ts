import { prisma } from '@/lib/db';
import {
  assignmentDisplayTitle,
  computeAssignmentProgress,
  computeMultiGameAssignmentProgress,
  courseKeysForAssignment,
  gameLabelForKey,
  parseHomeworkActivityKey,
  type ExperienceGrantSnapshot,
} from '@/lib/classHomework';
import { notArchived } from '@/lib/admin/notArchived';
import {
  loadHomeworkContentIndex,
  loadHomeworkCourses,
  questionCountForGameSkill,
  resolveHomeworkCompletionTarget,
  totalQuestionsForCompletion,
} from '@/lib/homeworkContent';

type MemberUser = {
  id: string;
  displayName: string;
  username: string;
};

type AssignmentRow = {
  id: string;
  courseId: string;
  gameKey: string;
  skillId: string | null;
  levelName: string;
  courseName: string;
  gameLabel: string;
  skillLabel: string | null;
  deadlineAt: Date;
  createdAt: Date;
};

export async function loadClassProgress(classId: string) {
  const [members, assignments] = await Promise.all([
    prisma.classMember.findMany({
      where: { classId, user: notArchived },
      include: {
        user: {
          select: { id: true, displayName: true, username: true },
        },
      },
      orderBy: { user: { displayName: 'asc' } },
    }),
    prisma.classAssignment.findMany({
      where: { classId },
      orderBy: [{ deadlineAt: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  const memberUsers: MemberUser[] = members.map((m) => m.user);
  const assignmentRows: AssignmentRow[] = assignments;

  if (!memberUsers.length || !assignmentRows.length) {
    return {
      members: memberUsers,
      assignments: assignmentRows.map((a) => ({
        ...a,
        deadlineAt: a.deadlineAt.toISOString(),
        createdAt: a.createdAt.toISOString(),
        rows: [] as ReturnType<typeof buildEmptyRows>,
      })),
    };
  }

  const userIds = memberUsers.map((u) => u.id);
  const courseIds = [...new Set(assignmentRows.map((a) => a.courseId))];
  const [contentIndex, courses] = await Promise.all([
    loadHomeworkContentIndex(courseIds),
    loadHomeworkCourses(courseIds),
  ]);
  const courseById = new Map(courses.map((course) => [course.id, course]));

  const resolved = assignmentRows.map((assignment) => {
    const course = courseById.get(assignment.courseId);
    const completion = resolveHomeworkCompletionTarget(assignment, course, contentIndex);
    return { assignment, completion };
  });

  const grantGames = [
    ...new Set(
      resolved.flatMap(({ assignment, completion }) =>
        completion.kind === 'skill'
          ? completion.gameKeys
          : [parseHomeworkActivityKey(assignment.gameKey).gameKey]
      ).filter(Boolean)
    ),
  ];

  const courseKeySet = new Set<string>();
  for (const assignment of assignmentRows) {
    for (const key of courseKeysForAssignment(assignment.courseName, assignment.levelName)) {
      courseKeySet.add(key);
    }
  }

  const grants = grantGames.length
    ? await prisma.experienceGrant.findMany({
        where: {
          userId: { in: userIds },
          course: { in: [...courseKeySet] },
          game: { in: grantGames },
        },
        select: {
          userId: true,
          course: true,
          game: true,
          correctCount: true,
          answeredCount: true,
          createdAt: true,
        },
      })
    : [];

  return {
    members: memberUsers,
    assignments: resolved.map(({ assignment, completion }) => {
      const totalQuestions = totalQuestionsForCompletion(
        assignment.courseId,
        completion,
        contentIndex,
        assignment.gameKey
      );
      const gameLabel =
        completion.kind === 'skill'
          ? ''
          : assignment.gameLabel || gameLabelForKey(assignment.gameKey);
      return {
        id: assignment.id,
        courseId: assignment.courseId,
        gameKey: assignment.gameKey,
        skillId: assignment.skillId,
        levelName: assignment.levelName,
        courseName: assignment.courseName,
        gameLabel: assignment.gameLabel,
        skillLabel: assignment.skillLabel,
        deadlineAt: assignment.deadlineAt.toISOString(),
        createdAt: assignment.createdAt.toISOString(),
        totalQuestions,
        displayTitle: assignmentDisplayTitle({
          courseName: assignment.courseName,
          gameLabel,
          skillLabel: assignment.skillLabel,
        }),
        rows: memberUsers.map((user) => {
          const keys = courseKeysForAssignment(assignment.courseName, assignment.levelName);
          const grantsForGame = (gameKey: string): ExperienceGrantSnapshot[] =>
            grants
              .filter(
                (grant) =>
                  grant.userId === user.id &&
                  grant.game === gameKey &&
                  keys.includes(grant.course)
              )
              .map((grant) => ({
                correctCount: grant.correctCount,
                answeredCount: grant.answeredCount,
                createdAt: grant.createdAt,
              }));

          const progress =
            completion.kind === 'skill'
              ? computeMultiGameAssignmentProgress({
                  games: completion.gameKeys.map((gameKey) => ({
                    grants: grantsForGame(gameKey),
                    totalQuestions: questionCountForGameSkill(
                      contentIndex,
                      assignment.courseId,
                      gameKey,
                      completion.skillId
                    ),
                  })),
                  deadlineAt: assignment.deadlineAt,
                })
              : computeAssignmentProgress({
                  grants: grantsForGame(completion.gameKey),
                  totalQuestions,
                  deadlineAt: assignment.deadlineAt,
                });
          return {
            userId: user.id,
            displayName: user.displayName,
            username: user.username,
            ...progress,
            submittedAt: progress.submittedAt?.toISOString() ?? null,
          };
        }),
      };
    }),
  };
}

function buildEmptyRows() {
  return [] as Array<{
    userId: string;
    displayName: string;
    username: string;
  }>;
}
