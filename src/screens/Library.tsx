import { useEffect, useMemo, useState } from 'react';
import { Search, Library as LibIcon, Grid3x3, Rows3, Plus, Camera, Type, Users, Clock, Brain, Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { Cover, Empty, Seg, Sheet } from '../components/ui';
import type { Item, Kind } from '../lib/types';
import { KIND_META } from '../lib/vocab';
import { fmtRuntime, fmtTime, gradFor, hash, lsGet, lsSet } from '../lib/util';
import { profileScore } from '../lib/scoring';
import { t, tp, ti, tv, getLang } from '../lib/i18n';
import { cachedColor, inkFor } from '../lib/color';
import PhotoPeek from '../components/PhotoPeek';
import FilterSheet, { ActiveFilters } from '../components/Filters';
import Classify from '../components/Classify';
import {
  countFilters, groupItems, groupLabel, groupsFor, isSugg, isWish, matchFilters, matchQuery, matchStatus, noFilters, readGroups,
  type Filters, type Group, type Shelf, type StatusFilter,
} from '../lib/shelves';

type View = 'shelf' | 'wall' | 'list';
type Sort = 'alpha' | 'recent' | 'match' | 'time' | 'year';
const SORTS: Record<Sort, string> = { alpha: 'A → Z', recent: 'Récents', match: 'Pour moi', time: 'Durée', year: 'Année' };

const shelfLabel = (s: Shelf) => {
  const text = s.tr === 't' ? t(s.label) : s.tr === 'tv' ? tv(s.label) : s.label;
  return s.emoji ? `${s.emoji} ${text}` : text;
};

export default function Library() {
  const { items, active } = useStore();
  const nav = useNav();
  const kind = nav.libKind;
  const [view, setViewS] = useState<View>(() => { const v = lsGet<View>('soiree.libview', 'shelf'); return ['shelf', 'wall', 'list'].includes(v) ? v : 'shelf'; });
  const setView = (v: View) => { setViewS(v); lsSet('soiree.libview', v); };
  const [group, setGroupS] = useState<Record<Kind, Group>>(() => readGroups(lsGet<unknown>('soiree.libgroup', null)));
  const setGroup = (g: Record<Kind, Group>) => { setGroupS(g); lsSet('soiree.libgroup', g); };
  const [peek, setPeek] = useState<Item | null>(null);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [allFilters, setAllFilters] = useState<Record<Kind, Filters>>(() => ({ game: noFilters(), movie: noFilters(), series: noFilters() }));
  const filters = allFilters[kind];
  const setFilters = (f: Filters) => setAllFilters((a) => ({ ...a, [kind]: f }));
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('alpha');
  const [sheet, setSheet] = useState<'add' | 'group' | 'filters' | null>(null);
  // Un statut propre à un type ne doit pas rester actif (invisible) sur un autre
  const statuses: StatusFilter[] = kind === 'game' ? ['all', 'owned', 'wish', 'sugg', 'lent'] : ['all', 'wish', 'sugg', 'anime'];
  const curStatus = statuses.includes(status) ? status : 'all';

  const ofKind = useMemo(() => items.filter((i) => i.kind === kind), [items, kind]);
  const list = useMemo(() => ofKind.filter((i) => matchStatus(i, curStatus) && matchFilters(i, filters) && matchQuery(i, q, ti(i))), [ofKind, curStatus, filters, q]);

  const sorted = useMemo(() => {
    const a = [...list];
    a.sort((x, y) => ti(x).localeCompare(ti(y), getLang()));
    if (sort === 'recent') a.sort((x, y) => y.addedAt - x.addedAt);
    if (sort === 'year') a.sort((x, y) => (y.year || 0) - (x.year || 0));
    if (sort === 'time') a.sort((x, y) => (x.minTime || x.runtime || 999) - (y.minTime || y.runtime || 999));
    if (sort === 'match' && active) { const sc = new Map(a.map((i) => [i.id, profileScore(active, i, items)])); a.sort((x, y) => sc.get(y.id)! - sc.get(x.id)!); }
    return a;
  }, [list, sort, active, items]);

  const shelves = useMemo(() => groupItems(list, group[kind], ti, getLang()), [list, group, kind]);
  const accent = KIND_META[kind].color;
  const nFilters = countFilters(filters);
  const narrowed = !!q || curStatus !== 'all' || nFilters > 0;
  const reset = () => { setQ(''); setStatus('all'); setFilters(noFilters()); };
  const orderLabel = view === 'list'
    ? t('Trié par : {x}', { x: t(SORTS[sort]) })
    : t('Rangé par : {x}', { x: t(groupLabel(group[kind], kind)) });
  const statusLabel = (s: StatusFilter) => s === 'all' ? t('Tout') : s === 'owned' ? t('À la maison') : s === 'lent' ? t('Prêtés') : s === 'sugg' ? t('Suggestions') : s === 'anime' ? 'Anime' : kind === 'game' ? t('Liste de souhaits') : t('À voir');
  const countLabel = kind === 'game' ? tp(list.length, '{n} jeu', '{n} jeux') : kind === 'movie' ? tp(list.length, '{n} film', '{n} films') : tp(list.length, '{n} série', '{n} séries');

  return (
    <div className="page lib" style={{ '--accent': accent } as any}>
      <div className="top lib-top">
        <div className="grow"><h1>{t('Collection')}</h1><div className="sub">{countLabel}</div></div>
        <div className="seg lib-views">
          {([['shelf', t('Étagère'), LibIcon], ['wall', t('Mur de photos'), Grid3x3], ['list', t('Inventaire'), Rows3]] as const).map(([v, label, I]) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)} aria-label={label} aria-pressed={view === v}><I size={18} /></button>
          ))}
        </div>
      </div>

      <Seg value={kind} onChange={nav.setLibKind} options={(['game', 'movie', 'series'] as Kind[]).map((k) => ({ v: k, label: <>{KIND_META[k].emoji} {KIND_META[k].label}</>, c: KIND_META[k].color }))} />

      <div className="search mt12"><Search size={18} /><input className="input" type="search" enterKeyHint="search" placeholder={kind === 'game' ? t('Titre, auteur, type…') : t('Titre, acteur, réalisateur…')} value={q} onChange={(e) => setQ(e.target.value)} /></div>

      <div className="scroll-x mt12 lib-status">
        {statuses.map((s) => (
          <button key={s} className={`chip ${curStatus === s ? 'on' : ''}`} aria-pressed={curStatus === s} onClick={() => setStatus(curStatus === s ? 'all' : s)}>{statusLabel(s)}</button>
        ))}
      </div>

      <div className="lib-bar">
        <button className="lib-order" onClick={() => setSheet('group')}><span className="ellipsis">{orderLabel}</span><ChevronDown size={16} /></button>
        <button className={`btn lib-filter-btn ${nFilters ? 'on' : ''}`} onClick={() => setSheet('filters')}>
          <SlidersHorizontal size={17} /> {t('Filtres')}{nFilters > 0 && <span className="lib-n">{nFilters}</span>}
        </button>
      </div>
      <ActiveFilters value={filters} kind={kind} onChange={setFilters} />
      <Classify />

      <div className="mt20">
        {list.length === 0 ? (
          <Empty emoji={KIND_META[kind].emoji} title={narrowed && ofKind.length ? t('Aucun résultat') : t('Rien ici pour l’instant')}>
            {narrowed && ofKind.length
              ? <button className="btn mt12" onClick={reset}>{t('Tout effacer')}</button>
              : t('Ajoute des titres en photo ou à la main avec le bouton +.')}
          </Empty>
        ) : view === 'shelf' ? (
          <div className="cubbies">
            {shelves.map((g) => <Cubby key={g.id} label={g.label ? shelfLabel(g) : ''} items={g.items} onPick={setPeek} />)}
          </div>
        ) : view === 'wall' ? (
          shelves.map((g) => (
            <section key={g.id} className="lib-wall-sec">
              {g.label && <div className="shelf-label"><h3>{shelfLabel(g)}</h3><span className="count">{g.items.length}</span></div>}
              <div className={`wall ${kind === 'game' ? '' : 'posters'}`}>
                {g.items.map((it) => <WallTile key={it.id} item={it} onPick={setPeek} />)}
              </div>
            </section>
          ))
        ) : (
          <div className="inv-list">
            {sorted.map((it) => <InventoryRow key={it.id} item={it} />)}
          </div>
        )}
      </div>

      <button className="fab" onClick={() => setSheet('add')}><Plus size={22} /> {t('Ajouter')}</button>

      {peek && <PhotoPeek item={items.find((i) => i.id === peek.id) || peek} onClose={() => setPeek(null)} />}

      {sheet === 'filters' && <FilterSheet kind={kind} items={ofKind} value={filters} count={list.length} onChange={setFilters} onClose={() => setSheet(null)} />}

      {sheet === 'group' && (
        <Sheet title={view === 'list' ? t('Trier par') : t('Ranger par')} onClose={() => setSheet(null)} accent={accent}>
          <div className="lib-choices">
            {view === 'list'
              ? (Object.keys(SORTS) as Sort[]).map((k) => <Choice key={k} on={sort === k} label={t(SORTS[k])} onClick={() => { setSort(k); setSheet(null); }} />)
              : groupsFor(kind).map((k) => <Choice key={k} on={group[kind] === k} label={t(groupLabel(k, kind))} onClick={() => { setGroup({ ...group, [kind]: k }); setSheet(null); }} />)}
          </div>
        </Sheet>
      )}

      {sheet === 'add' && (
        <Sheet title={`${t('Ajouter')} — ${KIND_META[kind].label}`} onClose={() => setSheet(null)} accent={accent}>
          <div className="col">
            <button className="action" onClick={() => { setSheet(null); nav.push({ t: 'scan', kind }); }}>
              <span className="ico"><Camera size={22} /></span>
              <span className="grow"><b>{t('Prendre une photo')}</b><small>{t('Étagère, piles de boîtes, DVD ou liste écrite — plusieurs titres d’un coup')}</small></span>
            </button>
            <button className="action" onClick={() => { setSheet(null); nav.push({ t: 'add', kind }); }}>
              <span className="ico"><Type size={22} /></span>
              <span className="grow"><b>{t('Écrire un titre')}</b><small>{t('Ajoute un ou plusieurs titres à la main')}</small></span>
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Choice({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button className={`lib-choice ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}><span className="grow">{label}</span>{on && <Check size={18} />}</button>;
}

/** Un casier façon « Kallax » : les boîtes sont empilées à plat, titre lisible sur la tranche. */
function Cubby({ label, items, onPick }: { label: string; items: Item[]; onPick: (i: Item) => void }) {
  return (
    <section className="cubby-wrap">
      {label && <div className="shelf-label"><h3>{label}</h3><span className="count">{items.length}</span></div>}
      <div className="cubby">
        <div className="stack">
          {items.map((it) => <Spine key={it.id} item={it} onPick={onPick} />)}
        </div>
      </div>
    </section>
  );
}

function useItemColor(item: Item) {
  const [c, setC] = useState<string | null>(() => cachedColor(item.id, item.image));
  useEffect(() => { setC(cachedColor(item.id, item.image, setC)); }, [item.id, item.image]);
  return c;
}

const playersShort = (i: Item) => (i.maxPlayers || i.minPlayers)
  ? (i.minPlayers && i.maxPlayers && i.minPlayers !== i.maxPlayers ? `${i.minPlayers}–${i.maxPlayers}` : `${i.maxPlayers || i.minPlayers}`)
  : '';

function Spine({ item, onPick }: { item: Item; onPick: (i: Item) => void }) {
  const col = useItemColor(item);
  const [broken, setBroken] = useState('');
  const ink = col ? inkFor(col) : inkFor('#000000');
  // Assombri quand le texte est clair, pour garder le contraste
  const bg = col ? (ink === inkFor('#000000') ? `color-mix(in srgb, ${col} 72%, black)` : col) : `color-mix(in srgb, ${gradFor(item.title)[0]} 55%, black)`;
  const isGame = item.kind === 'game';
  const thick = isGame ? 42 + Math.round(Math.min(5, item.weight || 2) * 2) : 42;
  const off = (hash(item.id) >> 3) % 4;
  const players = isGame ? playersShort(item) : '';
  const extra = isGame
    ? (item.maxTime || item.minTime ? `${item.maxTime || item.minTime}′` : '')
    : (item.kind === 'series' && item.seasons ? `${item.seasons} S` : item.year ? `${item.year}` : '');
  const wish = isWish(item), lent = isGame && !!item.lentTo;
  return (
    <button className="spine2" onClick={() => onPick(item)} title={ti(item)}
      style={{ height: thick, color: ink, width: `${97 - off}%`, marginLeft: `${off / 2}%`, background: bg }}>
      {item.image && broken !== item.image ? <img className="spine-thumb" src={item.image} alt="" loading="lazy" onError={() => setBroken(item.image!)} /> : <span className="spine-emoji">{KIND_META[item.kind].emoji}</span>}
      <span className="spine-title">{ti(item)}</span>
      {wish && <span className="tag-wish">{isGame ? t('Souhait') : t('À voir')}</span>}
      {isSugg(item) && <span className="tag-sugg">💡</span>}
      {lent && <span className="tag-lent">🤝 {item.lentTo}</span>}
      {!wish && !lent && (players || extra) && (
        <span className="spine-meta">{players && <span><Users size={12} />{players}</span>}{extra && <span>{extra}</span>}</span>
      )}
    </button>
  );
}

function WallTile({ item, onPick }: { item: Item; onPick: (i: Item) => void }) {
  const [broken, setBroken] = useState('');
  return (
    <button className="tile" onClick={() => onPick(item)} title={ti(item)}>
      <span className="tile-box" onErrorCapture={() => setBroken(item.image || '')}>
        <Cover key={item.image || ''} item={item} className="tile-cover" />
        {isWish(item) && <span className="tag-wish corner">{item.kind === 'game' ? t('Souhait') : t('À voir')}</span>}
        {isSugg(item) && <span className="tag-sugg corner">💡</span>}
        {item.lentTo && item.kind === 'game' && <span className="tag-lent corner">🤝 {item.lentTo}</span>}
      </span>
      {item.image && broken !== item.image && <span className="tile-title">{ti(item)}</span>}
    </button>
  );
}

export function InventoryRow({ item, right, onClick }: { item: Item; right?: React.ReactNode; onClick?: () => void }) {
  const nav = useNav();
  const game = item.kind === 'game';
  const types = (game ? item.categories : item.genres) || [];
  return (
    <button className="inv-row" onClick={onClick || (() => nav.push({ t: 'item', id: item.id }))}>
      <Cover key={item.image || ''} item={item} />
      <span className="inv-main">
        <span className="inv-title">
          <b className="ellipsis">{ti(item)}</b>
          {isWish(item) && <span className="tag-wish">{game ? t('Souhait') : t('À voir')}</span>}
          {isSugg(item) && <span className="tag-sugg">💡</span>}
          {item.lentTo && game && <span className="tag-lent">🤝 {item.lentTo}</span>}
        </span>
        <span className="inv-sub ellipsis">
          {item.enrichError ? <span className="bad">{t('fiche incomplète')}</span>
            : item.enriched === false ? t('fiche en préparation…')
              : types.map((x) => tv(x)).join(', ')}
        </span>
      </span>
      <span className="inv-cols">
        {game ? (
          <>
            <span>{playersShort(item) && <><Users size={13} />{playersShort(item)}</>}</span>
            <span>{(item.minTime || item.maxTime) ? <><Clock size={13} />{fmtTime(item.minTime, item.maxTime)}</> : null}</span>
            <span>{item.weight ? <><Brain size={13} />{item.weight.toFixed(1)}</> : null}</span>
          </>
        ) : (
          <>
            <span>{item.year || null}</span>
            <span>{item.kind === 'series'
              ? (item.seasons ? tp(item.seasons, '{n} saison', '{n} saisons') : null)
              : item.runtime ? <><Clock size={13} />{fmtRuntime(item.runtime)}</> : null}</span>
            <span>{item.format ? tv(item.format) : null}</span>
          </>
        )}
      </span>
      {right}
    </button>
  );
}
