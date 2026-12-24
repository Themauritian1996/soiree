// Règle d'or : le classement automatique COMPLÈTE, il ne remplace jamais une valeur déjà présente.
import type { Classified } from './gemini';
import type { Facets, Item } from './types';

const empty = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/** Champs à écrire pour compléter `item` ; null s'il n'y a rien à ajouter. */
export function fillMissing(item: Item, c: Classified | undefined): Partial<Item> | null {
  if (!c) return null;
  const patch: Partial<Item> = {};
  for (const k of ['categories', 'genres', 'moods'] as const) if (empty(item[k]) && !empty(c[k])) patch[k] = c[k];
  const add: Facets = {};
  for (const k of ['themes', 'occasions', 'play', 'franchise'] as const) if (empty(item.facets?.[k]) && !empty(c.facets?.[k])) (add as any)[k] = c.facets![k];
  if (Object.keys(add).length) patch.facets = { ...item.facets, ...add };
  return Object.keys(patch).length ? patch : null;
}

/** Une fiche est à classer s'il lui manque le type/genre ou les occasions. */
export const needsClassify = (i: Item) => empty(i.kind === 'game' ? i.categories : i.genres) || empty(i.facets?.occasions);
