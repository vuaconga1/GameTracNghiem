import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  HOMEWORK_LOGIN_POPUP_KEY,
  consumeHomeworkPopupOnLogin,
  hasHomeworkPopupOnLogin,
  markHomeworkPopupOnLogin,
} from './homeworkLoginPopup';

function stubBrowser(href: string) {
  const store = new Map<string, string>();
  const location = new URL(href, 'http://localhost');
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
    location,
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, next: string) => {
        const resolved = new URL(next, 'http://localhost');
        location.pathname = resolved.pathname;
        location.search = resolved.search;
        location.hash = resolved.hash;
        location.href = resolved.href;
      },
    },
  });
  return { store, location };
}

describe('homework login popup flag', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows once after a password login flag is set', () => {
    const { store } = stubBrowser('http://localhost/');
    markHomeworkPopupOnLogin();
    expect(store.get(HOMEWORK_LOGIN_POPUP_KEY)).toBe('1');
    expect(hasHomeworkPopupOnLogin()).toBe(true);
    expect(consumeHomeworkPopupOnLogin()).toBe(true);
    expect(consumeHomeworkPopupOnLogin()).toBe(false);
  });

  it('shows once after an SSO redirect query flag', () => {
    const { location } = stubBrowser('http://localhost/?homeworkPopup=1&levelName=8');
    expect(consumeHomeworkPopupOnLogin()).toBe(true);
    expect(location.search).toBe('?levelName=8');
    expect(consumeHomeworkPopupOnLogin()).toBe(false);
  });
});
