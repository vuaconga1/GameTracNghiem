export const HOMEWORK_LOGIN_POPUP_KEY = 'wewin.homework.showOnLogin';
export const HOMEWORK_LOGIN_POPUP_QUERY = 'homeworkPopup';

export function markHomeworkPopupOnLogin() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(HOMEWORK_LOGIN_POPUP_KEY, '1');
  } catch {
    // Ignore private-mode storage failures; query-param login still works.
  }
}

export function clearHomeworkPopupOnLogin() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(HOMEWORK_LOGIN_POPUP_KEY);
  } catch {
    // Ignore storage failures.
  }
  stripHomeworkPopupQuery();
}

export function hasHomeworkPopupOnLogin(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage.getItem(HOMEWORK_LOGIN_POPUP_KEY) === '1') return true;
  } catch {
    // Fall through to the SSO query flag.
  }
  return new URL(window.location.href).searchParams.get(HOMEWORK_LOGIN_POPUP_QUERY) === '1';
}

function stripHomeworkPopupQuery() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.get(HOMEWORK_LOGIN_POPUP_QUERY) !== '1') return;
  url.searchParams.delete(HOMEWORK_LOGIN_POPUP_QUERY);
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(window.history.state, '', next);
}

/** Clear the login popup signal after it has been handled. */
export function consumeHomeworkPopupOnLogin(): boolean {
  const pending = hasHomeworkPopupOnLogin();
  clearHomeworkPopupOnLogin();
  return pending;
}
