import { describe, expect, it } from 'vitest';

import {
  buildHomeworkCatalog,
  emptyHomeworkContentIndex,
  gameHasPlayableContent,
  playableGameKeysForSkill,
  resolveHomeworkPlayTarget,
  type HomeworkCourseRef,
} from './homeworkContent';

function course(partial: Partial<HomeworkCourseRef> = {}): HomeworkCourseRef {
  return {
    id: 'c-u4',
    name: 'Unit 4: Remembering The Past',
    levelName: 'Lớp 9',
    enabledGames: ['grammar', 'quiz', 'choose_and_circle', 'scramble'],
    enabledSkills: ['vocabulary', 'reading', 'writing'],
    gameSkills: {
      scramble: 'vocabulary',
      quiz: ['vocabulary', 'writing'],
      choose_and_circle: 'writing',
      grammar: 'writing',
    },
    ...partial,
  };
}

describe('homework content catalog', () => {
  it('lists only games that have real questions for that skill', () => {
    const index = emptyHomeworkContentIndex();
    index.totals.set('c-u4|grammar', 42);
    index.totals.set('c-u4|quiz', 10);
    index.totals.set('c-u4|choose_and_circle', 8);
    index.totals.set('c-u4|scramble', 12);
    index.scoped.set('c-u4|quiz|vocabulary', 10);
    index.scoped.set('c-u4|choose_and_circle|reading', 8);

    const writingGames = playableGameKeysForSkill(course(), 'writing', index);
    expect(writingGames).toEqual(['grammar']);

    const catalog = buildHomeworkCatalog(
      [{ levelName: 'Lớp 9' }],
      [course()],
      index
    );
    const writing = catalog[0]?.courses[0]?.skills.find((skill) => skill.id === 'writing');
    expect(writing?.games.map((game) => game.key)).toEqual(['grammar']);
    expect(writing?.games.map((game) => game.label)).toEqual(['Ngữ pháp']);
  });

  it('treats missing or empty games as a skill-level assignment', () => {
    const index = emptyHomeworkContentIndex();
    index.totals.set('c-u4|grammar', 42);
    const target = resolveHomeworkPlayTarget(
      { courseId: 'c-u4', gameKey: '', skillId: 'writing' },
      course(),
      index
    );
    expect(target).toEqual({
      kind: 'skill',
      gameKey: '',
      skillId: 'writing',
      gameKeys: ['grammar'],
    });
  });

  it('falls back to the skill page when an assigned game has no content', () => {
    const index = emptyHomeworkContentIndex();
    index.totals.set('c-u4|grammar', 42);
    expect(
      gameHasPlayableContent(course(), 'choose_and_circle', 'writing', index)
    ).toBe(false);

    const target = resolveHomeworkPlayTarget(
      { courseId: 'c-u4', gameKey: 'choose_and_circle', skillId: 'writing' },
      course(),
      index
    );
    expect(target.kind).toBe('skill');
    expect(target.gameKeys).toEqual(['grammar']);
  });
});
