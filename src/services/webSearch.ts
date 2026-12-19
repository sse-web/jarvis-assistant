import {isOnline} from './net';

const LIVE_RE =
  /\b(weather|forecast|news|score|price|stock)\b|\b(search for|look up|google)\b/i;

export function needsWebSearch(said: string): boolean {
  return LIVE_RE.test(said);
}

async function fetchWeather(city: string): Promise<string | null> {
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
    );
    const geo = await geoRes.json();
    const place = geo?.results?.[0];
    if (!place) return null;

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&timezone=auto`,
    );
    const w = await wRes.json();
    const c = w?.current;
    if (!c) return null;

    return `Live weather for ${place.name}, ${place.country}: ${c.temperature_2m}°C (feels like ${c.apparent_temperature}°C), humidity ${c.relative_humidity_2m}%, wind ${c.wind_speed_10m} km/h.`;
  } catch {
    return null;
  }
}

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&').trim();

// Headlines from a news RSS feed (no key needed). Drops the " - Source" ending.
export function parseHeadlines(xml: string, max = 4): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)) {
    const t = decode(m[1]).replace(/\s+-\s+[^-]+$/, '').replace(/[.!?]+$/, '').trim();
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

const FILLER = /\b(what'?s?|what is|tell me|give me|show me|read|the|latest|top|today'?s?|today|any|some|news|headlines?|about|on|for|me|please|is|are|there|new|in|from|going on)\b/gi;

async function fetchNews(said: string): Promise<string | null> {
  const topic = said.replace(FILLER, ' ').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const url = topic
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en-IN&gl=IN&ceid=IN:en`
    : 'https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, {signal: ctrl.signal});
    const heads = parseHeadlines(await res.text());
    if (!heads.length) return null;
    const words = ['First', 'Second', 'Third', 'Fourth'];
    return `${topic ? `Here is the latest on ${topic}.` : 'Here are the top headlines.'} ${heads.map((h, i) => `${words[i]}, ${h}.`).join(' ')}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchInstantAnswer(query: string): Promise<string | null> {
  try {
    const ddgRes = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
    );
    const ddg = await ddgRes.json();
    const abstract = ddg?.AbstractText || ddg?.Answer || ddg?.RelatedTopics?.[0]?.Text;
    if (abstract) return `Web result: ${abstract}`;
  } catch {}

  try {
    const clean = query
      .replace(/^(search for|look up|google)\s+/i, '')
      .replace(/[?!.]+$/, '')
      .trim();
    const wikiRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`,
    );
    if (!wikiRes.ok) return null;
    const wiki = await wikiRes.json();
    if (wiki?.extract) return `Wikipedia summary: ${wiki.extract.slice(0, 500)}`;
  } catch {}

  return null;
}

export async function getLiveWebContext(
  said: string,
): Promise<{offline: boolean; context: string | null; reply?: string}> {
  if (!(await isOnline())) {
    return {offline: true, context: null};
  }

  if (/\bnews\b|\bheadlines?\b/i.test(said)) {
    const reply = await fetchNews(said);
    return reply
      ? {offline: false, context: null, reply}
      : {offline: false, context: null, reply: "I couldn't load the news right now. Please try again in a moment."};
  }

  const weatherMatch = said.match(/\b(?:weather|forecast)(?:\s+in|\s+at|\s+for)?\s+([a-zA-Z\s]+)/i);
  if (weatherMatch) {
    const city = weatherMatch[1].replace(/\b(today|tomorrow|now|right now)\b/gi, '').trim();
    if (city) {
      const w = await fetchWeather(city);
      if (w) return {offline: false, context: w};
    }
  }

  const snippet = await fetchInstantAnswer(said);
  return {offline: false, context: snippet};
}
