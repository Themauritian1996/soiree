import { useState } from 'react';
import { ArrowLeft, Users, Clock, Baby, Brain, Play, Check, Trash2, RefreshCw, Pencil, ImagePlus, Send, Heart, Film, Tv, Star, Sparkles, Handshake, ExternalLink, Trophy, Radio } from 'lucide-react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { Avatar, Cover, Sheet, Stars, Spinner, useToast } from '../components/ui';
import { askAbout, enrich, translateItem } from '../lib/gemini';
import { tmdbLookup } from '../lib/tmdb';
import { profileScore } from '../lib/scoring';
import type { Facets, Item } from '../lib/types';
import { FORMATS, GAME_CATEGORIES, KIND_META, MEDIA_GENRES, MOODS, PLAY_STYLES, occasionsFor, themesFor } from '../lib/vocab';
import { fmtRuntime } from '../lib/util';
import { links, openUrl, whereToWatchUrl } from '../lib/meta';
import LogPlay from '../components/LogPlay';
import ImagePicker from '../components/ImagePicker';
import { emojiFor, playStyle } from '../lib/shelves';
import { t, tv, ti, L, getLang } from '../lib/i18n';

export default function ItemDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { items, profiles, settings, updateItem, deleteItem, rate } = useStore();
  const nav = useNav();
  const toast = useToast();
  const item = items.find((i) => i.id === id);
  const [tab, setTab] = useState<'info' | 'rules' | 'facts' | 'ask' | 'notes'>('info');
  const [editing, setEditing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [logging, setLogging] = useState(false);
  const [lending, setLending] = useState(false);
  const [viewPhoto, setViewPhoto] = useState(false);
  const [picking, setPicking] = useState(false);
  const [broken, setBroken] = useState('');

  if (!item) return null;
  const accent = KIND_META[item.kind].color;
  const isGame = item.kind === 'game';
  const wish = item.status === 'wishlist' || item.status === 'watchlist';
  const lx = L(item);
  const shown = item.image && broken !== item.image ? item.image : '';

  const translate = async () => {
    setTranslating(true);
    try {
      const lang = getLang();
      const loc = await translateItem(settings, item, lang);
      await updateItem(item.id, { loc: { ...(item.loc || {}), [lang]: loc } });
    } catch (e: any) { toast(e.message, true); } finally { setTranslating(false); }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const r = await enrich(settings, item.kind, item.title, item.year ? `(${item.year})` : '');
      let tm = null;
      try { tm = await tmdbLookup(settings, item.kind, r.originalTitle || r.title || item.title, r.year); } catch { /* */ }
      const image = item.image || tm?.image || r.image; // l'image en place ne change que par « Trouver une image »
      // Le classement déjà choisi a priorité sur celui de l'IA
      const mine = Object.fromEntries(Object.entries(item.facets || {}).filter(([, v]) => v && v.length));
      await updateItem(item.id, { ...r, ...(tm || {}), facets: { ...r.facets, ...mine }, ...(image ? { image } : {}) });
      toast(t('Fiche mise à jour'));
    } catch (e: any) { toast(e.message, true); } finally { setRefreshing(false); }
  };

  const tabs = isGame
    ? ([['info', t('Aperçu')], ['rules', t('Règles')], ['facts', t('Fun facts')], ['ask', t('Questions')], ['notes', t('Notes')]] as const)
    : ([['info', t('Aperçu')], ['facts', t('Fun facts')], ['ask', t('Questions')], ['notes', t('Notes')]] as const);

  return (
    <Sheet onClose={onClose} full accent={accent}>
      <div className="detail-hero">
        {shown && <div className="bgimg" style={{ backgroundImage: `url(${shown})` }} />}
        {!shown && <div className="bgimg flat" />}
        <div className="row between detail-bar">
          <button className="icon-btn" onClick={onClose} aria-label={t('Retour')}><ArrowLeft size={20} /></button>
          <div className="row gap6">
            <button className="icon-btn" onClick={() => setPicking(true)} aria-label={t('Trouver une image')}><ImagePlus size={18} /></button>
            <button className="icon-btn" onClick={() => setEditing(true)} aria-label={t('Modifier')}><Pencil size={18} /></button>
          </div>
        </div>
        <div className="detail-id">
          <button className="detail-cover" style={{ width: isGame ? 128 : 112 }} onClick={() => (shown ? setViewPhoto(true) : setPicking(true))}
            aria-label={shown ? t('Voir l’image') : t('Trouver une image')} onErrorCapture={() => setBroken(item.image || '')}>
            <Cover key={item.image || ''} item={item} />
            {!shown && <span className="detail-find"><ImagePlus size={16} /> {t('Trouver une image')}</span>}
          </button>
          <div className="grow" style={{ minWidth: 0 }}>
            <h1>{lx.title}</h1>
            {item.originalTitle && item.originalTitle !== lx.title && <p className="muted small">{item.originalTitle}</p>}
            <div className="detail-facts">
              <span style={{ color: accent, fontWeight: 700 }}>{KIND_META[item.kind].single}</span>
              {wish && <span>{t('souhait')}</span>}
              {item.year ? <span>{item.year}</span> : null}
              {(isGame ? item.designer : item.director) ? <span>{isGame ? item.designer : item.director}</span> : null}
              {item.tmdbRating ? <span className="row gap4"><Star size={14} color="var(--c-suggest)" fill="var(--c-suggest)" /> {item.tmdbRating}/10 TMDB</span> : null}
            </div>
          </div>
        </div>
      </div>

      {!item.enriched && !item.enrichError && settings.geminiKey && (
        <div className="card row small mt12"><Spinner size={16} /> {t('L’IA prépare la fiche…')}</div>
      )}
      {item.enrichError && (
        <div className="card row small mt12" style={{ borderColor: 'color-mix(in srgb, var(--bad) 50%, transparent)' }}>
          <span className="grow">{t('Fiche incomplète :')} {item.enrichError}</span>
          <button className="btn sm" onClick={refresh} disabled={refreshing}>{refreshing ? <Spinner size={14} /> : t('Réessayer')}</button>
        </div>
      )}

      <div className="detail-stats mt12">
        {isGame ? (
          <>
            <div className="stat"><Users size={16} color={accent} /><b>{item.minPlayers ? `${item.minPlayers}${item.maxPlayers && item.maxPlayers !== item.minPlayers ? `–${item.maxPlayers}` : ''}` : '?'}</b><small>{t('joueurs')}{item.bestPlayers ? ` (${t('idéal')} ${item.bestPlayers})` : ''}</small></div>
            <div className="stat"><Clock size={16} color={accent} /><b>{item.minTime || item.maxTime || '?'}{item.maxTime && item.minTime && item.maxTime !== item.minTime ? `–${item.maxTime}` : ''}</b><small>minutes</small></div>
            <div className="stat"><Baby size={16} color={accent} /><b>{item.minAge ? `${item.minAge}+` : '?'}</b><small>{t('âge')}</small></div>
            <div className="stat"><Brain size={16} color={accent} /><b>{item.weight ? item.weight.toFixed(1) : '?'}</b><small>{t('complexité /5')}</small></div>
          </>
        ) : (
          <>
            <div className="stat">{item.kind === 'movie' ? <Film size={16} color={accent} /> : <Tv size={16} color={accent} />}<b>{item.year || '?'}</b><small>{t('année')}</small></div>
            <div className="stat"><Clock size={16} color={accent} /><b style={{ fontSize: 15 }}>{item.runtime ? fmtRuntime(item.runtime) : '?'}</b><small>{item.kind === 'series' ? t('par épisode') : t('durée')}</small></div>
            <div className="stat"><b>{item.kind === 'series' ? item.seasons || '?' : item.format ? tv(item.format) : '—'}</b><small>{item.kind === 'series' ? t('saisons') : t('format')}</small></div>
            <div className="stat"><Baby size={16} color={accent} /><b>{item.minAge ? `${item.minAge}+` : '—'}</b><small>{t('âge')}</small></div>
          </>
        )}
      </div>

      <div className="grid2 mt12">
        <button className="btn accent" onClick={() => setLogging(true)}><Check size={18} /> {isGame ? t('On y a joué') : t('Vu')}{item.playCount ? ` (${item.playCount})` : ''}</button>
        {isGame ? (
          <button className="btn" onClick={() => nav.push({ t: 'tool', tool: 'score' })}><Play size={18} /> {t('Feuille de score')}</button>
        ) : (
          <button className="btn" onClick={() => openUrl(whereToWatchUrl(item))}><Radio size={18} /> {t('Où le voir')}</button>
        )}
      </div>

      {!isGame && (
        <button className={`chip mt12 ${wish ? 'on' : ''}`} style={{ '--accent': 'var(--c-movie)' } as any} onClick={() => updateItem(item.id, { status: wish ? 'seen' : 'watchlist' })}>
          <Heart size={14} fill={wish ? 'currentColor' : 'none'} /> {wish ? t('Dans ma liste « À voir »') : t('Ajouter à « À voir »')}
        </button>
      )}
      {!isGame ? null : item.lentTo ? (
        <div className="card row mt12" style={{ borderColor: 'color-mix(in srgb, var(--c-suggest) 50%, transparent)' }}>
          <Handshake size={20} color="var(--c-suggest)" />
          <div className="grow small"><b>{t('Prêté à {name}', { name: item.lentTo })}</b>{item.lentAt ? <div className="dim tiny">{t('depuis le {d}', { d: new Date(item.lentAt).toLocaleDateString(getLang() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long' }) })}</div> : null}</div>
          <button className="btn sm" onClick={() => updateItem(item.id, { lentTo: null, lentAt: null } as any).then(() => toast(t('Retour enregistré')))}>{t('Il est revenu')}</button>
        </div>
      ) : (
        <button className="btn mt12" onClick={() => setLending(true)}><Handshake size={15} /> {t('Prêter à quelqu’un')}</button>
      )}

      {item.whereToWatch && (
        <p className="small mt12 row gap6"><Radio size={15} color={accent} /> {t('Diffusé sur')} <b>{item.whereToWatch}</b></p>
      )}

      <div className="scroll-x detail-scroll">
        {links(item).map((l) => (
          <button key={l.url} className="chip" onClick={() => openUrl(l.url)}>{l.icon} {l.label} <ExternalLink size={12} /></button>
        ))}
      </div>

      <History item={item} />

      {/* Qui aimerait ? */}
      {profiles.length > 0 && (
        <div className="card mt20">
          <div className="row between"><h3>{t('Qui aimerait ?')}</h3><span className="tiny dim">{t('touche les étoiles pour noter')}</span></div>
          <div className="col mt12" style={{ gap: 14 }}>
            {profiles.map((p) => {
              const s = profileScore(p, item, items);
              return (
                <div key={p.id} className="row" style={{ gap: 12 }}>
                  <Avatar p={p} size="sm" />
                  <div className="grow">
                    <div className="row between small"><b>{p.name}</b><span style={{ color: p.color, fontWeight: 700 }}>{s}%</span></div>
                    <div className="bar mt8" style={{ '--pc': p.color, marginTop: 5 } as any}><div style={{ width: `${s}%` }} /></div>
                  </div>
                  <Stars value={p.ratings?.[item.id] || 0} onChange={(n) => rate(p.id, item.id, n)} size={15} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lx.missing && (
        <div className="card row small mt20" style={{ borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)' }}>
          <span className="grow">{t('Une partie de cette fiche n’existe qu’en français.')}</span>
          <button className="btn sm" onClick={translate} disabled={translating || !settings.geminiKey}>{translating ? <Spinner size={14} /> : '🌐'} {t('Traduire')}</button>
        </div>
      )}

      <div className="tab-line">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'info' && <Overview item={item} />}
      {tab === 'rules' && <RulesView item={item} onRefresh={refresh} refreshing={refreshing} />}
      {tab === 'facts' && (
        <div className="col">
          {(lx.funFacts || []).length ? lx.funFacts!.map((f, i) => (
            <div key={i} className="fact"><span style={{ fontSize: 22 }}>{['💡', '🤯', '🎯', '🏆', '🔍'][i % 5]}</span><p>{f}</p></div>
          )) : <p className="muted small">{t('Pas encore de fun facts.')}</p>}
        </div>
      )}
      {tab === 'ask' && <AskBox item={item} />}
      {tab === 'notes' && (
        <textarea className="input" rows={6} placeholder={t('Variantes maison, extensions possédées, qui a gagné…')} defaultValue={item.notes || ''}
          onBlur={(e) => e.target.value !== (item.notes || '') && updateItem(item.id, { notes: e.target.value })} />
      )}

      <hr />
      <div className="row wrap gap6">
        {(item.tags || []).includes('reco-à-valider') && (
          <button className="btn sm" style={{ background: 'color-mix(in srgb, var(--c-lamp) 22%, transparent)', borderColor: 'var(--c-lamp)' }} onClick={() => updateItem(item.id, { tags: (item.tags || []).filter((x) => x !== 'reco-à-valider') }).then(() => toast(t('Suggestion acceptée — elle fait partie de ta collection')))}>
            💡 {t('Accepter la suggestion')}
          </button>
        )}
        <button className="btn sm" onClick={refresh} disabled={refreshing || !settings.geminiKey}>{refreshing ? <Spinner size={14} /> : <RefreshCw size={15} />} {t('Régénérer la fiche')}</button>
        {isGame && <button className="btn sm" onClick={() => updateItem(item.id, { status: wish ? 'owned' : 'wishlist' })}>{wish ? t('Je l’ai maintenant') : t('Déplacer en souhaits')}</button>}
        <button className="btn sm danger" onClick={async () => { if (confirm(t('Retirer « {title} » de la collection ?', { title: lx.title }))) { await deleteItem(item.id); onClose(); } }}><Trash2 size={15} /> {t('Retirer')}</button>
      </div>

      {editing && <EditItem item={item} onClose={() => setEditing(false)} />}
      {picking && <ImagePicker item={item} onClose={() => setPicking(false)} />}
      {logging && <LogPlay item={item} onClose={() => setLogging(false)} />}
      {viewPhoto && shown && (
        <div className="peek" onClick={() => setViewPhoto(false)} style={{ alignItems: 'center' }}>
          <div className="peek-bg" style={{ backgroundImage: `url(${item.image})` }} />
          <img src={item.image} alt={lx.title} style={{ position: 'relative', maxWidth: '94vw', maxHeight: '86vh', borderRadius: 14, objectFit: 'contain', boxShadow: '0 24px 60px rgba(0,0,0,.8)' }} />
        </div>
      )}
      {lending && <LendSheet onClose={() => setLending(false)} onSave={(name) => updateItem(item.id, { lentTo: name, lentAt: Date.now() }).then(() => { setLending(false); toast(t('Prêt noté')); })} />}
    </Sheet>
  );
}

function LendSheet({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <Sheet title={t('Prêter à quelqu’un')} onClose={onClose} accent="var(--c-suggest)">
      <input className="input" autoFocus placeholder={t('Nom de la personne')} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && onSave(name.trim())} />
      <button className="btn primary block mt12" disabled={!name.trim()} onClick={() => onSave(name.trim())}>{t('Enregistrer')}</button>
    </Sheet>
  );
}

function History({ item }: { item: Item }) {
  const { plays, profiles, deletePlay } = useStore();
  const mine = plays.filter((p) => p.itemId === item.id).slice(0, 6);
  if (!mine.length) return null;
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name || id;
  return (
    <div className="card mt20">
      <h3>{item.kind === 'game' ? t('Dernières parties') : t('Visionnements')}</h3>
      <div className="col mt12" style={{ gap: 10 }}>
        {mine.map((p) => (
          <div key={p.id} className="row small" style={{ alignItems: 'flex-start' }}>
            <span className="dim tiny" style={{ width: 70, flexShrink: 0, paddingTop: 2 }}>{new Date(p.date).toLocaleDateString(getLang() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short' })}</span>
            <div className="grow">
              {p.winners.length > 0 && <div><Trophy size={13} color="var(--c-suggest)" style={{ verticalAlign: -2 }} /> <b>{p.winners.map(nameOf).join(', ')}</b></div>}
              <div className="muted">{p.players.map((x) => `${nameOf(x)}${p.scores?.[x] != null ? ` (${p.scores[x]})` : ''}`).join(', ')}</div>
              {p.notes && <div className="dim tiny">{p.notes}</div>}
            </div>
            <button className="detail-del dim" onClick={() => deletePlay(p.id)} aria-label={t('Retirer')}>✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Overview({ item }: { item: Item }) {
  const tags = item.kind === 'game' ? item.categories : item.genres;
  const lx = L(item);
  const isGameItem = item.kind === 'game';
  return (
    <div className="col gap14">
      {lx.summary && <p style={{ fontSize: 15.5 }}>{lx.summary}</p>}
      {(!!tags?.length || !!item.moods?.length) && <div className="chips">{tags?.map((c) => <span key={c} className="chip static on">{tv(c)}</span>)}{item.moods?.map((m) => <span key={m} className="chip static">{emojiFor(m)} {tv(m)}</span>)}</div>}
      <Facts title={t('Thèmes')} values={item.facets?.themes} />
      <Facts title={t('Occasions')} values={item.facets?.occasions} />
      {isGameItem && <Facts title={t('Style de jeu')} values={playStyle(item) ? [playStyle(item)!] : []} />}
      {item.facets?.franchise && <div><h3>{t('Franchise')}</h3><div className="chips mt8"><span className="chip static">{item.facets.franchise}</span></div></div>}
      {item.kind === 'game' && !!lx.mechanics?.length && (
        <div><h3>{t('Mécaniques')}</h3><div className="chips mt8">{lx.mechanics.map((m) => <span key={m} className="chip static">{m}</span>)}</div></div>
      )}
      {item.kind === 'game' && item.publisher && <div><h3>{t('Éditeur')}</h3><p className="mt8 muted">{item.publisher}</p></div>}
      {item.kind !== 'game' && !!item.cast?.length && (
        <div>
          <h3>{t('Distribution')}</h3>
          <div className="scroll-x detail-scroll">
            {item.cast.map((c) => (
              <div key={c} style={{ width: 82, flexShrink: 0, textAlign: 'center' }}>
                <div className="avatar lg" style={{ '--pc': 'var(--c-movie)', margin: '0 auto', fontSize: 20, fontFamily: 'var(--display)', fontWeight: 700 } as any}>{c.split(' ').map((w) => w[0]).slice(0, 2).join('')}</div>
                <div className="tiny mt8">{c}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {item.kind !== 'game' && item.director && <div><h3>{item.kind === 'series' ? t('Création') : t('Réalisation')}</h3><p className="mt8 muted">{item.director}</p></div>}
      {item.lastPlayed && <p className="tiny dim">{t('Dernière fois :')} {new Date(item.lastPlayed).toLocaleDateString(getLang() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
    </div>
  );
}

function RulesView({ item, onRefresh, refreshing }: { item: Item; onRefresh: () => void; refreshing: boolean }) {
  const r = L(item).rules;
  if (!r) return (
    <div className="empty"><div className="em">📖</div><p>{t('Les règles n’ont pas encore été générées.')}</p>
      <button className="btn mt12" onClick={onRefresh} disabled={refreshing}>{refreshing ? <Spinner size={16} /> : <Sparkles size={16} />} {t('Générer les règles')}</button></div>
  );
  const Block = ({ title, emoji, children }: { title: string; emoji: string; children: React.ReactNode }) => (
    <div className="card"><h3>{emoji} {title}</h3><div className="mt8 muted" style={{ color: 'var(--tx)' }}>{children}</div></div>
  );
  return (
    <div className="col rules gap14">
      {r.goal && <Block title={t('But du jeu')} emoji="🎯">{r.goal}</Block>}
      {!!r.setup?.length && <Block title={t('Mise en place')} emoji="🧩"><ol>{r.setup.map((s, i) => <li key={i}>{s}</li>)}</ol></Block>}
      {!!r.turn?.length && <Block title={t('Déroulement d’un tour')} emoji="🔁"><ol>{r.turn.map((s, i) => <li key={i}>{s}</li>)}</ol></Block>}
      {r.end && <Block title={t('Fin de partie')} emoji="🏁">{r.end}</Block>}
      {!!r.tips?.length && <Block title={t('Conseils')} emoji="💡"><ul>{r.tips.map((s, i) => <li key={i}>{s}</li>)}</ul></Block>}
      {!!r.variants?.length && <Block title={t('Variantes')} emoji="🔀"><ul>{r.variants.map((s, i) => <li key={i}>{s}</li>)}</ul></Block>}
      <p className="tiny dim">{t('Résumé généré par IA : en cas de doute, le livret officiel a toujours raison.')}</p>
    </div>
  );
}

function AskBox({ item }: { item: Item }) {
  const { settings } = useStore();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<{ q: string; a: string }[]>([]);
  const ideas = item.kind === 'game'
    ? [t('Explique-moi le jeu en 1 minute'), t('Comment ça marche à 2 joueurs ?'), t('Quelle est l’erreur de règle la plus fréquente ?'), t('Une stratégie pour gagner ma première partie ?')]
    : [t('Faut-il avoir vu autre chose avant ?'), t('C’est adapté pour un ado ?'), t('Si on a aimé ça, quoi regarder ensuite ?'), t('Des clins d’œil à repérer ?')];
  const ask = async (question: string) => {
    if (!question.trim()) return;
    setBusy(true);
    try {
      const a = await askAbout(settings, item, question, hist.slice(-3));
      setHist((h) => [...h, { q: question, a }]);
      setQ('');
    } catch (e: any) { toast(e.message, true); } finally { setBusy(false); }
  };
  return (
    <div className="col">
      {hist.length === 0 && <div className="chips">{ideas.map((i) => <button key={i} className="chip" onClick={() => ask(i)} disabled={busy}>{i}</button>)}</div>}
      {hist.map((h, i) => (
        <div key={i} className="col" style={{ gap: 8 }}>
          <div style={{ alignSelf: 'flex-end', background: 'var(--accent)', color: 'var(--on-accent)', padding: '9px 13px', borderRadius: '16px 16px 4px 16px', maxWidth: '85%' }}>{h.q}</div>
          <div className="card answer" style={{ borderRadius: '16px 16px 16px 4px' }}>{h.a}</div>
        </div>
      ))}
      {busy && <div className="row small muted"><Spinner size={16} /> {t('Réflexion…')}</div>}
      <div className="row mt8">
        <input className="input grow" placeholder={t('Pose ta question…')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask(q)} />
        <button className="icon-btn" style={{ background: 'var(--accent)', color: 'var(--on-accent)', border: 0 }} aria-label={t('Envoyer')} onClick={() => ask(q)} disabled={busy || !q.trim()}><Send size={18} /></button>
      </div>
    </div>
  );
}

function Facts({ title, values }: { title: string; values?: string[] | null }) {
  if (!values?.length) return null;
  return <div><h3>{title}</h3><div className="chips mt8">{values.map((v) => <span key={v} className="chip static">{emojiFor(v)} {tv(v)}</span>)}</div></div>;
}

const NUMS = ['year', 'minAge', 'minPlayers', 'maxPlayers', 'minTime', 'maxTime', 'weight', 'runtime', 'seasons'] as const;
const LISTS = ['categories', 'genres', 'moods'] as const;

/** Valeurs modifiables d'une fiche, sous une forme comparable (les champs vides ont tous la même). */
function draftOf(item: Item) {
  const d: Record<string, any> = { title: ti(item), format: item.format || null, themes: item.facets?.themes || [], occasions: item.facets?.occasions || [], play: item.facets?.play || null, franchise: item.facets?.franchise || '' };
  for (const k of NUMS) d[k] = item[k] ?? null;
  for (const k of LISTS) d[k] = item[k] || [];
  return d;
}

function EditItem({ item, onClose }: { item: Item; onClose: () => void }) {
  const { updateItem } = useStore();
  const toast = useToast();
  const [start] = useState(() => draftOf(item)); // ce que la fiche contenait à l'ouverture
  const [d, setD] = useState(start);
  const set = (k: string, v: unknown) => setD((x) => ({ ...x, [k]: v }));
  const isGame = item.kind === 'game';

  /** N'écrit que ce qui a été changé ; un champ vidé part en null ou [] (jamais undefined). */
  const save = () => {
    const changed = (k: string) => JSON.stringify(d[k]) !== JSON.stringify(start[k]);
    const patch: Record<string, any> = {};
    for (const k of [...NUMS, ...LISTS, 'format']) if (changed(k)) patch[k] = d[k];
    const facets: Record<string, any> = {};
    for (const k of ['themes', 'occasions', 'play'] as const) if (changed(k)) facets[k] = d[k];
    if (changed('franchise') && d.franchise.trim() !== start.franchise) facets.franchise = d.franchise.trim() || null;
    if (Object.keys(facets).length) patch.facets = { ...item.facets, ...facets } as Facets;
    const title = d.title.trim();
    if (changed('title') && title) {
      // Le titre modifié est celui de la langue affichée
      if (getLang() === 'en' && item.loc?.en) patch.loc = { ...item.loc, en: { ...item.loc.en, title } };
      else {
        patch.title = title;
        if (getLang() === 'fr' && item.loc?.fr?.title) patch.loc = { ...item.loc, fr: { ...item.loc.fr, title } };
      }
    }
    // Sans attendre : hors ligne, l'écriture ne se confirme qu'au retour du réseau
    if (Object.keys(patch).length) updateItem(item.id, patch as Partial<Item>).catch((e) => toast(e?.message || t('Erreur'), true));
    onClose();
  };

  const num = (k: (typeof NUMS)[number], label: string) => (
    <div className="field"><label>{label}</label><input className="input" inputMode="numeric" value={d[k] ?? ''}
      onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); set(k, v ? Number(v) : null); }} /></div>
  );
  const multi = (k: string, label: string, options: { key: string }[]) => {
    const cur = d[k] as string[];
    // Une valeur hors vocabulaire reste visible, pour pouvoir la retirer
    const keys = [...options.map((o) => o.key), ...(start[k] as string[]).filter((v) => !options.some((o) => o.key === v))];
    return (
      <div className="field"><label>{label}</label>
        <div className="chips">{keys.map((v) => (
          <button key={v} className={`chip ${cur.includes(v) ? 'on' : ''}`} aria-pressed={cur.includes(v)} onClick={() => set(k, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v])}>{emojiFor(v)} {tv(v)}</button>
        ))}</div>
      </div>
    );
  };
  const single = (k: 'play' | 'format', label: string, options: string[]) => (
    <div className="field"><label>{label}</label>
      <div className="chips">{options.map((v) => <button key={v} className={`chip ${d[k] === v ? 'on' : ''}`} aria-pressed={d[k] === v} onClick={() => set(k, d[k] === v ? null : v)}>{emojiFor(v)} {tv(v)}</button>)}</div>
    </div>
  );

  return (
    <Sheet title={t('Modifier')} onClose={onClose} accent={KIND_META[item.kind].color}>
      <div className="col gap14 detail-edit">
        <div className="field"><label>{t('Titre')}</label><input className="input" value={d.title} onChange={(e) => set('title', e.target.value)} /></div>
        <div className="grid2">{num('year', t('Année'))}{num('minAge', t('Âge min.'))}</div>
        {isGame ? (
          <>
            <div className="grid2">
              {num('minPlayers', t('Joueurs min.'))}{num('maxPlayers', t('Joueurs max.'))}
              {num('minTime', t('Durée min. (min)'))}{num('maxTime', t('Durée max. (min)'))}
            </div>
            <div className="field"><label>{t('Complexité')} : {d.weight?.toFixed(1) ?? '—'} / 5</label>
              <div className="row">
                <input className="grow" type="range" min={1} max={5} step={0.1} value={d.weight ?? 2.5} onChange={(e) => set('weight', +e.target.value)} aria-label={t('Complexité')} />
                <button className="btn sm" disabled={d.weight == null} onClick={() => set('weight', null)}>{t('Effacer')}</button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="grid2">{num('runtime', t('Durée (min)'))}{item.kind === 'series' && num('seasons', t('Saisons'))}</div>
            {single('format', t('Format'), FORMATS)}
          </>
        )}
        {multi(isGame ? 'categories' : 'genres', isGame ? t('Types') : t('Genres'), isGame ? GAME_CATEGORIES : MEDIA_GENRES)}
        {!isGame && multi('moods', t('Ambiances'), MOODS)}
        {isGame && single('play', t('Style de jeu'), PLAY_STYLES.map((x) => x.key))}
        {multi('themes', t('Thèmes'), themesFor(item.kind))}
        {multi('occasions', t('Occasions'), occasionsFor(item.kind))}
        <div className="field"><label>{t('Franchise')}</label><input className="input" value={d.franchise} onChange={(e) => set('franchise', e.target.value)} /></div>
        <button className="btn accent" onClick={save}>{t('Enregistrer')}</button>
      </div>
    </Sheet>
  );
}
