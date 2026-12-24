import { useState } from 'react';
import { X, Check, ImagePlus, Users, Clock, Brain } from 'lucide-react';
import { useNav } from '../lib/nav';
import { Cover } from './ui';
import LogPlay from './LogPlay';
import ImagePicker from './ImagePicker';
import type { Item } from '../lib/types';
import { t, ti, tv, L } from '../lib/i18n';
import { fmtRuntime, fmtTime } from '../lib/util';
import { KIND_META } from '../lib/vocab';

/** Aperçu plein écran : la photo de la boîte / l'affiche, avec accès rapide à la fiche. */
export default function PhotoPeek({ item, onClose }: { item: Item; onClose: () => void }) {
  const nav = useNav();
  const [logging, setLogging] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [picking, setPicking] = useState(false);
  const [broken, setBroken] = useState('');
  const shown = item.image && broken !== item.image ? item.image : '';
  const isGame = item.kind === 'game';
  const accent = KIND_META[item.kind].color;
  const summary = L(item).summary;

  return (
    <div className="peek" onClick={onClose} style={{ '--accent': accent } as any}>
      {shown && <div className="peek-bg" style={{ backgroundImage: `url(${shown})` }} />}
      <button className="icon-btn peek-close" onClick={onClose} aria-label={t('Fermer')}><X size={20} /></button>
      <div className="peek-card" onClick={(e) => e.stopPropagation()}>
        <div className={`peek-photo ${zoom ? 'zoom' : ''}`} onClick={() => (shown ? setZoom(!zoom) : setPicking(true))}>
          {shown ? <img src={shown} alt={ti(item)} onError={() => setBroken(shown)} /> : <Cover key={item.image || ''} item={item} style={{ width: isGame ? 220 : 180 }} />}
        </div>
        <div className="peek-info">
          <h2>{ti(item)}</h2>
          <div className="peek-kind"><span style={{ color: accent }}>{KIND_META[item.kind].single}</span>{item.year ? <span>{item.year}</span> : null}</div>
          <div className="meta mt8">
            {isGame ? (
              <>
                {item.maxPlayers ? <span><Users size={13} />{item.minPlayers && item.minPlayers !== item.maxPlayers ? `${item.minPlayers}–${item.maxPlayers}` : item.maxPlayers}</span> : null}
                {item.minTime || item.maxTime ? <span><Clock size={13} />{fmtTime(item.minTime, item.maxTime)}</span> : null}
                {item.weight ? <span><Brain size={13} />{item.weight.toFixed(1)} / 5</span> : null}
              </>
            ) : (
              <>
                {item.runtime ? <span><Clock size={13} />{fmtRuntime(item.runtime)}</span> : null}
                {item.seasons ? <span>{item.seasons} {t('saisons')}</span> : null}
                {item.format ? <span>{tv(item.format)}</span> : null}
              </>
            )}
          </div>
          {summary && <p className="small muted mt8 clamp3">{summary}</p>}
          <div className="row mt12" style={{ gap: 8 }}>
            <button className="btn accent grow" onClick={() => { onClose(); nav.push({ t: 'item', id: item.id }); }}>{t('Voir la fiche')}</button>
            <button className="icon-btn peek-btn" onClick={() => setLogging(true)} aria-label={isGame ? t('On y a joué') : t('Vu')}><Check size={19} /></button>
          </div>
          <button className="btn block mt8" onClick={() => setPicking(true)}><ImagePlus size={18} /> {t('Trouver une image')}</button>
        </div>
      </div>
      {logging && <div onClick={(e) => e.stopPropagation()}><LogPlay item={item} onClose={() => setLogging(false)} /></div>}
      {picking && <div onClick={(e) => e.stopPropagation()}><ImagePicker item={item} onClose={() => setPicking(false)} /></div>}
    </div>
  );
}
