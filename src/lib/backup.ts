// Sauvegardes locales (IndexedDB) : un filet de sécurité qui ne lève jamais et ne contient aucune clé API.
import type { Household, Item, Play, Profile } from './types';
import { hash, uid } from './util';

/** first : à l'ouverture · auto : hebdomadaire · les autres précèdent une opération qui remplace des données */
export type BackupReason = 'first' | 'auto' | 'signout' | 'join' | 'sync' | 'import';
export interface BackupSource { household: Pick<Household, 'id' | 'name' | 'profiles'>; items: Item[]; plays: Play[] }
export interface BackupMeta { id: string; at: number; reason: BackupReason; first: boolean; hid: string; name: string; count: number; plays: number; sig: string }
export interface Backup extends BackupMeta { data: { profiles: Profile[]; items: Item[]; plays: Play[] } }

const DB = 'soiree-backup';
const STORE = 'backups';
const WEEK = 7 * 864e5;
const KEEP = 4; // en plus de la toute première, gardée pour toujours

const open = () => new Promise<IDBDatabase>((ok, ko) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
  r.onblocked = () => ko(new Error('blocked'));
});

/** Une transaction ; résout quand elle est réellement terminée. */
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, ko) => {
      const tr = db.transaction(STORE, mode);
      const req = run(tr.objectStore(STORE));
      tr.oncomplete = () => ok((req ? req.result : undefined) as T);
      tr.onabort = tr.onerror = () => ko(tr.error);
    });
  } finally { db.close(); }
}

const all = () => tx<Backup[]>('readonly', (s) => s.getAll());

async function write(reason: BackupReason, src: BackupSource): Promise<boolean> {
  const { household: h, items, plays } = src;
  if (!items.length && !plays.length) return true; // jamais d'état vide
  const data = { profiles: h.profiles || [], items, plays };
  const list = await all();
  const mine = list.filter((b) => b.hid === h.id);
  // La première « avant la v2 » exige une collection
  const first = items.length > 0 && !list.some((b) => b.first);
  if (!first && (reason === 'auto' || reason === 'first') && mine.some((b) => Date.now() - b.at < WEEK
    // une copie d'ouverture incomplète (quota localStorage) ne dispense pas de la copie complète
    && (b.reason !== 'first' || (b.count >= items.length && b.plays >= plays.length)))) return true;
  const json = JSON.stringify(data);
  const sig = `${json.length}-${hash(json)}`;
  if (!first && mine.some((b) => b.sig === sig)) return true; // déjà en sûreté
  const rec: Backup = { id: uid(12), at: Date.now(), reason, first, hid: h.id, name: h.name, count: items.length, plays: plays.length, sig, data: JSON.parse(json) };
  const old = [...list.filter((b) => !b.first), ...(first ? [] : [rec])].sort((a, b) => b.at - a.at).slice(KEEP);
  await tx('readwrite', (s) => { s.put(rec); old.forEach((b) => s.delete(b.id)); });
  return true;
}

// Les écritures passent une à la fois : pas de doublons (StrictMode, effets rapprochés)
let queue: Promise<unknown> = Promise.resolve();

/** Sauvegarde l'état donné. Renvoie false si elle n'a pas pu être écrite. */
export function snapshot(reason: BackupReason, src: BackupSource): Promise<boolean> {
  const job = queue.then(() => write(reason, src)).catch(() => false);
  queue = job;
  // IndexedDB peut rester muet : on ne bloque jamais la déconnexion
  return Promise.race([job, new Promise<boolean>((ok) => setTimeout(() => ok(false), 8000))]);
}

export async function listBackups(): Promise<BackupMeta[]> {
  try {
    await queue;
    return (await all()).map(({ data, ...meta }) => meta).sort((a, b) => b.at - a.at);
  } catch { return []; }
}

export async function readBackup(id: string): Promise<Backup | null> {
  try { return (await tx<Backup | undefined>('readonly', (s) => s.get(id))) || null; } catch { return null; }
}
