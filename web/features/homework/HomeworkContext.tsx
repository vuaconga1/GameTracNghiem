'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';

import {
  consumeHomeworkPopupOnLogin,
  hasHomeworkPopupOnLogin,
} from './homeworkLoginPopup';

export const HOMEWORK_REFRESH_EVENT = 'homework:refresh';

export type HomeworkInboxItem = {
  assignmentId: string;
  title: string;
  deadlineAt: string;
  deadlineDisplay: string;
  href: string;
  className: string;
  courseName: string;
  levelName: string;
  skillLabel: string | null;
  cardLabel: string;
  icon: string;
  iconClass: string;
  activityAttr: string;
  skillAttr: string | null;
  completedQuestions: number;
  totalQuestions: number;
  isOverdue: boolean;
};

type HomeworkContextValue = {
  enabled: boolean;
  loading: boolean;
  items: HomeworkInboxItem[];
  count: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  refresh: () => Promise<void>;
};

const HomeworkContext = createContext<HomeworkContextValue>({
  enabled: false,
  loading: false,
  items: [],
  count: 0,
  open: false,
  setOpen: () => {},
  refresh: async () => {},
});

function sortByDeadline(items: HomeworkInboxItem[]): HomeworkInboxItem[] {
  return [...items].sort((a, b) => {
    const deadlineDiff = Date.parse(a.deadlineAt) - Date.parse(b.deadlineAt);
    if (deadlineDiff !== 0) return deadlineDiff;
    return a.assignmentId.localeCompare(b.assignmentId);
  });
}

export function HomeworkProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [items, setItems] = useState<HomeworkInboxItem[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    if (!enabled) {
      setItems([]);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/homework/incomplete');
      const data = await res.json();
      if (!data.success) {
        setItems([]);
        return;
      }
      setItems(sortByDeadline((data.items || []) as HomeworkInboxItem[]));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refresh();
  }, [refresh, pathname]);

  useEffect(() => {
    if (!enabled || loading) return;
    if (!hasHomeworkPopupOnLogin()) return;
    consumeHomeworkPopupOnLogin();
    if (items.length > 0) setOpen(true);
  }, [enabled, loading, items.length]);

  useEffect(() => {
    if (!enabled) return;
    const onRefresh = () => {
      void refresh();
    };
    window.addEventListener(HOMEWORK_REFRESH_EVENT, onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      window.removeEventListener(HOMEWORK_REFRESH_EVENT, onRefresh);
      window.removeEventListener('focus', onRefresh);
    };
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);

  const value = useMemo<HomeworkContextValue>(
    () => ({
      enabled,
      loading,
      items,
      count: items.length,
      open,
      setOpen,
      refresh,
    }),
    [enabled, loading, items, open, refresh],
  );

  return <HomeworkContext.Provider value={value}>{children}</HomeworkContext.Provider>;
}

export function useHomework() {
  return useContext(HomeworkContext);
}

export function notifyHomeworkRefresh() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(HOMEWORK_REFRESH_EVENT));
}
