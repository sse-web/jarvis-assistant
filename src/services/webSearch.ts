import {isOnline} from './net';

const LIVE_RE =
  /\b(weather|temperature|rain|forecast|news|latest|current|today'?s|score|price|stock|who is|what is|when is|live)\b/i;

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
      .replace(/^(who is|what is|tell me about|search for)\s+/i, '')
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
): Promise<{offline: boolean; context: string | null}> {
  if (!(await isOnline())) {
    return {offline: true, context: null};
  }

  // Check if it's a weather query
  const weatherMatch = said.match(/\b(?:weather|temperature|forecast)(?:\s+in|\s+at|\s+for)?\s+([a-zA-Z\s]+)/i);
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
