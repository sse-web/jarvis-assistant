let cachedOnline: boolean | null = null;
let cachedAt = 0;
const CACHE_MS = 30_000;

export async function isOnline(timeoutMs = 2000): Promise<boolean> {
  const now = Date.now();
  if (cachedOnline !== null && now - cachedAt < CACHE_MS) {
    return cachedOnline;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch('https://clients3.google.com/generate_204', {
      method: 'HEAD',
      signal: ctrl.signal,
    });
    cachedOnline = res.status === 204 || res.ok;
    cachedAt = Date.now();
    return cachedOnline;
  } catch {
    cachedOnline = false;
    cachedAt = Date.now();
    return false;
  } finally {
    clearTimeout(timer);
  }
}
