import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

/** Every published post, newest first. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog');
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** Strip markdown down to plain prose (good enough for excerpts and word counts). */
function plain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[`*_~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The post's description, or the start of its first real paragraph when it has none. */
export function summary(post: Post, max = 180): string {
  if (post.data.description.trim()) return post.data.description.trim();
  const paragraph =
    (post.body ?? '')
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .find((block) => block && !/^(#|```|!\[|<|\||---|import )/.test(block)) ?? '';
  const text = plain(paragraph);
  if (text.length <= max) return text.replace(/:$/, "…");
  return text.slice(0, text.lastIndexOf(" ", max)).replace(/[,;:.]$/, "") + "…";
}

export function readingTime(post: Post): number {
  // Code blocks count too, at half weight: slower to read than prose, but often skimmed.
  const code = (post.body ?? '').match(/```[\s\S]*?```/g)?.join(' ') ?? '';
  const words = plain(post.body ?? '').split(' ').length + code.split(/\s+/).length / 2;
  return Math.max(1, Math.round(words / 220));
}

/** Posts older than this are flagged as possibly out of date. */
export function isArchived(post: Post, years = 3): boolean {
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - years);
  return (post.data.updatedDate ?? post.data.pubDate) < limit;
}

/** Display names for tag slugs (unknown slugs are shown as-is). */
const TAG_LABELS: Record<string, string> = {
  api: 'APIs',
  angular: 'Angular',
  architecture: 'Architecture',
  aws: 'AWS',
  backend: 'Backend',
  devops: 'DevOps',
  frontend: 'Frontend',
  gis: 'GIS',
  nuxt: 'Nuxt',
  performance: 'Performance',
  postgres: 'Postgres',
  python: 'Python',
  react: 'React',
  state: 'State management',
  svelte: 'Svelte',
  terraform: 'Terraform',
  typescript: 'TypeScript',
  ux: 'UX',
};
export const tagLabel = (tag: string) => TAG_LABELS[tag] ?? tag;
export const tagUrl = (tag: string) => `/blog/?tag=${encodeURIComponent(tag)}`;

/** Tags with their post count, most used first. */
export function tagCounts(posts: Post[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const post of posts) for (const tag of post.data.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || tagLabel(a[0]).localeCompare(tagLabel(b[0])));
}

/** View-transition names shared by a post's card and its page. */
export const vt = (post: Pick<Post, 'id'>, part: 'img' | 'title' | 'date') => `post-${part}-${post.id}`;
