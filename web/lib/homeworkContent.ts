import { Prisma } from '@prisma/client';

import { prisma } from '@/lib/db';
import { isSkillScopedGame } from '@/lib/gameQuestionCounts';
import { GAME_CATALOG, resolveEnabledGameKeys } from '@/lib/gameCatalog';
import { resolveQuizQuestionSkill } from '@/features/games/quiz/quizNav';
import {
  SKILL_CATALOG,
  isSkillId,
  resolveEnabledSkillIds,
  resolveGameSkillsMap,
  skillsForGame,
  type SkillId,
} from '@/lib/skillCatalog';
import { sortCoursesByLevelAndName } from '@/lib/sortCourses';

export type HomeworkCatalogGame = { key: string; label: string; slug: string };
export type HomeworkCatalogSkill = {
  id: string;
  label: string;
  shortLabel: string;
  games: HomeworkCatalogGame[];
};
export type HomeworkCatalogCourse = {
  id: string;
  name: string;
  levelName: string;
  skills: HomeworkCatalogSkill[];
  orphanGames: HomeworkCatalogGame[];
};
export type HomeworkCatalogLevel = {
  levelName: string;
  courses: HomeworkCatalogCourse[];
};

export type HomeworkCourseRef = {
  id: string;
  name: string;
  levelName: string;
  enabledGames: string[];
  enabledSkills: string[];
  gameSkills: unknown;
};

export type HomeworkContentIndex = {
  totals: Map<string, number>;
  scoped: Map<string, number>;
};

export type HomeworkPlayTarget =
  | { kind: 'game'; gameKey: string; skillId: string | null; gameKeys: string[] }
  | { kind: 'skill'; gameKey: ''; skillId: SkillId; gameKeys: string[] };

function totalKey(courseId: string, game: string) {
  return `${courseId}|${game}`;
}

function scopedKey(courseId: string, game: string, skillId: string) {
  return `${courseId}|${game}|${skillId}`;
}

export function emptyHomeworkContentIndex(): HomeworkContentIndex {
  return { totals: new Map(), scoped: new Map() };
}

export function questionCountForGameSkill(
  index: HomeworkContentIndex,
  courseId: string,
  gameKey: string,
  skillId?: string | null
): number {
  if (isSkillScopedGame(gameKey) && skillId) {
    return index.scoped.get(scopedKey(courseId, gameKey, skillId)) || 0;
  }
  return index.totals.get(totalKey(courseId, gameKey)) || 0;
}

export function playableGameKeysForSkill(
  course: HomeworkCourseRef,
  skillId: SkillId,
  index: HomeworkContentIndex
): string[] {
  const enabledSkills = resolveEnabledSkillIds(course.enabledSkills);
  if (!enabledSkills.includes(skillId)) return [];

  const gameSkills = resolveGameSkillsMap(course.gameSkills, course.enabledGames);
  const enabledGames = resolveEnabledGameKeys(course.enabledGames);

  return GAME_CATALOG.filter((game) => {
    if (!game.live || !enabledGames.includes(game.key)) return false;
    if (!skillsForGame(gameSkills[game.key]).includes(skillId)) return false;
    return questionCountForGameSkill(index, course.id, game.key, skillId) > 0;
  }).map((game) => game.key);
}

export function gameHasPlayableContent(
  course: HomeworkCourseRef,
  gameKey: string,
  skillId: string | null | undefined,
  index: HomeworkContentIndex
): boolean {
  if (!gameKey) return false;
  const enabledGames = resolveEnabledGameKeys(course.enabledGames);
  if (!enabledGames.includes(gameKey)) return false;
  const catalog = GAME_CATALOG.find((game) => game.key === gameKey);
  if (!catalog?.live) return false;
  return questionCountForGameSkill(index, course.id, gameKey, skillId) > 0;
}

export function resolveHomeworkPlayTarget(
  assignment: { courseId: string; gameKey: string; skillId: string | null },
  course: HomeworkCourseRef | null | undefined,
  index: HomeworkContentIndex
): HomeworkPlayTarget {
  const gameKey = String(assignment.gameKey || '').trim();
  const skillId = assignment.skillId;

  if (
    course &&
    skillId &&
    isSkillId(skillId) &&
    (!gameKey || !gameHasPlayableContent(course, gameKey, skillId, index))
  ) {
    const playable = playableGameKeysForSkill(course, skillId, index);
    return { kind: 'skill', gameKey: '', skillId, gameKeys: playable };
  }

  return {
    kind: 'game',
    gameKey,
    skillId,
    gameKeys: gameKey ? [gameKey] : [],
  };
}

