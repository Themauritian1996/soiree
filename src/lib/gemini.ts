import { API, chainFor, coolDown, markDead, noThinking, thinkingFor, type AiTask } from './models';
import type { Facets, Item, Kind, Lang, LocText, Profile, Settings } from './types';
import { GAME_CATEGORIES, MEDIA_GENRES, MOODS, PLAY_STYLES, occasionsFor, themesFor } from './vocab';
import { sleep } from './util';
import { thumbData } from './image';
import { getLang, L, t } from './i18n';

export class NoKeyError extends Error {
  constructor() { super(t("Ajoute ta clé Gemini dans Réglages pour utiliser l'IA.")); }
}

const langName = (l: Lang = getLang()) => (l === 'en' ? 'English (casual, North American)' : 'French (Québec, casual)');

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

export let lastModelUsed = '';
type Status = (msg: string) => void;
let statusListener: Status | null = null;
export const onGeminiStatus = (fn: Status | null) => { statusListener = fn; };

/** Erreur passagère (surcharge, quota, réseau) : à réessayer plus tard, ne pas marquer la fiche en échec. */
export class TransientError extends Error {}
class FatalError extends Error {}

async function call(settings: Settings, task: AiTask, parts: Part[], opts: { json?: boolean; temperature?: number; skip?: string[] } = {}): Promise<string> {
  const key = settings.geminiKey?.trim();
  if (!key) throw new NoKeyError();
  const full = chainFor(settings, task);
  const chain = full.filter((m) => !opts.skip?.includes(m));
  if (!chain.length) chain.push(...full);
  let lastErr: Error | null = null;
  const announce = (i: number) => { if (i < chain.length - 1) statusListener?.(t('Gemini est occupé, essai avec un autre modèle…')); };
  try {
    for (let mi = 0; mi < chain.length; mi++) {
      const model = chain[mi];
      let plain = false; // true = on retire les réglages de réflexion refusés par le modèle
      for (let attempt = 0; attempt < 2; attempt++) {
        const thinkingConfig = plain ? undefined : thinkingFor(model, settings, task);
        const generationConfig = {
          // Depuis Gemini 3, Google déconseille de régler la température
          ...(/^gemini-2\./.test(model) ? { temperature: opts.temperature ?? 0.4 } : {}),
          ...(opts.json !== false ? { responseMimeType: 'application/json' } : {}),
          ...(thinkingConfig ? { thinkingConfig } : {}),
        };
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), task === 'fast' ? 45000 : 90000);
        try {
          const res = await fetch(`${API}/models/${model}:generateContent`, {
            method: 'POST', signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            const msg: string = data?.error?.message || `Error ${res.status}`;
            if (/API key not valid|API_KEY_INVALID|API key expired/i.test(msg)) throw new FatalError(t('Clé Gemini invalide (Réglages).'));
            if (res.status === 429) {
              coolDown(model, data);
              lastErr = new TransientError(t('Limite de requêtes Gemini atteinte — réessaie dans une minute.'));
              announce(mi); break;
            }
            if (res.status >= 500) {
              lastErr = new TransientError(t('Gemini indisponible ({n})', { n: res.status }));
              if (attempt === 0) { await sleep(900); continue; }
              coolDown(model, null, 30000); announce(mi); break;
            }
            if (res.status === 400 && thinkingConfig && /thinking/i.test(msg)) { plain = true; lastErr = new Error(msg); noThinking(model); continue; }
            // Modèle retiré, réservé ou refusé : on l'écarte pour la session et on passe au suivant
            if (res.status === 404 || res.status === 403 || /not found|not supported|no longer available/i.test(msg)) { markDead(model); lastErr = new Error(msg); break; }
            throw new FatalError(msg);
          }
          const cand = data?.candidates?.[0];
          const text = (cand?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join('');
          if (!text) {
            if (cand?.finishReason === 'SAFETY' || data?.promptFeedback?.blockReason) throw new FatalError(t('Réponse bloquée par le filtre Gemini.'));
            lastErr = new Error(t('Réponse vide de Gemini.')); break;
          }
          lastModelUsed = model;
          return text;
        } catch (e: any) {
          if (e instanceof FatalError) throw e;
          if (e?.name === 'AbortError') { lastErr = new TransientError(t('Gemini ne répond pas (délai dépassé).')); break; }
          lastErr = new TransientError(e?.message || t('Échec Gemini')); // réseau
          if (attempt === 0) await sleep(700);
        } finally { clearTimeout(timer); }
      }
    }
  } finally { statusListener?.(''); }
  throw lastErr || new Error(t('Échec Gemini'));
}

