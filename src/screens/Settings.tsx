import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Download, Upload, ExternalLink, FlaskConical, Moon, Sun, Monitor, Languages, KeyRound, Gift, Clapperboard, Database, Cpu, RefreshCw, RotateCcw, ChevronDown, ChevronUp, Check } from 'lucide-react';
import { useStore } from '../lib/store';
import { Seg, Sheet, Spinner, useToast } from '../components/ui';
import { testKey, lastModelUsed } from '../lib/gemini';
import { modelOptions, modelLabel, modelsCheckedAt, refreshModels, type ModelInfo } from '../lib/models';
import { listBackups, readBackup, snapshot, type BackupMeta, type BackupReason } from '../lib/backup';
import { demoItems, demoProfiles } from '../lib/demo';
import { firebaseEnabled } from '../lib/firebase';
import { openUrl } from '../lib/meta';
import { getLang, t, tp, useUi, type Theme } from '../lib/i18n';
import type { AiMode, Lang } from '../lib/types';

const MODES: { v: AiMode; name: string; desc: string }[] = [
  { v: 'auto', name: 'Automatique (recommandé)', desc: 'Le meilleur modèle gratuit pour chaque tâche.' },
  { v: 'fast', name: 'Rapide', desc: 'Réponses plus vives, un peu moins détaillées.' },
  { v: 'precise', name: 'Précis', desc: 'Réfléchit davantage, donc plus lent.' },
];
const TIERS = { free: 'Gratuit', paid: 'Payant', unknown: '' };
const REASONS: Record<BackupReason, string> = {
  first: 'À l’ouverture', auto: 'Hebdomadaire', signout: 'Avant une déconnexion', join: 'Avant de changer de foyer',
  sync: 'Avant une synchronisation', import: 'Avant un import',
};
const fmtDate = (d: number) => new Date(d).toLocaleDateString(getLang() === 'en' ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function Settings({ onClose }: { onClose: () => void }) {
  const { settings, updateSettings, profiles, items, plays, household, importData, restoreData, mode } = useStore();
  const { lang, setLang, theme, setTheme } = useUi();
  const toast = useToast();
  const [gk, setGk] = useState(settings.geminiKey || '');
  const [tk, setTk] = useState(settings.tmdbKey || '');
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const aiMode = settings.aiMode || 'auto';
  const [pick, setPick] = useState(aiMode === 'model');
  const [paid, setPaid] = useState<string | null>(null); // modèle payant à confirmer
  const [refreshing, setRefreshing] = useState(false);
  const [backups, setBackups] = useState<BackupMeta[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => { listBackups().then(setBackups); }, [items.length]);

  const save = async () => {
    await updateSettings({ geminiKey: gk.trim() || undefined, tmdbKey: tk.trim() || undefined });
    toast(t('Réglages enregistrés'));
  };

  const test = async () => {
    setTesting(true);
    try { await testKey({ ...settings, geminiKey: gk.trim() }); toast(`${t('Clé Gemini fonctionnelle ✅')} (${modelLabel(lastModelUsed)})`); await save(); }
    catch (e: any) { toast(e.message, true); } finally { setTesting(false); }
  };

  const refresh = async () => {
    setRefreshing(true);
    const ok = await refreshModels(gk || settings.geminiKey, true);
    setRefreshing(false);
    toast(ok ? t('Liste des modèles à jour') : t('Impossible d’actualiser la liste des modèles'), !ok);
  };

  const choose = async (m: ModelInfo) => {
    setPaid(null);
    await updateSettings({ aiMode: 'model', geminiModel: m.id });
  };

  const exportJson = async () => {
    const blob = new Blob([JSON.stringify({ app: 'soiree', version: 2, exportedAt: new Date().toISOString(), household: household.name, profiles, items, plays }, null, 1)], { type: 'application/json' });
    // Sur Android (APK), le partage natif remplace le téléchargement
    const file = new File([blob], `soiree-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: t('Sauvegarde Soirée') }); return; } } catch { /* annulé */ }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
  };

  const importJson = async (f?: File) => {
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string') : undefined);
      const data = { profiles: list(d.profiles), items: list(d.items), plays: list(d.plays) };
      if (!data.profiles && !data.items && !data.plays) throw new Error('vide');
      await snapshot('import', { household, items, plays });
      // Ajoute ce qui manque : un vieux fichier n'écrase jamais une fiche plus récente
      const n = await restoreData(data);
      toast(n.items + n.profiles + n.plays ? t('{n} titres importés', { n: n.items }) : t('Rien à restaurer : tout est déjà là'));
      setBackups(await listBackups());
    } catch (e: any) { toast(e?.message === t('Connexion requise pour restaurer.') ? e.message : t('Fichier invalide'), true); }
  };

  const restore = async (id: string) => {
    setRestoring(true);
    try {
      const b = await readBackup(id);
      if (!b) throw new Error(t('Sauvegarde illisible'));
      const n = await restoreData(b.data);
      setConfirmId(null);
      toast(n.items + n.profiles + n.plays
        ? t('Restauré : {titres} titres, {profils} profils, {parties} parties', { titres: n.items, profils: n.profiles, parties: n.plays })
        : t('Rien à restaurer : tout est déjà là'));
    } catch (e: any) { toast(e.message, true); } finally { setRestoring(false); }
  };

  const checked = modelsCheckedAt();

  return (
    <Sheet title={t('Réglages')} onClose={onClose} accent="var(--c-suggest)">
      <div className="col gap20 settings">
        <div className="card col">
          <h3 className="set-h"><Languages size={18} /> {t('Langue et affichage')}</h3>
          <Seg value={lang} onChange={(l: Lang) => setLang(l)} options={[{ v: 'fr', label: 'Français' }, { v: 'en', label: 'English' }]} />
          <Seg value={theme} onChange={(v: Theme) => setTheme(v)} options={[
            { v: 'dark', label: <><Moon size={15} /> {t('Sombre')}</> },
            { v: 'light', label: <><Sun size={15} /> {t('Clair')}</> },
            { v: 'system', label: <><Monitor size={15} /> {t('Système')}</> },
          ]} />
          <p className="tiny dim">{t('La langue et le thème sont propres à cet appareil. Les fiches, quiz et réponses de l’IA suivent la langue choisie.')}</p>
        </div>

        <div className="card col">
          <h3 className="set-h"><KeyRound size={18} /> Gemini (Google AI)</h3>
          <p className="small muted">{t('Sert à reconnaître les titres sur tes photos, générer les fiches, les règles, les fun facts, les quiz et les suggestions. Clé gratuite sur Google AI Studio.')}</p>
          <button className="set-link" onClick={() => openUrl('https://aistudio.google.com/apikey')}>{t('Obtenir une clé')} <ExternalLink size={13} /></button>
          <div className="row">
            <input className="input grow" type={show ? 'text' : 'password'} placeholder="AIza…" value={gk} onChange={(e) => setGk(e.target.value)} autoComplete="off" />
            <button className="icon-btn" onClick={() => setShow(!show)} aria-label={t('Afficher')}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div>
          <button className="btn" onClick={test} disabled={!gk.trim() || testing}>{testing ? <Spinner size={16} /> : <FlaskConical size={16} />} {t('Tester et enregistrer')}</button>
        </div>

        <div className="card col">
          <h3 className="set-h"><Cpu size={18} /> {t('Intelligence artificielle')}</h3>
          <div className="col gap6" role="radiogroup">
            {MODES.map((m) => (
              <button key={m.v} role="radio" aria-checked={aiMode === m.v} className={`set-opt ${aiMode === m.v ? 'on' : ''}`} onClick={() => { setPaid(null); updateSettings({ aiMode: m.v }); }}>
                <span className="grow"><b>{t(m.name)}</b><small>{t(m.desc)}</small></span>
                {aiMode === m.v && <Check size={18} />}
              </button>
            ))}
          </div>
          <button className="set-more" onClick={() => setPick(!pick)} aria-expanded={pick}>
            <span className="grow">{t('Choisir un modèle moi-même')}{aiMode === 'model' && settings.geminiModel && <small>{modelLabel(settings.geminiModel)}</small>}</span>
            {pick ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
          {pick && (
            <>
              <div className="col gap6">
                {modelOptions().map((m) => {
                  const on = aiMode === 'model' && settings.geminiModel === m.id;
                  return (
                    <div key={m.id}>
                      <button className={`set-opt ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => (m.tier === 'paid' && !on ? setPaid(m.id) : choose(m))}>
                        <span className="grow"><b>{m.label}</b>{m.note && <small>{t(m.note)}</small>}</span>
                        {m.isNew && <span className="set-tag new">{t('Nouveau')}</span>}
                        {TIERS[m.tier] && <span className={`set-tag ${m.tier}`}>{t(TIERS[m.tier])}</span>}
                        {on && <Check size={18} />}
                      </button>
                      {paid === m.id && (
                        <div className="set-confirm">
                          <p className="small">{t('Ce modèle est payant : Google peut facturer son utilisation sur ta clé. Le choisir quand même ?')}</p>
                          <div className="grid2">
                            <button className="btn" onClick={() => setPaid(null)}>{t('Annuler')}</button>
                            <button className="btn primary" onClick={() => choose(m)}>{t('Choisir')}</button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <button className="btn" onClick={refresh} disabled={refreshing || !(gk.trim() || settings.geminiKey)}>{refreshing ? <Spinner size={16} /> : <RefreshCw size={16} />} {t('Actualiser la liste')}</button>
              <p className="tiny dim">{checked ? t('Liste vérifiée le {date}', { date: fmtDate(checked) }) : t('Liste pas encore vérifiée chez Google')}</p>
            </>
          )}
          {lastModelUsed && <p className="tiny dim">{t('Dernier modèle utilisé : {name}', { name: modelLabel(lastModelUsed) })}</p>}
        </div>

        <div className="card col">
          <h3 className="set-h"><Gift size={18} /> {t('Infos gratuites sans clé')}</h3>
          <p className="small muted">{t('Affiches et infos des séries (TVmaze) et des films/jeux (Wikipédia) sont ajoutées automatiquement, sans clé. TMDB est optionnel pour les notes et la distribution exactes.')}</p>
        </div>

        <div className="card col">
          <h3 className="set-h"><Clapperboard size={18} /> TMDB ({t('optionnel')})</h3>
          <p className="small muted">{t('Ajoute les vraies affiches, la distribution exacte et la note des films et séries. Clé gratuite sur themoviedb.org (Paramètres → API).')}</p>
          <button className="set-link" onClick={() => openUrl('https://www.themoviedb.org/settings/api')}>{t('Obtenir une clé')} <ExternalLink size={13} /></button>
          <input className="input" type={show ? 'text' : 'password'} placeholder={t('Clé API v3 ou jeton v4')} value={tk} onChange={(e) => setTk(e.target.value)} autoComplete="off" />
        </div>

        <button className="btn primary block" onClick={save}>{t('Enregistrer')}</button>
        {mode === 'cloud' && <p className="tiny dim">{t('Les clés sont enregistrées dans ton foyer (Firestore protégé) et partagées avec ses membres.')}</p>}

        <div className="card col">
          <h3 className="set-h"><Database size={18} /> {t('Données')}</h3>
          <div className="grid2">
            <button className="btn" onClick={exportJson}><Download size={15} /> {t('Exporter')}</button>
            <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={15} /> {t('Importer')}</button>
          </div>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { importJson(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn" onClick={async () => { await importData({ items: demoItems(), profiles: profiles.length ? undefined : demoProfiles() }); toast(t('Démo ajoutée')); }}>{t('Ajouter la collection de démo')}</button>
          <div className="set-stats tiny dim">
            <span>{items.length} {t('titres')}</span>
            <span>{profiles.length} {t('profils')}</span>
            <span>{mode === 'cloud' ? t('synchronisé avec Firebase') : firebaseEnabled ? t('local (non connecté)') : t('local (Firebase non configuré)')}</span>
          </div>

          <h3 className="mt12">{t('Sauvegardes sur cet appareil')}</h3>
          <p className="tiny dim">{t('Restaurer ajoute seulement ce qui manque. Rien n’est effacé ni remplacé.')}</p>
          {!backups.length && <p className="small muted">{t('Aucune sauvegarde pour l’instant.')}</p>}
          {backups.map((b) => (
            <div key={b.id} className="set-backup">
              <div className="row">
                <div className="grow">
                  <b className="small">{fmtDate(b.at)}</b>
                  <div className="set-stats tiny muted">
                    <span>{tp(b.count, '{n} titre', '{n} titres')}</span>
                    <span>{b.name}</span>
                    <span>{b.first ? t('Première sauvegarde') : t(REASONS[b.reason])}</span>
                  </div>
                </div>
                {confirmId !== b.id && <button className="btn" onClick={() => setConfirmId(b.id)}><RotateCcw size={15} /> {t('Restaurer')}</button>}
              </div>
              {confirmId === b.id && (
                <div className="set-confirm">
                  <p className="small">{t('Ajouter au foyer « {home} » ce qui manque par rapport à cette sauvegarde de « {from} » ?', { home: household.name, from: b.name })}</p>
                  <div className="grid2">
                    <button className="btn" onClick={() => setConfirmId(null)} disabled={restoring}>{t('Annuler')}</button>
                    <button className="btn primary" onClick={() => restore(b.id)} disabled={restoring}>{restoring ? <Spinner size={16} /> : null} {t('Confirmer')}</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="tiny dim center">Soirée {__APP_VERSION__ === 'dev' ? 'dev' : `v${__APP_VERSION__}`}</p>
      </div>
    </Sheet>
  );
}
