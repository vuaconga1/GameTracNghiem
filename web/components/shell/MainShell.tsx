'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useI18n } from '@/components/i18n/I18nProvider';
import { PlayerProvider } from '@/components/player/PlayerContext';
import { findGameByPathname } from '@/lib/gameCatalog';

import { AppHeader } from './AppHeader';
import { AppShell } from './AppShell';
import { GuestFormGateModal } from './GuestFormGateModal';
import { Sidebar } from './Sidebar';
import { useSidebar } from './SidebarContext';
import { TourProvider } from '@/features/tour/TourProvider';
import { HomeworkProvider } from '@/features/homework/HomeworkContext';
import { HomeworkPanel } from '@/features/homework/HomeworkPanel';

type MainShellProps = {
  displayName?: string;
  avatarUrl?: string | null;
  isAuthenticated?: boolean;
  isAdmin?: boolean;
  showHomeworkPopup?: boolean;
  homeHref?: string;
  level?: number;
  tier?: number;
  expInLevel?: number;
  expToNextLevel?: number | null;
  progressPercent?: number;
  children: React.ReactNode;
};

export function MainShell({
  displayName,
  avatarUrl = null,
  isAuthenticated = false,
  isAdmin = false,
  showHomeworkPopup = false,
  homeHref = '/',
  level,
  tier,
  expInLevel,
  expToNextLevel,
  progressPercent,
  children,
}: MainShellProps) {
  const pathname = usePathname();
  const { setOpen } = useSidebar();
  const { t } = useI18n();
  const activeGame = findGameByPathname(pathname);
  const isGamePage = Boolean(activeGame);
  const isHome = pathname === homeHref;
  const isLogistics = pathname === '/logistics' || pathname.startsWith('/logistics/');
  const isLogisticsWeek2 = pathname === '/logistics/week2' || pathname.startsWith('/logistics/week2/');
  const isLogisticsWeek3 = pathname === '/logistics/week3' || pathname.startsWith('/logistics/week3/');
  const isLogisticsWeek4 = pathname === '/logistics/week4' || pathname.startsWith('/logistics/week4/');
  const isLogisticsWeek1 =
    isLogistics && !isLogisticsWeek2 && !isLogisticsWeek3 && !isLogisticsWeek4;
  const isCoursePage = pathname === '/courses' || pathname.startsWith('/courses/');
  const isLeaderboard = pathname === '/leaderboard' || pathname.startsWith('/leaderboard/');
  const isSpeaking = pathname === '/speaking' || pathname.startsWith('/speaking/');

  const userProps = {
    displayName: displayName || t('shell.guest'),
    avatarUrl,
    isGuest: !isAuthenticated,
    level,
    tier,
    expInLevel,
    expToNextLevel,
    progressPercent,
  };

  const gameLabel = activeGame ? t(`games.${activeGame.key}`) : '';

  let sidebar: React.ReactNode = null;
  if (isGamePage && activeGame) {
    sidebar = (
      <Sidebar
        mode="game"
        {...userProps}
        gameNav={
          <>
            <Link className="nav-item" href={homeHref} onClick={() => setOpen(false)}>
              <i className="fas fa-home" />
              <span>{t('common.home')}</span>
            </Link>
            <Link className="nav-item active" href={pathname} onClick={() => setOpen(false)}>
              <i className={activeGame.icon} />
              <span>{gameLabel}</span>
            </Link>
          </>
        }
      />
    );
  } else if (isLogistics) {
    sidebar = (
      <Sidebar
        mode="game"
        {...userProps}
        gameNav={
          <>
            <Link className="nav-item" href={homeHref} onClick={() => setOpen(false)}>
              <i className="fas fa-home" />
              <span>{t('common.home')}</span>
            </Link>
            <Link
              className={`nav-item${isLogisticsWeek1 ? ' active' : ''}`}
              href="/logistics"
              onClick={() => setOpen(false)}
            >
              <i className="fas fa-truck" />
              <span>{t('logistics.week1')}</span>
            </Link>
            <Link
              className={`nav-item${isLogisticsWeek2 ? ' active' : ''}`}
              href="/logistics/week2"
              onClick={() => setOpen(false)}
            >
              <i className="fas fa-calendar-week" />
              <span>{t('logistics.week2')}</span>
            </Link>
            <Link
              className={`nav-item${isLogisticsWeek3 ? ' active' : ''}`}
              href="/logistics/week3"
              onClick={() => setOpen(false)}
            >
              <i className="fas fa-calendar-alt" />
              <span>{t('logistics.week3')}</span>
            </Link>
            <Link
              className={`nav-item${isLogisticsWeek4 ? ' active' : ''}`}
              href="/logistics/week4"
              onClick={() => setOpen(false)}
            >
              <i className="fas fa-calendar-check" />
              <span>{t('logistics.week4')}</span>
            </Link>
          </>
        }
      />
    );
  } else if (isHome) {
    sidebar = <Sidebar mode="home" {...userProps} filtersSlot={<div id="sidebar-filters-root" />} />;
  } else if (isCoursePage) {
    sidebar = (
      <Sidebar
        mode="game"
        {...userProps}
        gameNav={
          <>
            <Link className="nav-item" href={homeHref} onClick={() => setOpen(false)}>
              <i className="fas fa-home" />
              <span>{t('common.home')}</span>
            </Link>
            <Link className="nav-item active" href={pathname} onClick={() => setOpen(false)}>
              <i className="fas fa-graduation-cap" />
              <span>{t('common.courses')}</span>
            </Link>
          </>
        }
      />
    );
  } else if (isLeaderboard) {
    sidebar = (
      <Sidebar
        mode="game"
        {...userProps}
        gameNav={
          <>
            <Link className="nav-item" href={homeHref} onClick={() => setOpen(false)}>
              <i className="fas fa-home" />
              <span>{t('common.home')}</span>
            </Link>
            <Link className="nav-item active" href="/leaderboard" onClick={() => setOpen(false)}>
              <i className="fas fa-trophy" />
              <span>{t('common.leaderboard')}</span>
            </Link>
          </>
        }
      />
    );
  } else if (isSpeaking) {
    sidebar = (
      <Sidebar
        mode="game"
        {...userProps}
        gameNav={
          <>
            <Link className="nav-item" href={homeHref} onClick={() => setOpen(false)}>
              <i className="fas fa-home" />
              <span>{t('common.home')}</span>
            </Link>
            <Link className="nav-item active" href={pathname} onClick={() => setOpen(false)}>
              <i className="fas fa-microphone" />
              <span>{t('speaking.title')}</span>
            </Link>
          </>
        }
      />
    );
  }

  const homeworkEnabled = showHomeworkPopup && isAuthenticated;

  return (
    <PlayerProvider kind={isAuthenticated ? 'authenticated' : 'guest'}>
      <TourProvider>
        <HomeworkProvider enabled={homeworkEnabled}>
          <AppShell
            layout={
              isCoursePage
                ? 'course'
                : isGamePage || isLeaderboard || isLogistics || isSpeaking
                  ? 'game'
                  : 'index'
            }
            sidebar={sidebar}
            header={
              <AppHeader
                isAuthenticated={isAuthenticated}
                isAdmin={isAdmin}
                showMenu={Boolean(sidebar)}
                showHomework={homeworkEnabled}
              />
            }
          >
            {children}
          </AppShell>
          <GuestFormGateModal isGuest={!isAuthenticated} />
          <HomeworkPanel />
        </HomeworkProvider>
      </TourProvider>
    </PlayerProvider>
  );
}
