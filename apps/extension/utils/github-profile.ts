import { z } from '@sabiobra/contracts/zod';

/**
 * A GitHub profile read by code from the public REST API (ADR 0011): no sign-in and no token, so
 * only what anyone can see. The API allows any origin, so no site access is asked for.
 */
export class GithubReadError extends Error {}

const API = 'https://api.github.com';
const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

/** The login in "jrivera", "@jrivera" or a github.com address; null for anything else. */
export function githubLogin(input: string): string | null {
  const trimmed = input.trim().replace(/^@/, '');
  if (LOGIN.test(trimmed)) return trimmed;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (url.hostname.toLowerCase().replace(/^www\./, '') !== 'github.com') return null;
  const login = url.pathname.split('/')[1] ?? '';
  return LOGIN.test(login) ? login : null;
}

const userSchema = z.looseObject({
  login: z.string(),
  name: z.string().nullable(),
  bio: z.string().nullable(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  blog: z.string().nullable(),
  public_repos: z.number(),
  followers: z.number(),
  html_url: z.string(),
});

const repoSchema = z.looseObject({
  name: z.string(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  stargazers_count: z.number(),
  fork: z.boolean(),
  pushed_at: z.string().nullable(),
});

export type GithubProfile = { user: z.infer<typeof userSchema>; repos: z.infer<typeof repoSchema>[] };

async function get<T>(fetch: typeof globalThis.fetch, url: string, schema: z.ZodType<T>, login: string, signal: AbortSignal) {
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.github+json' },
    credentials: 'omit',
    signal,
  });
  if (response.status === 404) throw new GithubReadError(`GitHub has no user ${login}.`);
  if ((response.status === 403 || response.status === 429) && response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset'));
    const when =
      Number.isFinite(reset) && reset > 0
        ? new Date(reset * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : 'an hour';
    throw new GithubReadError(`GitHub allows 60 reads an hour without signing in; try again after ${when}.`);
  }
  if (!response.ok) throw new GithubReadError(`GitHub answered with an error (${response.status}). Try again later.`);
  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) throw new GithubReadError('GitHub answered with something that is not a profile.');
  return parsed.data;
}

/** The public profile and up to 30 own repositories, latest push first; forks are left out. */
export async function readGithub(login: string, fetch: typeof globalThis.fetch, signal: AbortSignal): Promise<GithubProfile> {
  const user = await get(fetch, `${API}/users/${login}`, userSchema, login, signal);
  const repos = await get(
    fetch,
    `${API}/users/${login}/repos?type=owner&sort=pushed&per_page=30`,
    z.array(repoSchema),
    login,
    signal,
  );
  return { user, repos: repos.filter((repo) => !repo.fork) };
}

/** The profile as text for the model to propose facts from; its bio is data like any page. */
export function githubText({ user, repos }: GithubProfile): string {
  const field = (label: string, value: string | null) => (value?.trim() ? [`${label}: ${value.trim()}`] : []);
  const repoLine = (repo: GithubProfile['repos'][number]) =>
    [
      `- ${repo.name}${repo.description?.trim() ? `: ${repo.description.trim()}` : ''}`,
      ...(repo.language ? [repo.language] : []),
      ...(repo.stargazers_count > 0 ? [`${repo.stargazers_count} stars`] : []),
      ...(repo.pushed_at ? [`last push ${repo.pushed_at.slice(0, 7)}`] : []),
    ].join(' · ');
  return [
    `GitHub profile of ${user.login}${user.name ? ` (${user.name})` : ''}`,
    user.html_url,
    ...field('Bio', user.bio),
    ...field('Company', user.company),
    ...field('Location', user.location),
    ...field('Site', user.blog),
    `Public repositories: ${user.public_repos} · followers: ${user.followers}`,
    ...(repos.length > 0 ? ['', 'Own repositories, latest first:', ...repos.map(repoLine)] : []),
  ].join('\n');
}
