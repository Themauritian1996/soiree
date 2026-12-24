import { useEffect, useMemo, useState } from 'react';
import { Settings as Cog, KeyRound, ChevronRight, RefreshCw, Dices, Clapperboard, Tv, Users, Blend as BlendIcon, ScanLine, Shuffle, Tag } from 'lucide-react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { Avatar, Ring, Sheet, Seg } from '../components/ui';
import { useToast } from '../components/ui';
import { blend } from '../lib/scoring';
import { demoItems, demoProfiles } from '../lib/demo';
import type { Item, Kind } from '../lib/types';
import { KIND_META } from '../lib/vocab';
import { fmtPlayers, fmtTime, fmtRuntime } from '../lib/util';
import { t, ti, tp, tv, LangSwitch } from '../lib/i18n';
import { fetchDeals } from '../lib/deals';

export const KIND_ICON = { game: Dices, movie: Clapperboard, series: Tv };
export const kindOptions = () => (['game', 'movie', 'series'] as Kind[]).map((k) => {
  const I = KIND_ICON[k];
  return { v: k, label: <><I size={16} />{KIND_META[k].label}</>, c: KIND_META[k].color };
});

/** Pochette de l'utilisateur ; sans image, une boîte sobre à la couleur du type. */
export function Art({ item, className = '' }: { item: Item; className?: string }) {
  const [bad, setBad] = useState('');
  const I = KIND_ICON[item.kind];
  const img = item.image && bad !== item.image ? item.image : '';
  return (
    <div className={`art ${item.kind === 'game' ? '' : 'poster'} ${img ? 'has-img' : ''} ${className}`} style={{ '--tone': KIND_META[item.kind].color } as any}>
      {img ? <img src={img} alt="" loading="lazy" onError={() => setBad(img)} /> : <div className="art-box"><I aria-hidden /><b>{ti(item)}</b></div>}
    </div>
  );
}

const greet = () => {
  const h = new Date().getHours();
  return h < 5 ? t('Encore debout') : h < 12 ? t('Bon matin') : h < 17 ? t('Bon après-midi') : t('Bonsoir');
};

