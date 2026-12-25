import { Prisma } from '@prisma/client';

import { localizeExerciseTitle } from '@/features/games/localizeExerciseTitle';
import { groupGrammarExercises } from '@/features/games/grammar/grammarNav';
import { prisma } from '@/lib/db';
import {
  encodeHomeworkActivityKey,
  parseHomeworkActivityKey,
} from '@/lib/classHomework';
import { isSkillScopedGame } from '@/lib/gameQuestionCounts';
import { GAME_CATALOG, resolveEnabledGameKeys } from '@/lib/gameCatalog';
import { resolveQuizQuestionSkill } from '@/features/games/quiz/quizNav';
import vi from '@/lib/i18n/messages/vi';
import { translate } from '@/lib/i18n/translate';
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

export type HomeworkExerciseGroup = {
  key: string;
  label: string;
  questionCount: number;
};

export type HomeworkContentIndex = {
  totals: Map<string, number>;
  scoped: Map<string, number>;
  exercises: Map<string, HomeworkExerciseGroup[]>;
};

export type HomeworkHrefTarget = {
  gameKey: string;
  skillId: string | null;
};

export type HomeworkCompletionTarget =
  | { kind: 'game'; gameKey: string; skillId: string | null }
  | { kind: 'skill'; gameKey: ''; skillId: SkillId; gameKeys: string[] };

function totalKey(courseId: string, game: string) {
  return `${courseId}|${game}`;
}

function scopedKey(courseId: string, game: string, skillId: string) {
  return `${courseId}|${game}|${skillId}`;
}

function exerciseIndexKey(courseId: string, game: string) {
  return `${courseId}|${game}`;
}

function viTranslate(key: string, params?: Record<string, string | number>): string {
  return translate(vi, key, params);
}

export function studentFacingExerciseLabel(exerciseKey: string, typeLabel: string): string {
  return localizeExerciseTitle(viTranslate, exerciseKey, typeLabel);
}

export function emptyHomeworkContentIndex(): HomeworkContentIndex {
  return { totals: new Map(), scoped: new Map(), exercises: new Map() };
}

