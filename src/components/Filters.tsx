import { Check, X } from 'lucide-react';
import { Sheet } from './ui';
import type { Item, Kind } from '../lib/types';
import { FORMATS, GAME_CATEGORIES, KIND_META, MEDIA_GENRES, MOODS, PLAY_STYLES, occasionsFor, themesFor } from '../lib/vocab';
import { WEIGHT_TIERS, countFilters, decadeOf, emojiFor, noFilters, playStyle, toggleFilter, type Filters, type ListKey } from '../lib/shelves';
import { t, tp, tv } from '../lib/i18n';

const vocabLabel = (v: string) => `${emojiFor(v)} ${tv(v)}`.trim();

function labelOf(key: ListKey, v: string | number) {
  switch (key) {
    case 'players': return v === 1 ? t('1 joueur') : v === 8 ? t('8+ joueurs') : t('{n} joueurs', { n: v });
    case 'time': return t('{n} min ou moins', { n: v });
    case 'weight': return `${WEIGHT_TIERS[v as number].emoji} ${t(WEIGHT_TIERS[v as number].label)}`;
    case 'decades': return t('Années {n}', { n: v });
    case 'formats': return tv(String(v));
    default: return vocabLabel(String(v));
  }
}

/** Filtres actifs, chacun retirable d'une touche. */
export function ActiveFilters({ value, kind, onChange }: { value: Filters; kind: Kind; onChange: (f: Filters) => void }) {
  if (!countFilters(value)) return null;
  const chips: { id: string; label: string; next: Filters }[] = [];
  for (const [k, v] of Object.entries(value)) {
    if (Array.isArray(v)) for (const x of v) chips.push({ id: `${k}:${x}`, label: labelOf(k as ListKey, x), next: toggleFilter(value, k as ListKey, x) });
  }
  if (value.fresh) chips.push({ id: 'fresh', label: kind === 'game' ? t('Jamais joué') : t('Jamais vu'), next: { ...value, fresh: false } });
  if (value.anime) chips.push({ id: 'anime', label: 'Anime', next: { ...value, anime: false } });
  return (
    <div className="chips lib-active">
      {chips.map((c) => (
        <button key={c.id} className="chip on" onClick={() => onChange(c.next)} aria-label={t('Retirer le filtre {f}', { f: c.label })}>{c.label}<X size={14} /></button>
      ))}
      <button className="chip lib-clear" onClick={() => onChange(noFilters())}>{t('Tout effacer')}</button>
    </div>
  );
}

export default function FilterSheet({ kind, items, value, count, onChange, onClose }: {
  kind: Kind; items: Item[]; value: Filters; count: number; onChange: (f: Filters) => void; onClose: () => void;
}) {
  const game = kind === 'game';
  // On ne propose que ce qui existe dans la collection (plus ce qui est déjà coché)
  const present = (all: readonly string[], of: (i: Item) => (string | undefined)[], key: ListKey) => {
    const have = new Set(items.flatMap(of));
    return all.filter((v) => have.has(v) || (value[key] as (string | number)[]).includes(v));
  };
  const keys = (list: { key: string }[]) => list.map((x) => x.key);
  const decades = [...new Set([...items.map(decadeOf).filter(Boolean), ...value.decades])].sort((a, b) => b - a);

  const section = (title: string, key: ListKey, values: (string | number)[]) => values.length > 0 && (
    <section className="lib-sec">
      <h3>{title}</h3>
      <div className="chips">
        {values.map((v) => {
          const on = (value[key] as (string | number)[]).includes(v);
          return <button key={v} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(toggleFilter(value, key, v))}>{key === 'players' ? (v === 8 ? '8+' : v) : labelOf(key, v)}</button>;
        })}
      </div>
    </section>
  );
  const flag = (k: 'fresh' | 'anime', label: string) => (
    <button className={`chip ${value[k] ? 'on' : ''}`} aria-pressed={value[k]} onClick={() => onChange({ ...value, [k]: !value[k] })}>{value[k] && <Check size={14} />}{label}</button>
  );

  return (
    <Sheet title={t('Filtres')} onClose={onClose} accent={KIND_META[kind].color}>
      <div className="lib-filters">
        <div className="chips">{flag('fresh', game ? t('Jamais joué') : t('Jamais vu'))}{!game && flag('anime', 'Anime')}</div>
        {game ? (
          <>
            {section(t('Joueurs'), 'players', [1, 2, 3, 4, 5, 6, 7, 8])}
            {section(t('Durée maximale'), 'time', [20, 45, 90, 150])}
            {section(t('Complexité'), 'weight', [0, 1, 2, 3])}
            {section(t('Types'), 'types', present(keys(GAME_CATEGORIES), (i) => i.categories || [], 'types'))}
            {section(t('Style de jeu'), 'play', present(keys(PLAY_STYLES), (i) => [playStyle(i)], 'play'))}
          </>
        ) : (
          <>
            {section(t('Genres'), 'genres', present(keys(MEDIA_GENRES), (i) => i.genres || [], 'genres'))}
            {section(t('Ambiances'), 'moods', present(keys(MOODS), (i) => i.moods || [], 'moods'))}
          </>
        )}
        {section(t('Thèmes'), 'themes', present(keys(themesFor(kind)), (i) => i.facets?.themes || [], 'themes'))}
        {section(t('Occasions'), 'occasions', present(keys(occasionsFor(kind)), (i) => i.facets?.occasions || [], 'occasions'))}
        {kind === 'movie' && section(t('Durée maximale'), 'time', [90, 120, 150])}
        {!game && section(t('Décennie'), 'decades', decades)}
        {!game && section(t('Format'), 'formats', present(FORMATS, (i) => [i.format], 'formats'))}
      </div>
      <div className="lib-sheet-foot">
        <button className="btn" disabled={!countFilters(value)} onClick={() => onChange(noFilters())}>{t('Tout effacer')}</button>
        <button className="btn accent grow" onClick={onClose}>
          {game ? tp(count, 'Voir {n} jeu', 'Voir {n} jeux') : kind === 'movie' ? tp(count, 'Voir {n} film', 'Voir {n} films') : tp(count, 'Voir {n} série', 'Voir {n} séries')}
        </button>
      </div>
    </Sheet>
  );
}