export function totalQuestionsForTarget(
  courseId: string,
  target: HomeworkPlayTarget,
  index: HomeworkContentIndex
): number {
  return target.gameKeys.reduce(
    (sum, gameKey) =>
      sum + questionCountForGameSkill(index, courseId, gameKey, target.skillId),
    0
  );
}

function toCatalogGame(gameKey: string): HomeworkCatalogGame | null {
  const game = GAME_CATALOG.find((item) => item.key === gameKey);
  if (!game) return null;
  return { key: game.key, label: game.label, slug: game.slug };
}

export function buildHomeworkCatalog(
  levels: Array<{ levelName: string }>,
  courses: HomeworkCourseRef[],
  index: HomeworkContentIndex
): HomeworkCatalogLevel[] {
  const sorted = sortCoursesByLevelAndName(courses);

  return levels.map((level) => {
    const levelCourses = sorted.filter((course) => course.levelName === level.levelName);
    return {
      levelName: level.levelName,
      courses: levelCourses.map((course) => {
        const enabledSkills = resolveEnabledSkillIds(course.enabledSkills);
        const gameSkills = resolveGameSkillsMap(course.gameSkills, course.enabledGames);
        const enabledGames = resolveEnabledGameKeys(course.enabledGames);

        const skills = enabledSkills
          .map((skillId) => {
            const skillMeta = SKILL_CATALOG.find((skill) => skill.id === skillId);
            const games = playableGameKeysForSkill(course, skillId, index)
              .map((key) => toCatalogGame(key))
              .filter((game): game is HomeworkCatalogGame => Boolean(game));
            return {
              id: skillId,
              label: skillMeta?.label || skillId,
              shortLabel: skillMeta?.shortLabel || skillId,
              games,
            };
          })
          .filter((skill) => skill.games.length > 0);

        const assignedKeys = new Set(
          enabledSkills.flatMap((skillId) =>
            GAME_CATALOG.filter((game) => {
              if (!enabledGames.includes(game.key) || !game.live) return false;
              return skillsForGame(gameSkills[game.key]).includes(skillId);
            }).map((game) => game.key)
          )
        );

        const orphanGames = GAME_CATALOG.filter(
          (game) =>
            enabledGames.includes(game.key) &&
            game.live &&
            !assignedKeys.has(game.key) &&
            questionCountForGameSkill(index, course.id, game.key) > 0
        ).map((game) => ({
          key: game.key,
          label: game.label,
          slug: game.slug,
        }));

        return {
          id: course.id,
          name: course.name,
          levelName: course.levelName,
          skills,
          orphanGames,
        };
      }),
    };
  });
}

export async function loadHomeworkContentIndex(
  courseIds: string[]
): Promise<HomeworkContentIndex> {
  const index = emptyHomeworkContentIndex();
  const ids = [...new Set(courseIds.filter(Boolean))];
  if (!ids.length) return index;

  const [totals, scopedRows] = await Promise.all([
    prisma.question.groupBy({
      by: ['courseId', 'game'],
      where: {
        courseId: { in: ids },
        active: true,
        archivedAt: null,
      },
      _count: { _all: true },
    }),
    prisma.$queryRaw<
      Array<{ courseId: string; game: string; skill: string | null; count: number }>
    >(Prisma.sql`
      SELECT
        "courseId",
        game,
        payload->>'skill' AS skill,
        COUNT(*)::int AS count
      FROM "Question"
      WHERE active = true
        AND "archivedAt" IS NULL
        AND game IN ('quiz', 'choose_and_circle')
        AND "courseId" IN (${Prisma.join(ids)})
      GROUP BY "courseId", game, payload->>'skill'
    `),
  ]);

  for (const row of totals) {
    index.totals.set(totalKey(row.courseId, row.game), row._count._all);
  }

  for (const row of scopedRows) {
    const skillId = resolveQuizQuestionSkill(row.skill);
    if (!skillId) continue;
    const key = scopedKey(row.courseId, row.game, skillId);
    index.scoped.set(key, (index.scoped.get(key) || 0) + Number(row.count || 0));
  }

  return index;
}

export async function loadHomeworkCourses(courseIds: string[]): Promise<HomeworkCourseRef[]> {
  const ids = [...new Set(courseIds.filter(Boolean))];
  if (!ids.length) return [];
  return prisma.course.findMany({
    where: { id: { in: ids }, archivedAt: null },
    select: {
      id: true,
      name: true,
      levelName: true,
      enabledGames: true,
      enabledSkills: true,
      gameSkills: true,
    },
  });
}
