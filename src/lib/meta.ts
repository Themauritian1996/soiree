// Sources gratuites SANS clé : TVmaze (séries) et Wikipédia (films, jeux).
// Elles complètent les fiches (affiche, résumé, saisons, diffuseur) même sans Gemini.
import type { Item, Kind } from './types';
import { getLang } from './i18n';
import { norm } from './util';

const strip = (h = '') => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

async function getJSON(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** TVmaze — séries télé (affiche, saisons, durée, diffuseur, distribution). */
export async function tvmaze(title: string): Promise<Partial<Item> | null> {
  try {
    const s = await getJSON(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(title)}&embed[]=cast&embed[]=seasons`);
    if (!s?.id) return null;
    const cast = (s._embedded?.cast || []).slice(0, 6).map((c: any) => c.person?.name).filter(Boolean);
    const seasons = (s._embedded?.seasons || []).filter((x: any) => x.number > 0).length || undefined;
    // Anime : émission japonaise d'animation (TVmaze : langue + type/genre)
    const anime = s.language === 'Japanese' && (s.type === 'Animation' || (s.genres || []).includes('Anime')) ? true : undefined;
    return {
      anime,
      image: s.image?.original || s.image?.medium || undefined,
      year: s.premiered ? +s.premiered.slice(0, 4) : undefined,
      runtime: s.averageRuntime || s.runtime || undefined,
      seasons,
      cast: cast.length ? cast : undefined,
      tmdbRating: s.rating?.average || undefined,
      whereToWatch: s.webChannel?.name || s.network?.name || undefined,
      externalUrl: s.officialSite || s.url,
      imdbId: s.externals?.imdb || undefined,
      summaryEn: strip(s.summary) || undefined,
    } as Partial<Item>;
  } catch { return null; }
}

/** Nettoie une URL d'image : retire les paramètres utm_* (ajoutés par l'API Wikimedia
 *  depuis 2025) et rejette les SVG (logos/icônes génériques). Retourne undefined si inutilisable. */
export function cleanImg(u?: string): string | undefined {
  if (!u || /\.svg/i.test(u)) return undefined;
  try {
    const url = new URL(u);
    let changed = false;
    for (const k of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(k)) { url.searchParams.delete(k); changed = true; }
    }
    return changed ? url.toString() : u;
  } catch { return u; }
}

/** Wikipédia — image principale + résumé, dans la langue de l'app (repli EN). */
export async function wikipedia(kind: Kind, title: string, year?: number): Promise<Partial<Item> | null> {
  const tries: [string, string][] = [];
  const lang = getLang();
  const hint = (l: string) => kind === 'game' ? (l === 'fr' ? 'jeu de société' : 'board game') : kind === 'series' ? (l === 'fr' ? 'série télévisée' : 'TV series') : (l === 'fr' ? 'film' : 'film');
  for (const l of lang === 'fr' ? ['fr', 'en'] : ['en', 'fr']) tries.push([l, `${title} ${hint(l)}${year && kind !== 'game' ? ' ' + year : ''}`]);
  for (const [l, q] of tries) {
    try {
      const url = `https://${l}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=pageimages|extracts|info&inprop=url&piprop=original|thumbnail&pilicense=any&pithumbsize=600&exintro=1&explaintext=1&exsentences=3`;
      const d = await getJSON(url);
      const pages = (Object.values(d?.query?.pages || {}) as any[])
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .filter((p) => !/homonymie|disambiguation/i.test(p.title || ''));
      // Pour les jeux : n'accepter que les pages qui parlent vraiment d'un jeu
      // (évite les homonymes, ex. « Gaudí » l'architecte au lieu du jeu).
      // Mieux vaut aucune image qu'une mauvaise.
      const p = kind === 'game'
        ? pages.find((p) => /jeu de société|board game|jeu de plateau|jeu de cartes|card game/i.test(p.extract || ''))
        : pages[0];
      if (!p) continue;
      const img = cleanImg(p.thumbnail?.source || p.original?.source);
      return { image: img, wikiUrl: p.fullurl, wikiSummary: p.extract || undefined } as Partial<Item>;
    } catch { /* langue suivante */ }
  }
  return null;
}

// ---------------------------------------------------------------- Choix d'image
export interface ImageHit { url: string; from: string }
const GAME_PAGE = /jeu de (société|plateau|cartes|dés|rôle)|board ?game|card game|dice game|tabletop|party game/i;

