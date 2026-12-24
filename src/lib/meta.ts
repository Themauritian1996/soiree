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
/** Version de la recherche automatique : à augmenter quand elle s'améliore (les fiches sans bonne image sont alors reprises une fois). */
export const IMAGE_TRY = 3;
export interface ImageHit { url: string; from: string; title: string; score: number }
/** score : 3 = bon titre et bonne sorte d'image (utilisable sans demander) · 2 = titre proche · 1 = photo libre, à choisir soi-même */

const COMMONS = /upload\.wikimedia\.org\/wikipedia\/commons\//;
/** Photo libre de Wikimedia Commons : rarement la boîte ou l'affiche (plateau sur une table, acteur, logo…). */
export const isLoosePhoto = (u?: string | null) => !!u && COMMONS.test(u);
/** Image posée par la recherche fautive de la v1.16, ou photo libre : à remplacer si on trouve la vraie. */
export const isSuspectImage = (i: Pick<Item, 'image' | 'imageTry'>) => isLoosePhoto(i.image) || (i.imageTry === 2 && /upload\.wikimedia\.org/.test(i.image || ''));

/** GET JSON. Dans l'APK, passe par le réseau natif : certaines sources refusent les pages web. */
async function getAny(url: string): Promise<any> {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) return getJSON(url);
  const r = await CapacitorHttp.get({ url, headers: { Accept: 'application/json' }, connectTimeout: 12000, readTimeout: 12000 });
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
  return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
}

const EDITION = /\b(the board game|board game|the game|jeu de societe|new|nouvelle|second|2nd|3rd|4th|5th|2e|3e|revised|updated|english|french|anglais|francais|bilingual|bilingue|multilingual|version|edition|vf|en|fr)\b/g;
const EXTRA = /\b(expansion|extension|promo|pack|sleeves?|organi[sz]er|insert|playmat|mat|tokens?|coins?|dice tower|puzzle|upgrade|accessor\w+|scorepad|xxl|soundtrack|video game|jeu video|disambiguation|homonymie|franchise|season \d+)\b/;
const bare = (s: string) => norm(s.replace(/\(.*?\)|\[.*?\]/g, ' '));
const core = (s: string) => bare(s).replace(EDITION, ' ').replace(/\s+/g, ' ').trim() || bare(s);

/** Le titre trouvé est-il bien celui cherché ? 3 = même titre, 2 = proche, 0 = autre chose. */
export function titleScore(found: string, wanted: string[]): number {
  const f = core(found), full = norm(found);
  let best = 0;
  for (const w of wanted) {
    const c = core(w);
    if (!c) continue;
    if (EXTRA.test(full) && !EXTRA.test(norm(w))) { if (f.includes(c)) best = Math.max(best, 1); continue; }
    if (f === c) return 3;
    if (` ${f} `.startsWith(` ${c} `) || ` ${c} `.startsWith(` ${f} `)) best = Math.max(best, 2);
  }
  return best;
}

const SHOPS: [string, string][] = [['www.boardgamebliss.com', 'Board Game Bliss'], ['store.401games.ca', '401 Games']];

