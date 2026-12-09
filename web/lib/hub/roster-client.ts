/**
 * Fetch campus roster from IELTS Hub (no passwords).
 */
export type HubRosterStudent = {
  username: string;
  fullName: string | null;
  classCodes: string[];
  accountStatus: 'ACTIVE' | 'INACTIVE';
  updatedAt: string;
};

export type HubRosterPage = {
  students: HubRosterStudent[];
  nextCursor: string | null;
  count: number;
};

function hubConfig() {
  const base = (
    process.env.IELTS_HUB_BASE_URL ||
    process.env.WEWIN_IELTS_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const key = process.env.WEWIN_HUB_API_KEY?.trim() || '';
  if (!base) {
    throw new Error('Missing IELTS_HUB_BASE_URL (e.g. https://ielts.wewin.edu.vn)');
  }
  if (key.length < 16) {
    throw new Error('Missing WEWIN_HUB_API_KEY (≥16 chars, same as IELTS)');
  }
  return { base, key };
}

export async function fetchHubRosterPage(params: {
  cursor?: string | null;
  take?: number;
  status?: 'ACTIVE' | 'INACTIVE' | 'ALL';
}): Promise<HubRosterPage> {
  const { base, key } = hubConfig();
  const qs = new URLSearchParams();
  qs.set('take', String(params.take ?? 500));
  qs.set('status', params.status ?? 'ALL');
  if (params.cursor) qs.set('cursor', params.cursor);

  const res = await fetch(`${base}/api/hub/roster?${qs}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`IELTS hub roster HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as HubRosterPage;
  if (!Array.isArray(data.students)) {
    throw new Error('IELTS hub roster: invalid payload');
  }
  return data;
}

/** Paginate full roster. */
export async function fetchAllHubRoster(options?: {
  status?: 'ACTIVE' | 'INACTIVE' | 'ALL';
}): Promise<HubRosterStudent[]> {
  const out: HubRosterStudent[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const page = await fetchHubRosterPage({
      cursor,
      take: 500,
      status: options?.status ?? 'ALL',
    });
    out.push(...page.students);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}
