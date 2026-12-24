// Filtrage et regroupement de la collection : logique pure (aucun état, aucune traduction).
// Toutes les lectures tolèrent les fiches v1 (champs absents) et les champs vidés (null).
import type { Item, Kind } from './types';
import { GAME_CATEGORIES, GAME_THEMES, MEDIA_GENRES, MEDIA_THEMES, MOODS, OCCASIONS, PLAY_STYLES } from './vocab';
import { norm } from './util';

export type StatusFilter = 'all' | 'owned' | 'wish' | 'sugg' | 'lent' | 'anime';
export type Group = 'type' | 'players' | 'time' | 'weight' | 'play' | 'genre' | 'decade' | 'mood' | 'format' | 'occasion' | 'theme' | 'franchise' | 'fresh' | 'alpha' | 'none';

// Libellés = clés françaises, traduites à l'affichage
export const GROUP_LABELS: Record<Group, string> = {
  type: 'Type', players: 'Joueurs', time: 'Durée', weight: 'Complexité', play: 'Style de jeu', genre: 'Genre', decade: 'Décennie', mood: 'Ambiance',
  format: 'Format', occasion: 'Occasion', theme: 'Thème', franchise: 'Franchise', fresh: 'Jamais joués', alpha: 'A → Z', none: 'Sans rangement',
};
export const groupLabel = (g: Group, kind: Kind) => (g === 'fresh' && kind !== 'game' ? 'Jamais vus' : GROUP_LABELS[g]);

export const groupsFor = (kind: Kind): Group[] => kind === 'game'
  ? ['type', 'players', 'time', 'weight', 'play', 'occasion', 'theme', 'franchise', 'fresh', 'alpha', 'none']
  : ['genre', 'decade', 'mood', 'format', 'occasion', 'theme', 'franchise', 'fresh', 'alpha', 'none'];

/** Relit le rangement enregistré : une valeur inconnue (ou absente) retombe sur le défaut. */
export function readGroups(saved: unknown): Record<Kind, Group> {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const pick = (k: Kind, d: Group) => (groupsFor(k).includes(s[k] as Group) ? (s[k] as Group) : d);
  return { game: pick('game', 'type'), movie: pick('movie', 'genre'), series: pick('series', 'genre') };
}

// ---------------------------------------------------------------- Lecture d'une fiche
export const isWish = (i: Item) => i.status === 'wishlist' || i.status === 'watchlist';
export const isSugg = (i: Item) => (i.tags || []).includes('reco-à-valider');
export const isAnime = (i: Item) => i.kind !== 'game' && (!!i.anime || (i.tags || []).includes('anime'));
export const isFresh = (i: Item) => !i.playCount && !i.lastPlayed && i.status !== 'seen';
export const playStyle = (i: Item): string | undefined => i.facets?.play || ((i.categories || []).includes('Coopératif') ? 'Coopératif' : undefined);
export const duration = (i: Item) => (i.kind === 'game' ? i.maxTime || i.minTime : i.runtime) || 0;
export const decadeOf = (i: Item) => (i.year ? Math.floor(i.year / 10) * 10 : 0);
export function playerRange(i: Item): [number, number] | null {
  const mn = i.minPlayers || i.maxPlayers, mx = i.maxPlayers || i.minPlayers;
  return mn && mx ? [mn, mx] : null;
}
/** 0 facile, 1 intermédiaire, 2 expert, 3 très lourd ; -1 inconnu. */
export const weightTier = (i: Item) => { const w = i.weight || 0; return !w ? -1 : w < 1.8 ? 0 : w < 2.6 ? 1 : w < 3.4 ? 2 : 3; };
export const WEIGHT_TIERS = [{ emoji: '🟢', label: 'Facile' }, { emoji: '🟡', label: 'Intermédiaire' }, { emoji: '🟠', label: 'Expert' }, { emoji: '🔴', label: 'Très lourd' }];

const VOCAB = [...GAME_CATEGORIES, ...MEDIA_GENRES, ...MOODS, ...OCCASIONS, ...GAME_THEMES, ...MEDIA_THEMES, ...PLAY_STYLES];
export const emojiFor = (k: string) => VOCAB.find((v) => v.key === k)?.emoji || '';

// ---------------------------------------------------------------- Statut et recherche
export function matchStatus(i: Item, s: StatusFilter) {
  switch (s) {
    case 'all': return true;
    case 'lent': return !!i.lentTo;
    case 'sugg': return isSugg(i);
    case 'anime': return isAnime(i);
    case 'owned': return i.status === 'owned' || i.status === 'seen';
    case 'wish': return isWish(i);
  }
}
export function matchQuery(i: Item, q: string, title: string) {
  const n = norm(q);
  if (!n) return true;
  return norm([i.title, title, i.originalTitle, i.designer, i.director, i.facets?.franchise, ...(i.cast || []), ...(i.categories || []), ...(i.genres || [])].join(' ')).includes(n);
}

// ---------------------------------------------------------------- Filtres : ET entre critères, OU à l'intérieur
export interface Filters {
  players: number[]; // 1 à 8 (8 = 8 et plus)
  time: number[]; // durées maximales en minutes
  weight: number[]; // paliers 0 à 3
  types: string[]; play: string[]; genres: string[]; moods: string[]; themes: string[]; occasions: string[];
  decades: number[]; formats: string[];
  fresh: boolean; anime: boolean;
}
export const noFilters = (): Filters => ({ players: [], time: [], weight: [], types: [], play: [], genres: [], moods: [], themes: [], occasions: [], decades: [], formats: [], fresh: false, anime: false });
export type ListKey = Exclude<keyof Filters, 'fresh' | 'anime'>;