/** Appel JSON : si la réponse est illisible, un second essai part sur un autre modèle. */
async function callJSON<T>(settings: Settings, task: AiTask, parts: Part[], temperature?: number): Promise<T> {
  const text = await call(settings, task, parts, { temperature });
  try { return parseJSON<T>(text); } catch {
    return parseJSON<T>(await call(settings, task, parts, { temperature, skip: [lastModelUsed] }));
  }
}


function parseJSON<T>(text: string): T {
  const tx = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(tx); } catch { /* */ }
  const s = Math.min(...['{', '['].map((c) => { const i = tx.indexOf(c); return i < 0 ? Infinity : i; }));
  const e = Math.max(tx.lastIndexOf('}'), tx.lastIndexOf(']'));
  if (s !== Infinity && e > s) return JSON.parse(tx.slice(s, e + 1));
  throw new Error(t('Réponse IA illisible'));
}

const imgPart = (dataUrl: string): Part => {
  const [meta, data] = dataUrl.split(',');
  return { inline_data: { mime_type: meta.match(/data:(.*?);/)?.[1] || 'image/jpeg', data } };
};

const GAME_CATS = GAME_CATEGORIES.map((c) => c.key).join(', ');
const GENRES = MEDIA_GENRES.map((g) => g.key).join(', ');
const MOOD_KEYS = MOODS.map((m) => m.key).join(', ');

// ---------------------------------------------------------------- Scan photo
export async function scanPhoto(settings: Settings, dataUrl: string, focus: 'game' | 'media' | 'auto') {
  const focusTxt = focus === 'game' ? 'Mostly board games are expected.' : focus === 'media' ? 'Mostly DVDs / Blu-rays / box sets of movies and TV series are expected.' : '';
  const prompt = `You are cataloguing a home collection from a photo. The photo can show a shelf or pile of board-game boxes and/or DVD/Blu-ray cases (spines or covers), OR a written/printed/screen list of titles. ${focusTxt}
Identify EVERY distinct item whose title you can read or confidently recognise. For each item return:
- "title": the official, commonly used title as printed (keep the printed language; fix obvious OCR mistakes; drop words like "édition", "the board game" unless part of the real title)
- "kind": "game" for board/card games, "movie" for films, "series" for TV series/seasons/box sets
- "box_2d": [ymin, xmin, ymax, xmax] normalised 0-1000 around the visible item (omit if the photo is a written list)
- "confidence": 0-1
Skip duplicates, ignore non-collection objects.
Answer ONLY with JSON: {"items":[{"title":"","kind":"game","box_2d":[0,0,0,0],"confidence":0.9}]}`;
  const r = await callJSON<{ items: { title: string; kind: Kind; box_2d?: number[]; confidence?: number }[] }>(settings, 'vision', [imgPart(dataUrl), { text: prompt }], 0.1);
  return (r.items || []).filter((i) => i.title && i.title.trim()).map((i) => ({
    title: i.title.trim(),
    kind: (['game', 'movie', 'series'].includes(i.kind) ? i.kind : 'game') as Kind,
    box: Array.isArray(i.box_2d) && i.box_2d.length === 4 ? (i.box_2d as [number, number, number, number]) : undefined,
    confidence: i.confidence,
  }));
}

// ---------------------------------------------------------------- Fiches (bilingues)
const RULES_SHAPE = `"rules": {"goal":"1-2 sentences","setup":["concrete setup steps"],"turn":["a turn, step by step"],"end":"end of game and scoring","tips":["3-4 beginner strategy tips"],"variants":["official or popular variants, e.g. 2-player rules"]}`;

const keysOf = (a: { key: string }[]) => a.map((x) => x.key).join(', ');
const facetShape = (kind: Kind) => `{"themes":["0 to 3 of EXACTLY: ${keysOf(themesFor(kind))}"],"occasions":["1 to 3 of EXACTLY: ${keysOf(occasionsFor(kind))}"],${kind === 'game' ? `"play":"main play style, one of: ${keysOf(PLAY_STYLES)}",` : ''}"franchise":"game family, saga or universe it belongs to (e.g. Catan, Harry Potter), else empty string"}`;

