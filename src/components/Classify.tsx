import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { classifyBatch } from '../lib/gemini';
import { fillMissing, needsClassify } from '../lib/classify';
import type { Item, Kind } from '../lib/types';
import { t, tp } from '../lib/i18n';

// Valables pour la session : un titre déjà passé n'est pas retraité, un bandeau masqué le reste.
const tried = new Set<string>();
let hidden = false;

type Run = { done: number; total: number; stopping: boolean };

/** Bandeau discret : complète le classement des fiches incomplètes, par lots de 15. */
export default function Classify() {
  const { items, settings, updateItem } = useStore();
  const itemsRef = useRef(items);
  itemsRef.current = items; // toujours la version courante au moment d'écrire
  const [run, setRun] = useState<Run | null>(null);
  const [result, setResult] = useState<{ msg: string; err?: string } | null>(null);
  const [, redraw] = useState(0);
  const stop = useRef(false);
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);

  const todo = items.filter((i) => needsClassify(i) && !tried.has(i.id) && !(i.enriched === false && !i.enrichError));

  const start = async () => {
    const queue: { kind: Kind; batch: Item[] }[] = [];
    for (const kind of ['game', 'movie', 'series'] as Kind[]) {
      const list = todo.filter((i) => i.kind === kind);
      for (let i = 0; i < list.length; i += 15) queue.push({ kind, batch: list.slice(i, i + 15) });
    }
    const total = todo.length;
    let done = 0, filled = 0, left = 0, failure = '';
    stop.current = false;
    setResult(null);
    setRun({ done, total, stopping: false });
    for (const { kind, batch } of queue) {
      if (stop.current || failure) break;
      try {
        const res = await classifyBatch(settings, kind, batch);
        // Écran quitté : la liste lue ici ne serait plus à jour, on n'écrit rien.
        if (gone.current) return;
        for (const b of batch) {
          tried.add(b.id);
          const now = itemsRef.current.find((i) => i.id === b.id);
          if (!now) continue; // retiré entre-temps : surtout ne pas le recréer
          const patch = fillMissing(now, res[b.id]);
          if (patch) { filled++; updateItem(b.id, patch).catch((e) => { failure = e?.message || String(e); }); }
          if (needsClassify({ ...now, ...patch })) left++;
        }
        done += batch.length;
        setRun({ done, total, stopping: stop.current });
      } catch (e: any) { failure = e?.message || String(e); }
    }
    if (gone.current) return;
    setRun(null);
    const parts = [tp(filled, '{n} titre mieux classé.', '{n} titres mieux classés.')];
    if (left) parts.push(tp(left, '{n} titre reste incomplet.', '{n} titres restent incomplets.'));
    setResult({ msg: parts.join(' '), err: failure || undefined });
  };

  if (run) {
    return (
      <div className="lib-classify" aria-live="polite">
        <div className="grow">
          <div>{t('Classement en cours : {done} sur {total}', { done: run.done, total: run.total })}</div>
          <div className="progress"><div style={{ width: `${Math.max(6, (run.done / run.total) * 100)}%` }} /></div>
        </div>
        <button className="btn sm" disabled={run.stopping} onClick={() => { stop.current = true; setRun({ ...run, stopping: true }); }}>{run.stopping ? t('Arrêt…') : t('Arrêter')}</button>
      </div>
    );
  }
  if (result) {
    return (
      <div className="lib-classify" role="status">
        <div className="grow">
          {result.err && <div className="err">{t('Classement interrompu :')} {result.err}</div>}
          <div>{result.msg}</div>
        </div>
        <button className="icon-btn plain" onClick={() => setResult(null)} aria-label={t('Fermer')}><X size={18} /></button>
      </div>
    );
  }
  if (hidden || !settings.geminiKey || !todo.length) return null;
  return (
    <div className="lib-classify">
      <Sparkles size={18} />
      <div className="grow">{tp(todo.length, '{n} titre à mieux classer', '{n} titres à mieux classer')}</div>
      <button className="btn sm accent" onClick={start}>{t('Classer')}</button>
      <button className="icon-btn plain" onClick={() => { hidden = true; redraw((n) => n + 1); }} aria-label={t('Masquer')}><X size={18} /></button>
    </div>
  );
}
