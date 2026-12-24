import { useEffect, useRef, useState } from 'react';
import { Camera, Images, Search } from 'lucide-react';
import { useStore } from '../lib/store';
import { Sheet, Spinner, useToast } from './ui';
import type { Item } from '../lib/types';
import { findImages, IMAGE_TRY, namesOf, type ImageHit } from '../lib/meta';
import { tmdbLookup } from '../lib/tmdb';
import { fileToImage, resize } from '../lib/image';
import { KIND_META } from '../lib/vocab';
import { t, ti } from '../lib/i18n';

/** Relancer la recherche d'image d'une fiche, choisir parmi les résultats, ou prendre sa propre photo.
 *  L'image actuelle reste en place tant que rien n'est choisi. */
export default function ImagePicker({ item, onClose }: { item: Item; onClose: () => void }) {
  const { updateItem, settings } = useStore();
  const toast = useToast();
  const [q, setQ] = useState(namesOf(item)[0]);
  const [hits, setHits] = useState<ImageHit[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const [state, setState] = useState<'busy' | 'done' | 'offline'>('busy');
  const run = useRef(0);
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);

  const search = async (query: string) => {
    if (!query.trim()) return;
    const id = ++run.current;
    setState('busy'); setHits([]); setBad([]);
    const [free, tm] = await Promise.all([
      // Titre de départ : on cherche aussi sous ses autres noms (original, anglais, français)
      findImages(item.kind, query === namesOf(item)[0] ? namesOf(item) : [query], item.year),
      item.kind === 'game' ? null : tmdbLookup(settings, item.kind, query, item.year).catch(() => null),
    ]);
    if (id !== run.current) return;
    const all = [...(tm?.image ? [{ url: tm.image, from: 'TMDB', title: query, score: 3 }] : []), ...free.hits];
    setHits(all);
    setState(!all.length && free.failed ? 'offline' : 'done');
  };
  useEffect(() => { search(q); return () => { run.current++; }; }, []);

  const save = async (image: string) => {
    updateItem(item.id, { image, imageTry: IMAGE_TRY }).catch((e) => toast(e?.message || t('Erreur'), true)); // sans attendre : marche aussi hors ligne
    toast(t('Image mise à jour')); onClose();
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    try { await save(resize(await fileToImage(f), 700, 0.82)); } catch { toast(t('Image illisible'), true); }
  };

  const shown = hits.filter((h) => !bad.includes(h.url));
  return (
    <Sheet title={t('Image de {title}', { title: ti(item) })} onClose={onClose} accent={KIND_META[item.kind].color}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); search(q); }}>
        <input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Titre à chercher')} enterKeyHint="search" />
        <button className="btn accent" type="submit" disabled={state === 'busy' || !q.trim()}>{state === 'busy' ? <Spinner size={16} /> : <Search size={17} />} {t('Chercher')}</button>
      </form>
      <div style={{ minHeight: 150 }} className="mt12" aria-live="polite">
        {state === 'busy' && <p className="row small muted"><Spinner size={16} /> {t('Recherche d’images…')}</p>}
        {state === 'offline' && <p className="small muted">{t('Recherche impossible. Vérifie ta connexion, puis relance.')}</p>}
        {state === 'done' && shown.length === 0 && <p className="small muted">{t('Aucune image trouvée. Essaie le titre anglais ou original, ou prends la boîte en photo.')}</p>}
        {shown.length > 0 && (
          <div className="pick-grid">
            {shown.map((h) => (
              <button key={h.url} onClick={() => save(h.url)} aria-label={t('Choisir cette image ({from})', { from: `${h.title}, ${h.from}` })}>
                <img src={h.url} alt="" loading="lazy" onError={() => setBad((b) => [...b, h.url])} />
                <span className="ellipsis">{h.title}</span><small className="ellipsis">{h.from}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid2 mt12">
        <button className="btn" onClick={() => cam.current?.click()}><Camera size={18} /> {t('Prendre en photo')}</button>
        <button className="btn" onClick={() => gal.current?.click()}><Images size={18} /> {t('Galerie')}</button>
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </Sheet>
  );
}