export function countFilters(f: Filters) {
  return Object.values(f).reduce((n: number, v) => n + (Array.isArray(v) ? v.length : v ? 1 : 0), 0);
}
export function toggleFilter(f: Filters, key: ListKey, v: string | number): Filters {
  const cur = f[key] as (string | number)[];
  return { ...f, [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] };
}

const any = (have: string[] | null | undefined, want: string[]) => !want.length || (have || []).some((x) => want.includes(x));

export function matchFilters(i: Item, f: Filters): boolean {
  if (f.players.length) {
    const r = playerRange(i);
    if (!r || !f.players.some((n) => (n >= 8 ? r[1] >= 8 : r[0] <= n && n <= r[1]))) return false;
  }
  if (f.time.length) { const d = duration(i); if (!d || d > Math.max(...f.time)) return false; }
  if (f.weight.length && !f.weight.includes(weightTier(i))) return false;
  if (f.decades.length && !f.decades.includes(decadeOf(i))) return false;
  if (f.formats.length && !(i.format && f.formats.includes(i.format))) return false;
  if (f.play.length) { const p = playStyle(i); if (!p || !f.play.includes(p)) return false; }
  if (!any(i.categories, f.types) || !any(i.genres, f.genres) || !any(i.moods, f.moods)) return false;
  if (!any(i.facets?.themes, f.themes) || !any(i.facets?.occasions, f.occasions)) return false;
  if (f.fresh && !isFresh(i)) return false;
  if (f.anime && !isAnime(i)) return false;
  return true;
}

// ---------------------------------------------------------------- Regroupement
export interface Shelf {
  id: string;
  emoji: string;
  label: string;
  tr: 't' | 'tv' | 'raw'; // comment traduire l'étiquette
  unknown: boolean;
  order: number; // ordre logique ; 0 = classer par taille
  items: Item[];
}
type Key = Omit<Shelf, 'items'>;
const key = (label: string, emoji = '', tr: Shelf['tr'] = 't', order = 0, id = label): Key => ({ id, label, emoji, tr, order, unknown: false });
const unknown = (label: string): Key => ({ id: '?' + label, label, emoji: '❔', tr: 't', order: 0, unknown: true });
const vocab = (v: string) => key(v, emojiFor(v), 'tv');

function keysFor(i: Item, g: Group, title: string): Key[] {
  switch (g) {
    case 'type': return [i.categories?.[0] ? vocab(i.categories[0]) : unknown('À classer')];
    case 'genre': return [i.genres?.[0] ? vocab(i.genres[0]) : unknown('À classer')];
    case 'mood': return [i.moods?.[0] ? vocab(i.moods[0]) : unknown('À classer')];
    case 'occasion': return i.facets?.occasions?.length ? i.facets.occasions.map(vocab) : [unknown('À classer')];
    case 'theme': return i.facets?.themes?.length ? i.facets.themes.map(vocab) : [unknown('À classer')];
    case 'play': { const p = playStyle(i); return [p ? vocab(p) : unknown('À classer')]; }
    case 'franchise': {
      const fr = i.facets?.franchise?.trim();
      return [fr ? key(fr, '', 'raw', 0, norm(fr) || fr) : unknown('Sans franchise')];
    }
    case 'players': {
      const r = playerRange(i);
      if (!r) return [unknown('Inconnu')];
      const [mn, mx] = r;
      return [mx <= 2 ? key('Idéal à 2', '👫', 't', 1) : mn >= 4 ? key('Grand groupe (4+)', '🎉', 't', 4) : mx >= 6 ? key('De 2-3 à 6+', '👨‍👩‍👧‍👦', 't', 3) : key('2 à 5 joueurs', '🙂', 't', 2)];
    }
    case 'time': {
      const d = duration(i);
      return [!d ? unknown('Inconnue') : d <= 20 ? key('Express (≤ 20 min)', '⚡', 't', 1) : d <= 45 ? key('Courte (≤ 45 min)', '☕', 't', 2) : d <= 90 ? key('Moyenne (≤ 1 h 30)', '🕐', 't', 3) : key('Longue soirée', '🌙', 't', 4)];
    }
    case 'weight': {
      const w = weightTier(i);
      return [w < 0 ? unknown('Inconnue') : key(WEIGHT_TIERS[w].label, WEIGHT_TIERS[w].emoji, 't', w + 1)];
    }
    case 'decade': { const d = decadeOf(i); return [d ? key(`${d}s`, '', 'raw', d) : unknown('Année inconnue')]; }
    case 'format': return [i.format ? key(i.format, '', 'tv') : unknown('Sans format')];
    case 'fresh': return [isFresh(i)
      ? key(i.kind === 'game' ? 'Jamais joués' : 'Jamais vus', '', 't', 1)
      : key(i.kind === 'game' ? 'Déjà joués' : 'Déjà vus', '', 't', 2)];
    case 'alpha': return [key(norm(title)[0]?.toUpperCase() || '#', '', 'raw')];
    case 'none': return [key('', '', 'raw')];
  }
}

export function groupItems(items: Item[], g: Group, titleOf: (i: Item) => string = (i) => i.title, locale = 'fr'): Shelf[] {
  const map = new Map<string, Shelf>();
  for (const it of items) {
    for (const k of keysFor(it, g, titleOf(it))) {
      let s = map.get(k.id);
      if (!s) map.set(k.id, (s = { ...k, items: [] }));
      if (!s.items.includes(it)) s.items.push(it);
    }
  }
  const shelves = [...map.values()];
  for (const s of shelves) s.items.sort((a, b) => titleOf(a).localeCompare(titleOf(b), locale));
  return shelves.sort((a, b) =>
    Number(a.unknown) - Number(b.unknown)
    || a.order - b.order
    || (g === 'alpha' ? 0 : b.items.length - a.items.length)
    || a.label.localeCompare(b.label, locale));
}
