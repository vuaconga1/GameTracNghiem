'use client';

import Link from 'next/link';
import { useEffect } from 'react';

import { useI18n } from '@/components/i18n/I18nProvider';
import { formatClassLevelName } from '@/lib/i18n/translate';

import { useHomework } from './HomeworkContext';

export function HomeworkPanel() {
  const { enabled, open, setOpen, items, loading } = useHomework();
  const { t, locale } = useI18n();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!enabled || !open) return null;

  return (
    <div
      className="homework-popup-backdrop"
      role="presentation"
      onClick={() => setOpen(false)}
    >
      <div
        className="homework-popup homework-inbox"
        role="dialog"
        aria-modal="true"
        aria-labelledby="homework-popup-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="homework-popup-close"
          aria-label={t('homework.close')}
          onClick={() => setOpen(false)}
        >
          <i className="fas fa-xmark" aria-hidden="true" />
        </button>
        <h2 id="homework-popup-title">{t('homework.title')}</h2>
        {loading ? (
          <p className="homework-inbox-status">{t('homework.loading')}</p>
        ) : items.length === 0 ? (
          <p className="homework-inbox-status">{t('homework.empty')}</p>
        ) : (
          <>
            <p className="homework-inbox-status">
              {t('homework.remaining', { count: items.length })}
            </p>
            <div className="homework-inbox-list">
              {items.map((item) => {
                const progress =
                  item.totalQuestions > 0
                    ? `${item.completedQuestions}/${item.totalQuestions}`
                    : t('homework.play');
                const levelLabel = item.levelName
                  ? formatClassLevelName(item.levelName, locale)
                  : '';
                const meta = [levelLabel, item.courseName, item.skillLabel]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <Link
                    key={item.assignmentId}
                    href={item.href}
                    className="activity-card homework-inbox-card"
                    data-activity={item.activityAttr || undefined}
                    data-skill={item.skillAttr || undefined}
                    onClick={() => setOpen(false)}
                  >
                    <div className="homework-inbox-card-main">
                      <div className="activity-left">
                        <div className={`activity-icon ${item.iconClass}`}>
                          <i className={item.icon} aria-hidden="true" />
                        </div>
                        <div className="homework-inbox-card-copy">
                          <span className="activity-label">{item.cardLabel}</span>
                          {meta ? <span className="homework-inbox-meta">{meta}</span> : null}
                          <span
                            className={`homework-inbox-deadline${item.isOverdue ? ' is-overdue' : ''}`}
                          >
                            {item.isOverdue ? `${t('homework.overdue')} · ` : ''}
                            {t('homework.deadline')}: {item.deadlineDisplay}
                            {item.className ? ` · ${item.className}` : ''}
                          </span>
                        </div>
                      </div>
                      <span className="activity-progress">{progress}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
