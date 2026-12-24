import { useMemo, useState } from 'react';
import { ChevronRight, Users, Blend as BlendIcon } from 'lucide-react';
import { useStore } from '../lib/store';
import { useNav } from '../lib/nav';
import { Avatar, Seg, Stepper } from '../components/ui';
import { blend } from '../lib/scoring';
import { Results } from './Blend';
import { kindOptions } from './Home';
import type { Kind } from '../lib/types';
import { fmtRuntime } from '../lib/util';
import { t } from '../lib/i18n';

export default function Suggest() {
  const { active, items, profiles, setActive } = useStore();
  const nav = useNav();
  const [kind, setKind] = useState<Kind>('game');
  const [players, setPlayers] = useState(2);
  const [minutes, setMinutes] = useState(0);

  const ranked = useMemo(() => (active ? blend([{ p: active, w: 100 }], items, { kind, players: kind === 'game' ? players : undefined, maxMinutes: minutes || undefined, includeWishlist: true }) : []),
    [active, items, kind, players, minutes]);

  return (
    <div className="page lamp" style={{ '--accent': 'var(--c-suggest)' } as any}>
      <div className="top"><div><h1>{t('Suggestions')}</h1><div className="sub">{t('Qu’est-ce qu’on fait ce soir ?')}</div></div></div>

      <div className="col">
        <button className="action" style={{ '--accent': 'var(--c-game)' } as any} onClick={() => nav.push({ t: 'party' })}>
          <span className="ico"><Users size={22} /></span>
          <span className="grow"><b>{t('Soirée entre amis')}</b><small>{t('Un quiz par invité, le bon jeu pour le groupe')}</small></span>
          <ChevronRight size={18} className="dim" />
        </button>
        <button className="action" style={{ '--accent': 'var(--c-profile)' } as any} onClick={() => nav.push({ t: 'blend', kind })}>
          <span className="ico"><BlendIcon size={22} /></span>
          <span className="grow"><b>{t('Mélange de profils')}</b><small>{t('Combinez vos goûts et faites pencher la balance : 70 % toi, 30 % l’autre…')}</small></span>
          <ChevronRight size={18} className="dim" />
        </button>
      </div>

      <div className="section-title">
        <h2>{t('Juste pour moi')}</h2>
        <div className="who-pick">
          {profiles.map((p) => (
            <button key={p.id} className={p.id === active?.id ? 'on' : ''} style={{ '--pc': p.color } as any} onClick={() => setActive(p.id)} title={p.name} aria-label={p.name} aria-pressed={p.id === active?.id}><Avatar p={p} size="sm" /></button>
          ))}
        </div>
      </div>
      <Seg value={kind} onChange={setKind} options={kindOptions()} />
      <div className="filters-row mt12">
        {kind === 'game' && <Stepper value={players} onChange={setPlayers} min={1} max={12} label={t('joueurs')} />}
        <select className="input" value={minutes} onChange={(e) => setMinutes(+e.target.value)}>
          <option value={0}>{t('Temps : peu importe')}</option>
          {[20, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{t('Max')} {fmtRuntime(m)}</option>)}
        </select>
      </div>
      {active ? (
        <Results ranked={ranked} who={[{ p: active, w: 100 }]} kind={kind} context={`for ${active.name}${kind === 'game' ? `, ${players} players` : ''}${minutes ? `, max ${minutes} min` : ''}`} />
      ) : (
        <button className="card click row mt20" onClick={() => nav.push({ t: 'profile' })}><span className="grow">{t('Crée ton profil pour des suggestions personnalisées')}</span><ChevronRight size={18} /></button>
      )}
    </div>
  );
}