export function questionCountForGameSkill(
  index: HomeworkContentIndex,
  courseId: string,
  gameKey: string,
  skillId?: string | null
): number {
  const parsed = parseHomeworkActivityKey(gameKey);
  if (parsed.exerciseKey) {
    const groups = index.exercises.get(exerciseIndexKey(courseId, parsed.gameKey)) || [];
    const group = groups.find((item) => item.key === parsed.exerciseKey);
    if (group) return group.questionCount;
  }
  if (isSkillScopedGame(parsed.gameKey) && skillId) {
    return index.scoped.get(scopedKey(courseId, parsed.gameKey, skillId)) || 0;
  }
  return index.totals.get(totalKey(courseId, parsed.gameKey)) || 0;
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

function catalogGame(gameKey: string): HomeworkCatalogGame | null {
  const game = GAME_CATALOG.find((item) => item.key === gameKey);
  if (!game) return null;
  return { key: game.key, label: game.label, slug: game.slug };
}

/** Student course cards split writing grammar into exercise cards when there is more than one group. */
export function studentVisibleActivitiesForSkill(
  course: HomeworkCourseRef,
  skillId: SkillId,
  index: HomeworkContentIndex
): HomeworkCatalogGame[] {
  return playableGameKeysForSkill(course, skillId, index).flatMap((gameKey) => {
    const catalog = catalogGame(gameKey);
    if (!catalog) return [];
    if (skillId === 'writing' && gameKey === 'grammar') {
      const groups = index.exercises.get(exerciseIndexKey(course.id, 'grammar')) || [];
      if (groups.length > 1) {
        return groups.map((group) => ({
          key: encodeHomeworkActivityKey(gameKey, group.key),
          label: studentFacingExerciseLabel(group.key, group.label),
          slug: catalog.slug,
        }));
      }
    }
    return [catalog];
  });
}

export function gameHasPlayableContent(
  course: HomeworkCourseRef,
  gameKey: string,
  skillId: string | null | undefined,
  index: HomeworkContentIndex
): boolean {
  const parsed = parseHomeworkActivityKey(gameKey);
  if (!parsed.gameKey) return false;
  const enabledGames = resolveEnabledGameKeys(course.enabledGames);
  if (!enabledGames.includes(parsed.gameKey)) return false;
  const catalog = GAME_CATALOG.find((game) => game.key === parsed.gameKey);
  if (!catalog?.live) return false;
  if (questionCountForGameSkill(index, course.id, parsed.gameKey, skillId) <= 0) {
    return false;
  }
  if (!parsed.exerciseKey) return true;
  const groups = index.exercises.get(exerciseIndexKey(course.id, parsed.gameKey)) || [];
  return groups.some(
    (group) => group.key === parsed.exerciseKey && group.questionCount > 0
  );
}

export function labelForHomeworkActivity(
  course: HomeworkCourseRef,
  activityKey: string,
  skillId: string | null | undefined,
  index: HomeworkContentIndex
): string {
  const parsed = parseHomeworkActivityKey(activityKey);
  if (skillId && isSkillId(skillId)) {
    const match = studentVisibleActivitiesForSkill(course, skillId, index).find(
      (game) => game.key === activityKey
    );
    if (match) return match.label;
  }
  if (parsed.exerciseKey) {
    const groups = index.exercises.get(exerciseIndexKey(course.id, parsed.gameKey)) || [];
    const group = groups.find((item) => item.key === parsed.exerciseKey);
    if (group) return studentFacingExerciseLabel(group.key, group.label);
  }
  return catalogGame(parsed.gameKey)?.label || activityKey;
}

export function resolveHomeworkCompletionTarget(
  assignment: { courseId: string; gameKey: string; skillId: string | null },
  course: HomeworkCourseRef | null | undefined,
  index: HomeworkContentIndex
): HomeworkCompletionTarget {
  const parsed = parseHomeworkActivityKey(assignment.gameKey);
  const skillId = assignment.skillId;

  if (!parsed.gameKey && skillId && isSkillId(skillId) && course) {
    return {
      kind: 'skill',
      gameKey: '',
      skillId,
      gameKeys: playableGameKeysForSkill(course, skillId, index),
    };
  }

  return {
    kind: 'game',
    gameKey: parsed.gameKey,
    skillId,
  };
}

export function resolveHomeworkHrefTarget(
  assignment: { courseId: string; gameKey: string; skillId: string | null },
  course: HomeworkCourseRef | null | undefined,
  index: HomeworkContentIndex
): HomeworkHrefTarget {
  const parsed = parseHomeworkActivityKey(assignment.gameKey);
  const skillId = assignment.skillId;

  if (!parsed.gameKey) {
    return { gameKey: '', skillId };
  }

  if (
    course &&
    skillId &&
    isSkillId(skillId) &&
    !gameHasPlayableContent(course, assignment.gameKey, skillId, index)
  ) {
    return { gameKey: '', skillId };
  }

  return { gameKey: assignment.gameKey, skillId };
}

export function totalQuestionsForCompletion(
  courseId: string,
  target: HomeworkCompletionTarget,
  index: HomeworkContentIndex,
  assignedGameKey?: string
): number {
  if (target.kind === 'skill') {
    return target.gameKeys.reduce(
      (sum, gameKey) =>
        sum + questionCountForGameSkill(index, courseId, gameKey, target.skillId),
      0
    );
  }
  return questionCountForGameSkill(
    index,
    courseId,
    assignedGameKey || target.gameKey,
    target.skillId
  );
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
            const games = studentVisibleActivitiesForSkill(course, skillId, index);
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

type GrammarMetaRow = {
  courseId: string;
  hint: string | null;
  source: string | null;
  prefix: string | null;
  suffix: string | null;
};

export async function loadHomeworkContentIndex(
  courseIds: string[]
): Promise<HomeworkContentIndex> {
  const index = emptyHomeworkContentIndex();
  const ids = [...new Set(courseIds.filter(Boolean))];
  if (!ids.length) return index;

  const [totals, scopedRows, grammarRows] = await Promise.all([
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
    prisma.$queryRaw<GrammarMetaRow[]>(Prisma.sql`
      SELECT
        "courseId",
        payload->>'hint' AS hint,
        payload->>'source' AS source,
        payload->>'prefix' AS prefix,
        payload->>'suffix' AS suffix
      FROM "Question"
      WHERE active = true
        AND "archivedAt" IS NULL
        AND game = 'grammar'
        AND "courseId" IN (${Prisma.join(ids)})
      ORDER BY "courseId" ASC, "sortOrder" ASC, id ASC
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

  const grammarByCourse = new Map<string, GrammarMetaRow[]>();
  for (const row of grammarRows) {
    const list = grammarByCourse.get(row.courseId) || [];
    list.push(row);
    grammarByCourse.set(row.courseId, list);
  }
  for (const [courseId, rows] of grammarByCourse) {
    const grouped = groupGrammarExercises(
      rows.map((row) => ({
        hint: row.hint,
        source: row.source,
        prefix: row.prefix,
        suffix: row.suffix,
      }))
    );
    index.exercises.set(
      exerciseIndexKey(courseId, 'grammar'),
      grouped.map((group) => ({
        key: group.key,
        label: group.label,
        questionCount: group.questionCount,
      }))
    );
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