/** Cherche plusieurs images possibles pour un titre. `failed` = au moins une source injoignable (réseau). */
export async function findImages(kind: Kind, query: string, year?: number): Promise<{ hits: ImageHit[]; failed: boolean }> {
  const q = query.trim();
  let failed = false;
  const safe = async (f: () => Promise<ImageHit[]>) => { try { return await f(); } catch { failed = true; return []; } };
  const api = (host: string, params: string) => getJSON(`https://${host}/w/api.php?action=query&format=json&origin=*&${params}`);
  const words = { fr: { game: 'jeu de société', movie: 'film', series: 'série télévisée' }, en: { game: 'board game', movie: 'film', series: 'TV series' } } as const;

  const wiki = (l: 'fr' | 'en') => safe(async () => {
    const d = await api(`${l}.wikipedia.org`, `generator=search&gsrsearch=${encodeURIComponent(`${q} ${words[l][kind]}${year && kind !== 'game' ? ` ${year}` : ''}`)}&gsrlimit=5&prop=pageimages|extracts&piprop=thumbnail|original&pilicense=any&pithumbsize=600&exintro=1&explaintext=1&exsentences=3&exlimit=5`);
    const pages = (Object.values(d?.query?.pages || {}) as any[]).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .filter((p) => kind !== 'game' || GAME_PAGE.test(`${p.title} ${p.extract || ''}`));
    const main = pages.map((p) => ({ url: cleanImg(p.thumbnail?.source || p.original?.source) || '', from: String(p.title) }));
    if (!pages[0]) return main;
    // Les autres images de la meilleure page (boîte, matériel, plateau…)
    const more = await safe(async () => {
      const m = await api(`${l}.wikipedia.org`, `generator=images&titles=${encodeURIComponent(pages[0].title)}&gimlimit=20&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=600`);
      return (Object.values(m?.query?.pages || {}) as any[]).map((p) => p.imageinfo?.[0])
        .filter((i) => i && /jpeg|png|webp/.test(i.mime) && i.width >= 200 && i.height >= 200)
        .map((i) => ({ url: cleanImg(i.thumburl || i.url) || '', from: String(pages[0].title) }));
    });
    return [...main, ...more];
  });
  const commons = () => safe(async () => {
    const d = await api('commons.wikimedia.org', `generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${q} ${words.en[kind]}`)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=600`);
    return (Object.values(d?.query?.pages || {}) as any[]).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).filter((p) => /jpeg|png|webp/.test(p.imageinfo?.[0]?.mime || ''))
      .map((p) => ({ url: cleanImg(p.imageinfo[0].thumburl || p.imageinfo[0].url) || '', from: 'Wikimedia Commons' }));
  });
  const maze = async (): Promise<ImageHit[]> => { const s = await tvmaze(q); return s?.image ? [{ url: s.image, from: 'TVmaze' }] : []; };

  const parts = await Promise.all([kind === 'series' ? maze() : [], wiki('en'), wiki('fr'), kind === 'game' ? commons() : []]);
  const seen = new Set<string>();
  const hits = parts.flat().filter((h) => h.url && !seen.has(h.url) && !!seen.add(h.url)).slice(0, 18);
  return { hits, failed };
}

/** Meilleure image automatique d'un jeu : seulement une page dont le titre correspond vraiment. */
export async function autoGameImage(item: Pick<Item, 'title' | 'originalTitle' | 'loc'>): Promise<{ image?: string; failed: boolean }> {
  const names = [...new Set([item.originalTitle, item.loc?.en?.title, item.title].filter((x): x is string => !!x))];
  let failed = false;
  for (const n of names) {
    const r = await findImages('game', n);
    failed ||= r.failed;
    const want = norm(n);
    const hit = r.hits.find((h) => { const f = norm(h.from.replace(/\(.*?\)/g, '')); return f === want; });
    if (hit) return { image: hit.url, failed };
  }
  return { failed };
}

/** Complète une fiche avec les sources gratuites (ne remplace pas ce qui existe). */
export async function freeLookup(item: Pick<Item, 'kind' | 'title' | 'year' | 'originalTitle'>): Promise<Partial<Item>> {
  const out: Partial<Item> = {};
  if (item.kind === 'series') {
    const tv = (await tvmaze(item.originalTitle || item.title)) || (item.originalTitle ? await tvmaze(item.title) : null);
    if (tv) Object.assign(out, tv);
  }
  if (!out.image || !out.wikiUrl) {
    const w = await wikipedia(item.kind, item.originalTitle || item.title, item.year);
    if (w) { if (!out.image) out.image = w.image; out.wikiUrl = w.wikiUrl; out.wikiSummary = w.wikiSummary; }
  }
  return out;
}

// ---------------------------------------------------------------- Liens utiles
/** JustWatch Canada (fonctionne en FR et EN). */
export const whereToWatchUrl = (item: Item) => `https://www.justwatch.com/ca/search?q=${encodeURIComponent(item.originalTitle || item.title)}`;

/** Ouvre un lien externe : navigateur intégré dans l'APK, nouvel onglet sur le site. */
export async function openUrl(url: string) {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url, toolbarColor: '#15111F' });
      return;
    }
  } catch { /* repli web */ }
  const w = window.open(url, '_blank', 'noopener');
  if (!w) location.href = url;
}

export function links(item: Item) {
  const q = encodeURIComponent(item.originalTitle || item.title);
  const en = getLang() === 'en';
  if (item.kind === 'game') {
    return [
      { label: en ? 'How to play (video)' : 'Comment jouer (vidéo)', url: `https://www.youtube.com/results?search_query=${q}+${en ? 'how+to+play' : 'règles+comment+jouer'}`, icon: '▶️' },
      { label: 'BoardGameGeek', url: `https://boardgamegeek.com/geeksearch.php?action=search&objecttype=boardgame&q=${q}`, icon: '🎲' },
      ...(item.wikiUrl ? [{ label: 'Wikipédia', url: item.wikiUrl, icon: '📖' }] : []),
    ];
  }
  return [
    { label: en ? 'Trailer' : 'Bande-annonce', url: `https://www.youtube.com/results?search_query=${q}+${item.year || ''}+${en ? 'trailer' : 'bande+annonce'}`, icon: '▶️' },
    { label: 'IMDb', url: item.imdbId ? `https://www.imdb.com/title/${item.imdbId}/` : `https://www.imdb.com/find/?q=${q}`, icon: '⭐' },
    { label: en ? 'Where to watch' : 'Où le voir', url: whereToWatchUrl(item), icon: '📡' },
    ...(item.wikiUrl ? [{ label: 'Wikipédia', url: item.wikiUrl, icon: '📖' }] : []),
  ];
}
