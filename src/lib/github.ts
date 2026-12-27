/**
 * Public GitHub activity, read once while the site is built (nothing is fetched
 * by visitors). Each part is null when GitHub can't be reached: the section
 * then leaves it out and the build goes on.
 */
const USER = 'sam-eah';

export interface Day {
  date: string; // YYYY-MM-DD
  level: number; // 0 (nothing) to 4
}
export interface Calendar {
  total: number;
  days: Day[];
}
export interface Commit {
  date: Date;
  repo: string;
  message: string;
  url: string;
}

// set by the deploy workflow; optional locally
const token = process.env.GITHUB_TOKEN;

async function request(url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { 'User-Agent': 'astro-build', ...(token && { Authorization: `Bearer ${token}` }) },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`${res.status} on ${new URL(url).pathname}`);
  return res;
}

const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

/** The official API, which only answers with a token. */
async function calendarFromApi(): Promise<Calendar> {
  const query = `{ user(login: "${USER}") { contributionsCollection { contributionCalendar {
    totalContributions weeks { contributionDays { date contributionLevel } } } } } }`;
  const res = await request('https://api.github.com/graphql', { method: 'POST', body: JSON.stringify({ query }) });
  const calendar = (await res.json()).data.user.contributionsCollection.contributionCalendar;
  return {
    total: calendar.totalContributions,
    days: calendar.weeks.flatMap((week: any) =>
      week.contributionDays.map((day: any) => ({ date: day.date, level: LEVELS.indexOf(day.contributionLevel) })),
    ),
  };
}

/** Without a token: the public fragment that GitHub profiles are made of. */
async function calendarFromProfile(): Promise<Calendar> {
  const res = await fetch(`https://github.com/users/${USER}/contributions`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${res.status} on the contributions fragment`);
  const html = await res.text();
  const days = [...html.matchAll(/data-date="([\d-]+)"[^>]*data-level="(\d)"/g)]
    .map(([, date, level]) => ({ date, level: +level }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const total = html.match(/([\d,]+)\s+contributions?\s+in the last year/)?.[1];
  if (!days.length || !total) throw new Error('unexpected contributions fragment');
  return { total: +total.replaceAll(',', ''), days };
}

async function fetchCommits(): Promise<Commit[]> {
  const query = `author:${USER}+merge:false+is:public&sort=author-date&order=desc&per_page=5`;
  const { items } = await (await request(`https://api.github.com/search/commits?q=${query}`)).json();
  return items.map((item: any) => ({
    date: new Date(item.commit.author.date),
    repo: item.repository.name,
    message: item.commit.message.split('\n')[0],
    url: item.html_url,
  }));
}

function orNull<T>(what: string, promise: Promise<T>): Promise<T | null> {
  return promise.catch((error) => {
    console.warn(`[github] no ${what}: ${error.message}`);
    return null;
  });
}

const load = () =>
  Promise.all([
    orNull('contributions', token ? calendarFromApi().catch(calendarFromProfile) : calendarFromProfile()),
    orNull('commits', fetchCommits()),
  ]).then(([calendar, commits]) => ({ calendar, commits }));

let activity: ReturnType<typeof load> | undefined;
/** Cached, so the dev server doesn't ask GitHub again on every reload. */
export const getActivity = () => (activity ??= load());