export function cleanFacets(f: any, kind: Kind): Facets | undefined {
  if (!f || typeof f !== 'object') return undefined;
  const pick = (v: any, ok: { key: string }[], max: number) => { const a = (arr(v) || []).filter((x: string) => ok.some((o) => o.key === x)).slice(0, max); return a.length ? a : undefined; };
  const out: Facets = {
    themes: pick(f.themes, themesFor(kind), 3), occasions: pick(f.occasions, occasionsFor(kind), 3),
    play: kind === 'game' && PLAY_STYLES.some((p) => p.key === f.play) ? f.play : undefined,
    franchise: typeof f.franchise === 'string' && f.franchise.trim() ? f.franchise.trim().slice(0, 60) : undefined,
  };
  return out.themes || out.occasions || out.play || out.franchise ? out : undefined;
}

export interface Classified { facets?: Facets; categories?: string[]; genres?: string[]; moods?: string[] }

/** Classe jusqu'à ~20 titres du même type en un seul appel (économe). Ne modifie rien : renvoie des propositions par id. */
export async function classifyBatch(settings: Settings, kind: Kind, batch: Item[]): Promise<Record<string, Classified>> {
  const label = kind === 'game' ? 'board games' : kind === 'movie' ? 'movies' : 'TV series';
  const prompt = `Classify these ${label} for a home collection. For each one return its number "n" and:
${kind === 'game' ? `"categories": 1 to 4 of EXACTLY: ${GAME_CATS} (most defining first)` : `"genres": 1 to 3 of EXACTLY: ${GENRES}; "moods": 1 to 3 of EXACTLY: ${MOOD_KEYS}`}
"facets": ${facetShape(kind)}
Copy labels exactly as written, in French. If you do not know a title, omit it rather than guess.
${batch.map((it, i) => `${i + 1}. ${it.originalTitle || it.title}${it.year ? ` (${it.year})` : ''}`).join('\n')}
Answer ONLY with JSON: {"items":[{"n":1,${kind === 'game' ? '"categories":[]' : '"genres":[],"moods":[]'},"facets":{}}]}`;
  const r = await callJSON<{ items: any[] }>(settings, 'fast', [{ text: prompt }], 0.2);
  const only = (v: any, ok: { key: string }[], max: number) => (arr(v) || []).filter((x: string) => ok.some((o) => o.key === x)).slice(0, max);
  const out: Record<string, Classified> = {};
  for (const x of Array.isArray(r?.items) ? r.items : []) {
    const it = batch[Number(x?.n) - 1];
    if (!it) continue;
    out[it.id] = kind === 'game'
      ? { facets: cleanFacets(x.facets, kind), categories: only(x.categories, GAME_CATEGORIES, 4) }
      : { facets: cleanFacets(x.facets, kind), genres: only(x.genres, MEDIA_GENRES, 3), moods: only(x.moods, MOODS, 3) };
  }
  return out;
}

