import { applyIeltsRosterSync } from '@/lib/hub/apply-roster-sync';
import { isCronRequestAuthorized } from '@/lib/speaking/sessionEndScheduler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function run(request: Request) {
  if (!isCronRequestAuthorized(request)) {
    return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  try {
    const url = new URL(request.url);
    const dryRun = url.searchParams.get('dryRun') === '1';
    const report = await applyIeltsRosterSync({ dryRun });
    return Response.json({ success: true, report });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Roster sync failed';
    console.error('[cron/sync-roster-ielts]', err);
    return Response.json({ success: false, message }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
