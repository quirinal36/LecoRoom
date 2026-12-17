import type { Env } from './env'

// The works on the first screen of Let's Coding Lounge, for the classroom monitors in the tour:
// those it features first, then the newest. They are read with the lounge's publishable key, so
// its row security decides what is public, and only a title, a category and a picture leave here.
export type Work = { title: string; category: string; thumbnail: string }

const fields = 'title,category,thumbnail_url'
const shown = 'is_published=eq.true&is_restricted=eq.false&is_listed=eq.true&thumbnail_url=like.https*'
// Every visitor shares one copy, taken again after this many seconds.
const fresh = 300

async function query(
  env: Env,
  filter: string,
  limit: number,
): Promise<{ title: string; category: string; thumbnail_url: string }[]> {
  const res = await fetch(
    `${env.LOUNGE_SUPABASE_URL}/rest/v1/projects?select=${fields}&${shown}&${filter}&order=sort_at.desc.nullslast&limit=${limit}`,
    { headers: { apikey: env.LOUNGE_SUPABASE_KEY! } },
  )
  if (!res.ok) throw new Error('lounge works ' + res.status)
  return res.json()
}

export async function works(env: Env): Promise<Work[]> {
  if (!env.LOUNGE_SUPABASE_URL || !env.LOUNGE_SUPABASE_KEY) return []
  // The browser's CacheStorage type from the DOM library hides the Workers one.
  const cache = (caches as unknown as { default: Cache }).default
  const key = new Request('https://lounge-works.cache/v1')
  const hit = await cache.match(key)
  if (hit) return hit.json()
  const now = new Date().toISOString()
  const [featured, latest] = await Promise.all([
    query(env, 'featured_until=gt.' + encodeURIComponent(now), 24),
    query(env, '', 48),
  ])
  const seen = new Set<string>()
  const list: Work[] = []
  for (const w of [...featured, ...latest]) {
    if (seen.has(w.thumbnail_url) || list.length >= 48) continue
    seen.add(w.thumbnail_url)
    list.push({ title: w.title.trim(), category: w.category, thumbnail: w.thumbnail_url })
  }
  await cache.put(
    key,
    new Response(JSON.stringify(list), { headers: { 'Cache-Control': `public, max-age=${fresh}` } }),
  )
  return list
}