export async function enrich(settings: Settings, kind: Kind, title: string, extra = ''): Promise<Partial<Item>> {
  if (kind === 'game') {
    const prompt = `You are a board-game expert. Give the complete sheet for the board game "${title}" ${extra}.
Answer ONLY with JSON in this exact shape. Language-neutral fields once, then all text in BOTH French (Québec) and English:
{
 "originalTitle": "original title", "year": 2017, "designer": "", "publisher": "",
 "minPlayers": 2, "maxPlayers": 4, "bestPlayers": "3", "minTime": 30, "maxTime": 60, "minAge": 10,
 "weight": 2.3,
 "categories": ["1 to 4 of EXACTLY these French labels, most defining first: ${GAME_CATS}"],
 "facets": ${facetShape('game')},
 "fr": { "title": "official French title if it exists, else original", "summary": "2-3 catchy sentences", "mechanics": ["3-6 mechanics"], ${RULES_SHAPE}, "funFacts": ["3-5 true, surprising facts"] },
 "en": { "title": "official English title", "summary": "", "mechanics": [], "rules": {}, "funFacts": [] }
}
"weight" = complexity 1 (very simple) to 5 (very heavy), like BoardGameGeek. Explain rules clearly for someone who never played. The "en" object has the same structure and content as "fr", written in English. Do not invent facts: stay general if unsure.`;
    const r = await callJSON<any>(settings, 'smart', [{ text: prompt }], 0.3);
    return sanitizeGame(r);
  }
  const what = kind === 'series' ? 'TV series' : 'movie';
  const prompt = `Give the sheet for the ${what} "${title}" ${extra}. Answer ONLY with JSON:
{
 "originalTitle": "", "year": 2010,
 ${kind === 'series' ? '"seasons": 5, "runtime": 45,' : '"runtime": 148,'}
 "director": "${kind === 'series' ? 'creator(s)' : 'director'}",
 "cast": ["6 main actors"],
 "genres": ["1 to 3 of EXACTLY these French labels: ${GENRES}"],
 "moods": ["1 to 3 of EXACTLY these French labels: ${MOOD_KEYS}"],
 "minAge": 13,
 "facets": ${facetShape(kind)},
 "fr": { "title": "French title (Québec release title if known)", "summary": "spoiler-free synopsis, 2-3 sentences", "funFacts": ["3-5 true behind-the-scenes or surprising facts"] },
 "en": { "title": "English title", "summary": "", "funFacts": [] }
}
"runtime" in minutes (${kind === 'series' ? 'average episode length' : 'film length'}). "en" mirrors "fr" in English. Do not invent facts.`;
  const r = await callJSON<any>(settings, 'smart', [{ text: prompt }], 0.3);
  return sanitizeMedia(r, kind);
}

const num = (v: any) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() && !isNaN(+v) ? +v : undefined);
const arr = (v: any) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : undefined);
const cleanRules = (r: any) => (r && typeof r === 'object' && (r.goal || r.setup || r.turn)
  ? { goal: r.goal, setup: arr(r.setup), turn: arr(r.turn), end: r.end, tips: arr(r.tips), variants: arr(r.variants) } : undefined);
const cleanLoc = (o: any): LocText | undefined => (o && typeof o === 'object'
  ? { title: typeof o.title === 'string' && o.title.trim() ? o.title.trim() : undefined, summary: o.summary || undefined, mechanics: arr(o.mechanics), rules: cleanRules(o.rules), funFacts: arr(o.funFacts) }
  : undefined);

function withLoc(r: any): Partial<Item> {
  // compatibilité : on accepte aussi l'ancien format à plat (français)
  const fr = cleanLoc(r.fr) || cleanLoc(r);
  const en = cleanLoc(r.en);
  return {
    title: fr?.title || r.title, summary: fr?.summary, mechanics: fr?.mechanics, rules: fr?.rules, funFacts: fr?.funFacts,
    loc: { ...(fr ? { fr } : {}), ...(en && (en.summary || en.funFacts) ? { en } : {}) },
  };
}

function sanitizeGame(r: any): Partial<Item> {
  const cats = new Set(GAME_CATEGORIES.map((c) => c.key));
  return {
    ...withLoc(r),
    originalTitle: r.originalTitle || undefined, year: num(r.year), designer: r.designer || undefined,
    publisher: r.publisher || undefined, minPlayers: num(r.minPlayers), maxPlayers: num(r.maxPlayers),
    bestPlayers: r.bestPlayers ? String(r.bestPlayers) : undefined, minTime: num(r.minTime), maxTime: num(r.maxTime),
    minAge: num(r.minAge), weight: num(r.weight), categories: (arr(r.categories) || []).filter((c: string) => cats.has(c)),
    ...(cleanFacets(r.facets, 'game') ? { facets: cleanFacets(r.facets, 'game') } : {}),
    enriched: true, enrichError: undefined,
  };
}
function sanitizeMedia(r: any, kind: Kind): Partial<Item> {
  const g = new Set(MEDIA_GENRES.map((c) => c.key));
  const m = new Set(MOODS.map((c) => c.key));
  return {
    ...withLoc(r),
    originalTitle: r.originalTitle || undefined, year: num(r.year), runtime: num(r.runtime), seasons: num(r.seasons),
    director: r.director || undefined, cast: arr(r.cast), genres: (arr(r.genres) || []).filter((x: string) => g.has(x)),
    moods: (arr(r.moods) || []).filter((x: string) => m.has(x)), minAge: num(r.minAge),
    ...(cleanFacets(r.facets, kind) ? { facets: cleanFacets(r.facets, kind) } : {}),
    enriched: true, enrichError: undefined,
  };
}

