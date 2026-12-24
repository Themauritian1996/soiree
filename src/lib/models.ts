// Choix du modèle Gemini : registre connu + liste en direct chez Google + routage par tâche.
import type { Settings } from './types';
import { lsGet, lsSet } from './util';

export const API = 'https://generativelanguage.googleapis.com/v1beta';

/** vision : photo d'étagère · smart : fiches, conseils, questions · fast : quiz, traduction, classement */
export type AiTask = 'vision' | 'smart' | 'fast';
export type Tier = 'free' | 'paid' | 'unknown';
export interface ModelInfo { id: string; label: string; tier: Tier; note?: string; isNew?: boolean }

// Vérifié en décembre 2026 (tarifs Google AI). `note` = clé française à passer dans t().
const KNOWN: ModelInfo[] = [
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', tier: 'free', note: 'Le meilleur Flash : photos, fiches, conseils' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'free', note: 'Génération 4, version légère' },
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', tier: 'free', note: 'Équilibré, bon plan B' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', tier: 'free', note: 'Le plus rapide' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', tier: 'free', note: 'Rapide, génération précédente' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon', tier: 'paid', note: 'Très puissant' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', tier: 'paid', note: 'Le plus puissant' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', tier: 'paid', note: 'Puissant, un peu moins cher' },
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro', tier: 'paid', note: 'Raisonnement poussé' },
];

// Seuls des modèles offerts dans le forfait gratuit sont choisis automatiquement.
const CHAIN: Record<AiTask, string[]> = {
  vision: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-flash-latest', 'gemini-3.5-flash-lite'],
  smart: ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite'],
  fast: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-lite-latest'],
};

// ---------------------------------------------------------------- Liste en direct
const LS_MODELS = 'soiree.models';
const DAY = 864e5;
interface Cache { at: number; ids: { id: string; label: string }[] }
const cache = (): Cache | null => { const c = lsGet<Cache | null>(LS_MODELS, null); return c && Array.isArray(c.ids) && c.ids.length ? c : null; };

const EXCLUDE = /(tts|image|banana|live|audio|embedding|robotics|computer-use|omni|customtools|transcri|translat|-latest$)/i;

/** Modèles proposés : connus et réellement offerts par Google, puis les nouveautés inconnues de l'app. */
export function modelOptions(): ModelInfo[] {
  const live = cache()?.ids;
  if (!live) return KNOWN;
  const has = new Set(live.map((m) => m.id));
  const known = KNOWN.filter((m) => has.has(m.id));
  const fresh = live.filter((m) => !KNOWN.some((k) => k.id === m.id) && !/^gemini-2\./.test(m.id))
    .map((m): ModelInfo => ({ id: m.id, label: m.label, tier: 'unknown', isNew: true }));
  return known.length || fresh.length ? [...fresh, ...known] : KNOWN;
}
export const modelsCheckedAt = () => cache()?.at ?? null;
export const modelLabel = (id: string) => modelOptions().find((m) => m.id === id)?.label || KNOWN.find((m) => m.id === id)?.label || id;

/** Interroge Google (au plus une fois par jour, sauf force). Ne lève jamais ; renvoie true si la liste a été rafraîchie. */
export async function refreshModels(key: string | undefined, force = false): Promise<boolean> {
  const c = cache();
  if (!key?.trim() || (!force && c && Date.now() - c.at < DAY)) return false;
  try {
    const ids: Cache['ids'] = [];
    let page = '';
    for (let i = 0; i < 5; i++) {
      const res = await fetch(`${API}/models?pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`, { headers: { 'x-goog-api-key': key.trim() } });
      if (!res.ok) return false;
      const d = await res.json();
      for (const m of d.models || []) {
        const id = String(m.name || '').replace(/^models\//, '');
        if (/^gemini-/.test(id) && !EXCLUDE.test(id) && (m.supportedGenerationMethods || []).includes('generateContent')) ids.push({ id, label: m.displayName || id });
      }
      page = d.nextPageToken || '';
      if (!page) break;
    }
    if (!ids.length) return false;
    lsSet(LS_MODELS, { at: Date.now(), ids } satisfies Cache);
    dead.clear();
    return true;
  } catch { return false; }
}

// ---------------------------------------------------------------- État de session
const cooling = new Map<string, number>(); // modèle -> prêt à partir de
const dead = new Set<string>();
const plain = new Set<string>();
export const markDead = (m: string) => { dead.add(m); };
export const noThinking = (m: string) => { plain.add(m); };

/** Met un modèle au repos : délai donné par Google, 1 h si le quota du jour est épuisé, sinon 1 min. */
export function coolDown(model: string, errorBody: any, ms?: number) {
  const details: any[] = Array.isArray(errorBody?.error?.details) ? errorBody.error.details : [];
  const delay = parseFloat(details.find((d) => d?.retryDelay)?.retryDelay) * 1000;
  const daily = JSON.stringify(details).includes('PerDay');
  cooling.set(model, Date.now() + (ms ?? (daily ? 3600e3 : delay > 0 ? delay : 60e3)));
}

/** Ordre d'essai pour une tâche. Jamais vide. */
export function chainFor(settings: Settings, task: AiTask): string[] {
  const mode = settings.aiMode || 'auto';
  const base = mode === 'fast' && task !== 'vision' ? CHAIN.fast : mode === 'precise' ? CHAIN[task === 'vision' ? 'vision' : 'smart'] : CHAIN[task];
  const live = cache()?.ids;
  // On n'écarte un modèle connu que si Google ne l'offre plus (les alias « -latest » ne sont pas dans la liste)
  const offered = (m: string) => !live || /-latest$/.test(m) || live.some((x) => x.id === m);
  let chain = base.filter(offered);
  if (mode === 'model' && settings.geminiModel) chain = [settings.geminiModel, ...chain];
  chain = [...new Set(chain)];
  const alive = chain.filter((m) => !dead.has(m));
  if (alive.length) chain = alive;
  const now = Date.now();
  const ready = chain.filter((m) => (cooling.get(m) || 0) <= now);
  const resting = chain.filter((m) => !ready.includes(m)).sort((a, b) => cooling.get(a)! - cooling.get(b)!);
  return ready.length ? ready : resting.slice(0, 1);
}

export function thinkingFor(model: string, settings: Settings, task: AiTask): Record<string, unknown> | undefined {
  if (plain.has(model)) return undefined;
  if (/^gemini-2\./.test(model)) return /pro/.test(model) ? undefined : { thinkingBudget: 0 };
  if (settings.aiMode === 'precise') return { thinkingLevel: 'high' };
  return { thinkingLevel: task === 'fast' && /flash-lite/.test(model) ? 'minimal' : 'low' };
}
