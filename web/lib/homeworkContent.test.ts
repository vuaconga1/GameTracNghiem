import { describe, expect, it } from 'vitest';

import {
  buildHomeworkCatalog,
  emptyHomeworkContentIndex,
  gameHasPlayableContent,
  playableGameKeysForSkill,
  resolveHomeworkCompletionTarget,
  resolveHomeworkHrefTarget,
  studentVisibleActivitiesForSkill,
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

function writingIndex() {
  const index = emptyHomeworkContentIndex();
  index.totals.set('c-u4|grammar', 42);
  index.totals.set('c-u4|quiz', 10);
  index.totals.set('c-u4|choose_and_circle', 8);
  index.totals.set('c-u4|scramble', 12);
  index.scoped.set('c-u4|quiz|vocabulary', 10);
  index.scoped.set('c-u4|choose_and_circle|reading', 8);
  index.exercises.set('c-u4|grammar', [
    {
      key: 'W Exercise 14',
      label: 'Tìm và sửa lỗi sai trong câu',
      questionCount: 15,
    },
    {
      key: 'W Exercise 16',
      label: 'Sắp xếp từ thành câu hoàn chỉnh',
      questionCount: 12,
    },
  ]);
  return index;
}

describe('homework content catalog', () => {
  it('lists only games that have real questions for that skill', () => {
    const index = writingIndex();
    const writingGames = playableGameKeysForSkill(course(), 'writing', index);
    expect(writingGames).toEqual(['grammar']);

    const catalog = buildHomeworkCatalog(
      [{ levelName: 'Lớp 9' }],
      [course()],
      index
    );
    const writing = catalog[0]?.courses[0]?.skills.find((skill) => skill.id === 'writing');
    expect(writing?.games.map((game) => game.key)).toEqual([
      'grammar::W Exercise 14',
      'grammar::W Exercise 16',
    ]);
    expect(writing?.games.map((game) => game.label)).toEqual([
      'Tìm và sửa lỗi sai',
      'Sắp xếp thành câu',
    ]);
  });

  it('keeps the grammar card when a writing unit has only one exercise group', () => {
    const index = emptyHomeworkContentIndex();
    index.totals.set('c-u4|grammar', 8);
    index.exercises.set('c-u4|grammar', [
      { key: 'Ngữ pháp', label: 'Ngữ pháp', questionCount: 8 },
    ]);
    expect(studentVisibleActivitiesForSkill(course(), 'writing', index)).toEqual([
      { key: 'grammar', label: 'Ngữ pháp', slug: 'grammar' },
    ]);
  });

  it('treats missing games as a skill-level assignment', () => {
    const index = writingIndex();
    const target = resolveHomeworkCompletionTarget(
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

  it('keeps named game assignments pending even when the game has no content', () => {
    const index = writingIndex();
    expect(
      gameHasPlayableContent(course(), 'choose_and_circle', 'writing', index)
    ).toBe(false);

    const completion = resolveHomeworkCompletionTarget(
      { courseId: 'c-u4', gameKey: 'choose_and_circle', skillId: 'writing' },
      course(),
      index
    );
    expect(completion).toEqual({
      kind: 'game',
      gameKey: 'choose_and_circle',
      skillId: 'writing',
    });

    expect(
      resolveHomeworkHrefTarget(
        { courseId: 'c-u4', gameKey: 'choose_and_circle', skillId: 'writing' },
        course(),
        index
      )
    ).toEqual({ gameKey: '', skillId: 'writing' });
  });

  it('accepts student-facing writing exercise keys', () => {
    const index = writingIndex();
    expect(
      gameHasPlayableContent(course(), 'grammar::W Exercise 14', 'writing', index)
    ).toBe(true);
    expect(
      resolveHomeworkHrefTarget(
        { courseId: 'c-u4', gameKey: 'grammar::W Exercise 16', skillId: 'writing' },
        course(),
        index
      )
    ).toEqual({ gameKey: 'grammar::W Exercise 16', skillId: 'writing' });
  });
});
