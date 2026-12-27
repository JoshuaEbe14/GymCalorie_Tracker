/**
 * On-Device Exercise Demo Clip Cache (Cache Storage API)
 *
 * Gym floors routinely have poor cellular signal. When licensed ExerciseDB or
 * MuscleWiki short looping clips are configured, this adapter caches them on
 * the device inside `evidfit-exercise-clips-v1` so demos open instantly offline.
 */

export const DEMO_CLIP_CACHE_NAME = 'evidfit-exercise-clips-v1';

export async function isDemoClipCached(url?: string): Promise<boolean> {
  if (!url || typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(DEMO_CLIP_CACHE_NAME);
    const hit = await cache.match(url);
    return Boolean(hit);
  } catch {
    return false;
  }
}

export async function cacheDemoClip(url: string): Promise<boolean> {
  if (!url || typeof caches === 'undefined') return false;
  // Never cache YouTube URLs — only licensed ExerciseDB / MuscleWiki clip URLs
  if (/youtube\.com|youtu\.be/i.test(url)) return false;
  try {
    const cache = await caches.open(DEMO_CLIP_CACHE_NAME);
    const existing = await cache.match(url);
    if (existing) return true;
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return false;
    await cache.put(url, res);
    return true;
  } catch {
    return false;
  }
}

export async function prefetchSessionDemoClips(urls: Array<string | undefined>): Promise<number> {
  const valid = urls.filter((u): u is string => Boolean(u && !/youtube\.com|youtu\.be/i.test(u)));
  if (valid.length === 0) return 0;
  let cachedCount = 0;
  for (const url of valid) {
    if (await cacheDemoClip(url)) cachedCount += 1;
  }
  return cachedCount;
}