export default function Home() {
  const { active, items, profiles, settings, setActive, importData, household } = useStore();
  const nav = useNav();
  const toast = useToast();
  const [switcher, setSwitcher] = useState(false);
  const [random, setRandom] = useState(false);

  const counts = useMemo(() => ({
    game: items.filter((i) => i.kind === 'game' && i.status === 'owned').length,
    movie: items.filter((i) => i.kind === 'movie').length,
    series: items.filter((i) => i.kind === 'series').length,
  }), [items]);

  const forYou = useMemo(() => {
    if (!active) return [];
    const all = (['game', 'movie', 'series'] as Kind[]).flatMap((k) => blend([{ p: active, w: 100 }], items, { kind: k }).slice(0, 3));
    return all.sort((a, b) => b.score - a.score).slice(0, 8);
  }, [active, items]);

  const recent = items.slice(0, 10);

  const [dealCount, setDealCount] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    fetchDeals(household?.id).then((d) => { if (alive) setDealCount(d.deals.length); });
    return () => { alive = false; };
  }, [household?.id]);

  const loadDemo = async () => {
    const ps = demoProfiles();
    const hasProfiles = profiles.some((p) => p.prefs && Object.keys(p.prefs.game || {}).length);
    await importData({ items: demoItems(), profiles: hasProfiles ? undefined : ps }, !hasProfiles);
    if (!hasProfiles) setActive(ps[0].id);
    toast(t('Collection de démo chargée'));
  };

  return (
    <div className="page home">
      <div className="top">
        <button className="who" onClick={() => setSwitcher(true)}>
          {active && <Avatar p={active} />}
          <span style={{ minWidth: 0 }}>
            <span className="who-hello">{greet()},</span>
            <span className="who-name"><span className="ellipsis">{active?.name || t('toi')}</span><ChevronRight size={16} /></span>
          </span>
        </button>
        <div className="row gap6" style={{ flexShrink: 0 }}>
          <LangSwitch compact />
          <button className="icon-btn" onClick={() => nav.push({ t: 'settings' })} aria-label={t('Réglages')}><Cog size={20} /></button>
        </div>
      </div>

      {!settings.geminiKey && (
        <button className="action key-note" style={{ '--accent': 'var(--c-lamp)' } as any} onClick={() => nav.push({ t: 'settings' })}>
          <span className="ico"><KeyRound size={20} /></span>
          <span className="grow"><b>{t('Active l’IA')}</b><small>{t('Ajoute ta clé Gemini pour scanner tes photos, obtenir les règles et les fun facts.')}</small></span>
          <ChevronRight size={18} className="dim" />
        </button>
      )}

      <div className="home-top">
        {items.length === 0 ? (
          <section className="tonight tonight-empty">
            <div className="stage-boxes" aria-hidden>
              <span style={{ '--tone': 'var(--c-movie)' } as any}><Clapperboard /></span>
              <span style={{ '--tone': 'var(--c-game)' } as any}><Dices /></span>
              <span style={{ '--tone': 'var(--c-series)' } as any}><Tv /></span>
            </div>
            <h2>{t('Ta collection est vide')}</h2>
            <p className="muted">{t('Prends en photo ton étagère de jeux ou de DVD : l’IA reconnaît les titres et crée les fiches.')}</p>
            <div className="tonight-btns">
              <button className="btn accent" style={{ '--accent': 'var(--c-lamp)' } as any} onClick={() => nav.push({ t: 'scan' })}><ScanLine size={18} /> {t('Scanner')}</button>
              <button className="btn" onClick={loadDemo}>{t('Voir une démo')}</button>
            </div>
          </section>
        ) : <Tonight />}

        <div className="home-side">
          <div className="home-actions">
            <button className="action stacked" style={{ '--accent': 'var(--c-game)' } as any} onClick={() => nav.push({ t: 'party' })}>
              <span className="ico"><Users size={22} /></span>
              <span><b>{t('Entre amis')}</b><small>{t('Un quiz par invité')}</small></span>
            </button>
            <button className="action stacked" style={{ '--accent': 'var(--c-profile)' } as any} onClick={() => nav.push({ t: 'blend' })}>
              <span className="ico"><BlendIcon size={22} /></span>
              <span><b>{t('Mélange')}</b><small>{t('Vos goûts, dosés en %')}</small></span>
            </button>
            <button className="action stacked" style={{ '--accent': 'var(--c-tools)' } as any} onClick={() => nav.push({ t: 'scan' })}>
              <span className="ico"><ScanLine size={22} /></span>
              <span><b>{t('Scanner')}</b><small>{t('Photo de l’étagère ou d’une liste')}</small></span>
            </button>
            <button className="action stacked" style={{ '--accent': 'var(--c-series)' } as any} onClick={() => setRandom(true)}>
              <span className="ico"><Shuffle size={22} /></span>
              <span><b>{t('Au hasard')}</b><small>{t('Laisse le destin choisir')}</small></span>
            </button>
            <button className="action wide" style={{ '--accent': 'var(--c-lamp)' } as any} onClick={() => nav.push({ t: 'deals' })}>
              <span className="ico"><Tag size={22} /></span>
              <span className="grow"><b>{t('Aubaines')}</b><small>{dealCount == null ? t('Vérification des prix…') : dealCount > 0 ? tp(dealCount, '{n} aubaine en ce moment', '{n} aubaines en ce moment') : t('La veille vérifie les prix tous les 3 jours')}</small></span>
              {dealCount != null && dealCount > 0 && <span className="count-pill">{dealCount}</span>}
            </button>
          </div>

          <div className="home-counts">
            {(['game', 'movie', 'series'] as Kind[]).map((k) => (
              <button key={k} style={{ '--tone': KIND_META[k].color } as any} onClick={() => { nav.setLibKind(k); nav.setTab('library'); }}>
                <b>{counts[k]}</b><span>{KIND_META[k].label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <>
          {forYou.length > 0 && (
            <>
              <div className="section-title"><h2>{t('Pour {name}', { name: active?.name })}</h2><span className="tiny dim">{t('selon tes goûts')}</span></div>
              <div className="scroll-x strip">
                {forYou.map(({ item, score }) => (
                  <button key={item.id} className="strip-item" onClick={() => nav.push({ t: 'item', id: item.id })}>
                    <div className="strip-art">
                      <Art item={item} />
                      <span className="strip-score"><Ring value={score} size={36} color={KIND_META[item.kind].color} /></span>
                    </div>
                    <span className="strip-name">{ti(item)}</span>
                    <span className="tiny dim">{KIND_META[item.kind].single}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="section-title"><h2>{t('Ajoutés récemment')}</h2><button className="text-btn" onClick={() => nav.setTab('library')}>{t('Tout voir')}</button></div>
          <div className="scroll-x strip">
            {recent.map((item) => (
              <button key={item.id} className="strip-item small-item" onClick={() => nav.push({ t: 'item', id: item.id })}>
                <div className="strip-art">
                  <Art item={item} />
                  {!item.enriched && !item.enrichError && <span className="badge">…</span>}
                </div>
                <span className="strip-name">{ti(item)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <p className="tiny dim center mt28">{household.name}</p>

      {switcher && (
        <Sheet title={t('Qui utilise l’app ?')} onClose={() => setSwitcher(false)}>
          <div className="col">
            {profiles.map((p) => (
              <button key={p.id} className="ln-row" style={{ borderColor: p.id === active?.id ? p.color : undefined }} onClick={() => { setActive(p.id); setSwitcher(false); }}>
                <Avatar p={p} /><b className="grow">{p.name}</b>{p.guest && <span className="chip static">{t('Invité')}</span>}
              </button>
            ))}
            <button className="btn mt8" onClick={() => { setSwitcher(false); nav.push({ t: 'profile' }); }}>+ {t('Nouveau profil')}</button>
          </div>
        </Sheet>
      )}
      {random && <RandomPick onClose={() => setRandom(false)} />}
    </div>
  );
}

/** « Ce soir » : un vrai titre de la maison, choisi par le même classement que les suggestions. */
function Tonight() {
  const { active, items } = useStore();
  const nav = useNav();
  const home = (k: Kind) => items.some((i) => i.kind === k && i.status !== 'wishlist' && i.status !== 'watchlist' && !(k === 'game' && i.lentTo));
  const [kind, setKind] = useState<Kind>(() => (['game', 'movie', 'series'] as Kind[]).find(home) || 'game');
  const [players, setPlayers] = useState(0);
  const [minutes, setMinutes] = useState(0);
  const [n, setN] = useState(0);
  useEffect(() => { setN(0); }, [kind, players, minutes, active?.id]);

  const ranked = useMemo(() => blend(active ? [{ p: active, w: 100 }] : [], items.filter((i) => !(i.kind === 'game' && i.lentTo)),
    { kind, players: kind === 'game' && players ? players : undefined, maxMinutes: kind !== 'series' && minutes ? minutes : undefined, scope: 'have' }), [active, items, kind, players, minutes]);
  const pick = ranked.length ? ranked[n % ranked.length] : null;
  const it = pick?.item;

  const facts: [string, string][] = !it ? [] : (it.kind === 'game'
    ? [[t('Joueurs'), it.minPlayers || it.maxPlayers ? (it.minPlayers && it.maxPlayers && it.minPlayers !== it.maxPlayers ? `${it.minPlayers}–${it.maxPlayers}` : `${it.minPlayers || it.maxPlayers}`) : ''],
      [t('Durée'), fmtTime(it.minTime, it.maxTime)],
      [t('Complexité'), it.weight ? `${it.weight.toFixed(1)} / 5` : '']]
    : [[t('Année'), it.year ? `${it.year}` : ''],
      it.kind === 'movie' ? [t('Durée'), fmtRuntime(it.runtime)] : [t('Saisons'), it.seasons ? `${it.seasons}` : ''],
      [t('Genre'), it.genres?.[0] ? tv(it.genres[0]) : '']]
  ).filter(([, v]) => v) as [string, string][];

  return (
    <section className="tonight" style={{ '--tone': KIND_META[kind].color } as any}>
      <div className="row between">
        <h2>{t('Ce soir')}</h2>
        {pick && <span className="match">{t('{n} % pour toi', { n: pick.score })}</span>}
      </div>
      <div className="tonight-controls">
        <Seg value={kind} onChange={setKind} options={kindOptions()} />
        <div className="tonight-filters">
          {kind === 'game' && (
            <select className="input" aria-label={t('Joueurs')} value={players} onChange={(e) => setPlayers(+e.target.value)}>
              <option value={0}>{t('Joueurs')}</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((p) => <option key={p} value={p}>{fmtPlayers(p, p)}</option>)}
            </select>
          )}
          {kind !== 'series' && (
            <select className="input" aria-label={t('Durée')} value={minutes} onChange={(e) => setMinutes(+e.target.value)}>
              <option value={0}>{t('Durée')}</option>
              {[20, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{t('Max')} {fmtRuntime(m)}</option>)}
            </select>
          )}
        </div>
      </div>

      {it ? (
        <div className="stage">
          <button className="stage-art" onClick={() => nav.push({ t: 'item', id: it.id })} aria-label={ti(it)}>
            <Art key={it.id} item={it} />
          </button>
          <div className="stage-info">
            <h3>{ti(it)}</h3>
            {facts.length > 0 && <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
            <div className="tonight-btns">
              <button className="btn accent" style={{ '--accent': 'var(--c-lamp)' } as any} onClick={() => nav.push({ t: 'item', id: it.id })}>{t('Voir la fiche')}</button>
              <button className="btn" disabled={ranked.length < 2} onClick={() => setN(n + 1)}><RefreshCw size={16} /> {t('Autre idée')}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="stage-none">
          <p className="muted">{t('Rien à la maison ne correspond à ces critères.')}</p>
          {(players > 0 || minutes > 0) && <button className="btn sm" onClick={() => { setPlayers(0); setMinutes(0); }}>{t('Effacer')}</button>}
        </div>
      )}
    </section>
  );
}

function RandomPick({ onClose }: { onClose: () => void }) {
  const { items } = useStore();
  const nav = useNav();
  const [kind, setKind] = useState<Kind>('game');
  const [pick, setPick] = useState<Item | null>(null);
  const [spinning, setSpinning] = useState(false);
  const pool = items.filter((i) => i.kind === kind && i.status !== 'wishlist');

  const spin = () => {
    if (!pool.length) return;
    setSpinning(true);
    let n = 0;
    const iv = setInterval(() => {
      setPick(pool[Math.floor(Math.random() * pool.length)]);
      if (++n > 14) { clearInterval(iv); setSpinning(false); try { navigator.vibrate?.(40); } catch { /* */ } }
    }, 70 + n * 6);
  };

  return (
    <Sheet title={t('Au hasard')} onClose={onClose} accent="var(--c-suggest)">
      <Seg value={kind} onChange={(k) => { setKind(k); setPick(null); }} options={kindOptions()} />
      <div className="center mt20 rand-stage">
        {pick ? (
          <button className="rand-pick" onClick={() => !spinning && nav.push({ t: 'item', id: pick.id })}>
            <Art item={pick} />
            <h2 className="mt12">{ti(pick)}</h2>
            <p className="muted small row rand-facts">{(pick.kind === 'game' ? [fmtPlayers(pick.minPlayers, pick.maxPlayers), fmtTime(pick.minTime, pick.maxTime)] : [pick.year, fmtRuntime(pick.runtime)]).filter(Boolean).map((v, i) => <span key={i} className="chip static">{v}</span>)}</p>
          </button>
        ) : (
          <Dices className="rand-idle" aria-hidden />
        )}
      </div>
      <button className="btn primary block mt12" onClick={spin} disabled={spinning || !pool.length}><RefreshCw size={18} /> {pick ? t('Relancer') : t('Lancer')}</button>
    </Sheet>
  );
}