/** Traduit une fiche existante vers la langue demandée (fiches anciennes ou démo). */
export async function translateItem(settings: Settings, item: Item, to: Lang): Promise<LocText> {
  const src = item.loc?.[to === 'en' ? 'fr' : 'en'] || { title: item.title, summary: item.summary, mechanics: item.mechanics, rules: item.rules, funFacts: item.funFacts };
  const prompt = `Translate this ${item.kind === 'game' ? 'board-game' : item.kind === 'movie' ? 'movie' : 'TV series'} sheet into ${langName(to)}. For "title", use the official ${to === 'en' ? 'English' : 'French'} title of "${item.originalTitle || item.title}" if it exists. Keep the exact same JSON structure, answer ONLY with JSON.
${JSON.stringify(src)}`;
  return cleanLoc(await callJSON<any>(settings, 'fast', [{ text: prompt }], 0.2)) || {};
}

// ---------------------------------------------------------------- Vérifier une couverture
/** Montre les images à l'IA : renvoie l'index de la vraie boîte / affiche, ou -1 si aucune. */
export async function pickCover(settings: Settings, item: Pick<Item, 'kind' | 'title' | 'originalTitle' | 'year' | 'loc'>, urls: string[]): Promise<number> {
  const small = await Promise.all(urls.slice(0, 7).map((u) => thumbData(u.replace('width=700', 'width=320')).catch(() => null)));
  const ok = small.map((data, i) => ({ data, i })).filter((x): x is { data: string; i: number } => !!x.data);
  if (!ok.length) throw new Error('images');
  const what = item.kind === 'game' ? 'front box cover of the board game' : item.kind === 'movie' ? 'official poster or disc cover of the movie' : 'official poster or box cover of the TV series';
  const names = [...new Set([item.originalTitle, item.loc?.en?.title, item.title].filter(Boolean))].map((n) => `"${n}"`).join(' / ');
  const parts: Part[] = ok.flatMap((x, k): Part[] => [{ text: `Image ${k + 1}:` }, imgPart(x.data)]);
  parts.push({ text: `Which image is the ${what} ${names}${item.year ? ` (${item.year})` : ''}? It must be that exact title (any edition or language), not an expansion, spin-off, accessory, soundtrack, person, logo alone, or a photo of components on a table. If none qualifies, answer 0. Answer ONLY with JSON: {"n":0}` });
  const n = Number((await callJSON<{ n: number }>(settings, 'vision', parts, 0)).n);
  return n >= 1 && n <= ok.length ? ok[n - 1].i : -1;
}

// ---------------------------------------------------------------- Quiz
export interface QuizOption { label: string; emoji?: string; tags: Record<string, number> }
export interface QuizQuestion { q: string; options: QuizOption[] }

export async function generateQuiz(settings: Settings, kind: 'game' | 'media', people: number, minutes: number, vibe = ''): Promise<QuizQuestion[]> {
  const vocab = kind === 'game'
    ? `${GAME_CATS}, plus the special tags "_lourd" (+ = wants something complex, - = simple) and "_long" (+ = long game OK)`
    : `${GENRES}, ${MOOD_KEYS}, plus "_long" (+ = long movie OK, - = short/episode)`;
  const prompt = `Create a short, fun quiz (5 questions) written in ${langName()} to find out what a guest feels like ${kind === 'game' ? 'playing as a board game' : 'watching (movie or series)'} tonight.
Context: ${people} people, about ${minutes} minutes available. ${vibe ? `Theme: ${vibe}.` : ''}
Make questions playful and imaginative (not "which genre do you like?" directly), 3 or 4 choices each, each with an emoji.
Each choice has "tags": an object whose keys are ONLY among these (keep them exactly as written, in French): ${vocab}; values between -2 and 2.
JSON only: {"questions":[{"q":"","options":[{"label":"","emoji":"","tags":{"Party":2}}]}]}`;
  const r = await callJSON<{ questions: QuizQuestion[] }>(settings, 'fast', [{ text: prompt }], 0.9);
  return (r.questions || []).filter((q) => q.q && q.options?.length >= 2).slice(0, 6);
}