/** Cherche les couvertures possibles d'un titre (`names` : titre original, anglais, français), les plus sûres d'abord. */
export async function findImages(kind: Kind, names: string[], year?: number): Promise<{ hits: ImageHit[]; failed: boolean }> {
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 3);
  let failed = false;
  const safe = async (f: () => Promise<ImageHit[]>, optional = false) => { try { return await f(); } catch { if (!optional) failed = true; return []; } };
  const yearOk = (y?: number) => !year || !y || Math.abs(y - year) <= 1;
  const { Capacitor } = await import('@capacitor/core');
  const native = Capacitor.isNativePlatform();

  // Jeux : la photo du produit en boutique EST la boîte
  const shop = (q: string, [host, from]: [string, string]) => safe(async () => {
    const d = await getAny(`https://${host}/search/suggest.json?q=${encodeURIComponent(q)}&resources[type]=product&resources[limit]=8`);
    return (d?.resources?.results?.products || []).filter((p: any) => p?.image || p?.featured_image?.url).map((p: any): ImageHit => ({
      url: String(p.featured_image?.url || p.image).replace(/([?&])width=\d+/, '$1') + (/\?/.test(p.featured_image?.url || p.image) ? '&' : '?') + 'width=700',
      from, title: String(p.title), score: titleScore(String(p.title), wanted),
    })).filter((h: ImageHit) => h.score > 0);
  }, !native); // le site web n'a pas toujours le droit de lire ces boutiques

  // Films : affiche officielle chez Apple
  const apple = (q: string) => safe(async () => {
    const d = await getAny(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=movie&entity=movie&country=CA&limit=8`);
    return (d?.results || []).filter((r: any) => r.artworkUrl100).map((r: any): ImageHit => {
      const s = titleScore(r.trackName || '', wanted);
      return { url: r.artworkUrl100.replace(/\/\d+x\d+(bb)?\./, '/600x900bb.'), from: 'Apple TV', title: r.trackName, score: s === 3 && !yearOk(r.releaseDate ? +r.releaseDate.slice(0, 4) : undefined) ? 1 : s };
    }).filter((h: ImageHit) => h.score > 0);
  }, true);

  const maze = (q: string) => safe(async () => {
    const d = await getAny(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`);
    return (d || []).filter((r: any) => r.show?.image).slice(0, 6).map((r: any): ImageHit => {
      const s = titleScore(r.show.name || '', wanted);
      return { url: r.show.image.original || r.show.image.medium, from: 'TVmaze', title: r.show.name, score: s === 3 && !yearOk(r.show.premiered ? +r.show.premiered.slice(0, 4) : undefined) ? 1 : s };
    }).filter((h: ImageHit) => h.score > 0);
  });

  // Wikipédia : les images hébergées par la version anglaise sont les vraies couvertures et affiches ; celles de Commons, des photos libres
  const word = { game: 'board game', movie: 'film', series: 'TV series' }[kind];
  const isKind = { game: /game|jeu/i, movie: /film|movie/i, series: /series|anime|sitcom|miniseries|television/i }[kind];
  const wiki = (q: string) => safe(async () => {
    const d = await getAny(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(`${q} ${word}${year && kind !== 'game' ? ` ${year}` : ''}`)}&gsrlimit=6&prop=pageimages|description&piprop=thumbnail|original&pilicense=any&pithumbsize=600`);
    return (Object.values(d?.query?.pages || {}) as any[]).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).flatMap((p): ImageHit[] => {
      const url = cleanImg(p.thumbnail?.source || p.original?.source);
      const about = `${p.title} ${p.description || ''}`;
      const s = titleScore(p.title, wanted);
      if (!url || !s || !isKind.test(about) || /video game/i.test(p.description || '')) return [];
      const y = +(String(p.description || '').match(/\b(19|20)\d\d\b/)?.[0] || 0) || undefined;
      return [{ url, from: 'Wikipédia', title: p.title, score: isLoosePhoto(url) || (kind !== 'game' && !yearOk(y)) ? 1 : s }];
    });
  });

  const parts = await Promise.all(wanted.flatMap((q) => [
    ...(kind === 'game' ? SHOPS.map((s) => shop(q, s)) : kind === 'movie' ? [apple(q)] : [maze(q)]), wiki(q),
  ]));
  const seen = new Set<string>();
  const hits = parts.flat().filter((h) => !seen.has(h.url) && !!seen.add(h.url));
  hits.sort((a, b) => b.score - a.score); // tri stable : à score égal, boutique / affiche avant Wikipédia
  return { hits: hits.slice(0, 18), failed };
}

export const namesOf = (item: Pick<Item, 'title' | 'originalTitle' | 'loc'>) =>
  [...new Set([item.originalTitle, item.loc?.en?.title, item.title].filter((x): x is string => !!x && !!x.trim()))];

/** Complète une fiche avec les sources gratuites (ne remplace pas ce qui existe). */
export async function freeLookup(item: Pick<Item, 'kind' | 'title' | 'year' | 'originalTitle'>): Promise<Partial<Item>> {
  const out: Partial<Item> = {};
  if (item.kind === 'series') {
    const tv = (await tvmaze(item.originalTitle || item.title)) || (item.originalTitle ? await tvmaze(item.title) : null);
    if (tv) Object.assign(out, tv);
  }
  if (!out.wikiUrl) {
    const w = await wikipedia(item.kind, item.originalTitle || item.title, item.year);
    // Pas d'image d'ici : la page peut être celle d'un autre titre. findImages() vérifie le titre et la sorte d'image.
    if (w) { out.wikiUrl = w.wikiUrl; out.wikiSummary = w.wikiSummary; }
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