// ---------------------------------------------------------------- Suggestions IA
export interface AiPick { title: string; why: string }
export interface AiSuggest { comment: string; picks: AiPick[]; discover: { title: string; year?: number; why: string }[] }

export function profileBrief(p: Profile, items: Item[]) {
  const top = (o: Record<string, number>) => Object.entries(o).filter(([, v]) => v !== 0).map(([k, v]) => `${k}${v > 0 ? '+' : '-'}${Math.abs(v)}`).join(', ');
  const rated = Object.entries(p.ratings).map(([id, n]) => { const it = items.find((i) => i.id === id); return it ? `${it.title} (${n}/5)` : null; }).filter(Boolean).slice(0, 25).join('; ');
  return `${p.name}: games[${top(p.prefs.game) || '—'}], preferred complexity ${p.prefs.weight}/5, max time ${p.prefs.maxTime} min, movies/series[${top(p.prefs.media) || '—'}], moods[${top(p.prefs.moods) || '—'}]${p.prefs.about ? `, notes: ${p.prefs.about}` : ''}${rated ? `, ratings given: ${rated}` : ''}`;
}

export async function aiSuggest(settings: Settings, args: {
  kind: Kind; who: { p: Profile; w: number }[]; candidates: Item[]; allItems: Item[]; context: string; want?: string;
}): Promise<AiSuggest> {
  const label = args.kind === 'game' ? 'board game' : args.kind === 'movie' ? 'movie' : 'TV series';
  const lib = args.candidates.slice(0, 30).map((i) => `- ${L(i).title}${i.year ? ` (${i.year})` : ''}${i.status === 'wishlist' || i.status === 'watchlist' ? ' [not yet played/watched]' : ''}: ${[...(i.categories || []), ...(i.genres || []), ...(i.moods || [])].join('/')}`).join('\n');
  const owned = args.allItems.filter((i) => i.kind === args.kind).map((i) => L(i).title).join(', ');
  const prompt = `We are choosing the next ${label}. Blend of tastes (weights):
${args.who.map(({ p, w }) => `• ${Math.round(w)}% — ${profileBrief(p, args.allItems)}`).join('\n')}
Context: ${args.context}
${args.want ? `WHAT THEY FEEL LIKE RIGHT NOW (top priority, picks and discoveries must fit it): ${args.want}\n` : ''}Candidates already at home (ranked by the algorithm):
${lib || '(none)'}
Answer in ${langName()}, warm tone, JSON only:
{"comment":"1-2 sentences about this blend of tastes","picks":[{"title":"EXACT title of a candidate","why":"why, mentioning the people according to their weight"}],"discover":[{"title":"","year":2020,"why":""}]}
picks = the 3 best candidates from the list${args.want ? ' that fit what they feel like (if none fits well, say so in comment and pick the closest)' : ''}. discover = 3 ${label}s to discover that are NOT in: ${owned || '(nothing)'}.`;
  return await callJSON<AiSuggest>(settings, 'smart', [{ text: prompt }], 0.7);
}

// ---------------------------------------------------------------- Questions sur un titre
export async function askAbout(settings: Settings, item: Item, question: string, history: { q: string; a: string }[] = []) {
  const l = L(item);
  const ctx = item.kind === 'game'
    ? `Board game "${l.title}". Known rules: ${JSON.stringify(l.rules || {})}`
    : `${item.kind === 'movie' ? 'Movie' : 'TV series'} "${l.title}" (${item.year || ''}).`;
  const hist = history.map((h) => `Q: ${h.q}\nA: ${h.a}`).join('\n');
  const prompt = `${ctx}\n${hist ? `Previous exchange:\n${hist}\n` : ''}Question: ${question}\nAnswer in ${langName()}, clearly and briefly (max 8 sentences), no spoilers unless explicitly asked. If a rule is ambiguous, say so and give the most common official interpretation.`;
  return call(settings, 'smart', [{ text: prompt }], { json: false, temperature: 0.3 });
}

export async function testKey(settings: Settings) {
  return (await callJSON<{ ok: boolean }>(settings, 'smart', [{ text: 'Reply only: {"ok":true}' }], 0)).ok;
}
