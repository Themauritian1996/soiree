import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  doc, getDoc, setDoc, updateDoc, onSnapshot, collection, deleteDoc, writeBatch, arrayUnion,
  getDocFromServer, getDocsFromServer, runTransaction,
} from 'firebase/firestore';
import { db, firebaseEnabled, watchUser, signOut as fbSignOut } from './firebase';
import { initPush } from './push';
import { snapshot } from './backup';
import type { Household, Item, Play, Profile, Settings } from './types';
import { lsGet, lsSet, stripUndefined, uid } from './util';
import { PROFILE_COLORS, PROFILE_EMOJIS } from './vocab';
import { t } from './i18n';

type Mode = 'loading' | 'signedOut' | 'local' | 'cloud';

// Garde : initPush() n'est appelé qu'une fois par uid et par session.
const pushRegistered = new Set<string>();

export function newProfile(name: string, i = 0, guest = false): Profile {
  return {
    id: uid(8), name, guest,
    emoji: PROFILE_EMOJIS[i % PROFILE_EMOJIS.length],
    color: PROFILE_COLORS[i % PROFILE_COLORS.length],
    prefs: { game: {}, media: {}, weight: 2.5, maxTime: 90, moods: {} },
    ratings: {}, createdAt: Date.now(),
  };
}

/** Découpe prudente : Firestore limite un lot à 500 écritures et ~10 Mo, et les images sont des dataURL. */
function chunks<T>(list: T[], max = 50, bytes = 4e6): T[][] {
  const out: T[][] = [];
  let cur: T[] = [], size = 0;
  for (const x of list) {
    const n = JSON.stringify(x).length;
    if (cur.length && (cur.length >= max || size + n > bytes)) { out.push(cur); cur = []; size = 0; }
    cur.push(x); size += n;
  }
  if (cur.length) out.push(cur);
  return out;
}

const emptyHousehold = (name = t('Ma maison')): Household => ({ id: 'local', name, members: [], profiles: [], settings: {} });

interface Ctx {
  mode: Mode;
  user: User | null;
  household: Household;
  items: Item[];
  plays: Play[];
  profiles: Profile[];
  settings: Settings;
  activeId: string | null;
  active: Profile | null;
  syncing: boolean;
  error: string | null;
  setActive: (id: string) => void;
  useLocal: () => void;
  signOut: () => Promise<void>;
  addItems: (items: Item[]) => Promise<void>;
  updateItem: (id: string, patch: Partial<Item>) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  addPlay: (p: Play) => Promise<void>;
  deletePlay: (id: string) => Promise<void>;
  saveProfile: (p: Profile) => Promise<void>;
  deleteProfile: (id: string) => Promise<void>;
  rate: (profileId: string, itemId: string, n: number) => Promise<void>;
  updateSettings: (s: Partial<Settings>) => Promise<void>;
  renameHousehold: (name: string) => Promise<void>;
  joinHousehold: (code: string) => Promise<void>;
  importData: (data: { profiles?: Profile[]; items?: Item[]; settings?: Settings; plays?: Play[] }, replace?: boolean) => Promise<void>;
  /** Ajoute seulement ce qui manque (id absent) : n'écrase et n'efface rien. */
  restoreData: (data: { profiles?: Profile[]; items?: Item[]; plays?: Play[] }) => Promise<{ items: number; profiles: number; plays: number }>;
}

const StoreCtx = createContext<Ctx>(null as any);
export const useStore = () => useContext(StoreCtx);

const LS_H = 'soiree.household';
const LS_I = 'soiree.items';
const LS_P = 'soiree.plays';
const LS_MODE = 'soiree.mode';
const LS_ACTIVE = 'soiree.active';
// Parties que le nuage a refusées : on les garde sur l'appareil
const LS_UNSYNCED = 'soiree.plays.unsynced';
const unsynced = () => lsGet<string[]>(LS_UNSYNCED, []);
// Foyers dont le journal local (v1) a déjà été versé une fois dans le nuage
const LS_MERGED = 'soiree.plays.merged';
const merged = () => lsGet<string[]>(LS_MERGED, []);
const setMerged = (hid: string) => lsSet(LS_MERGED, [...new Set([...merged(), hid])]);
/** Document abîmé (fiche retirée pendant un traitement de fond en v1) : masqué, jamais effacé. */
const usable = (i: Item) => !!i && typeof i.title === 'string' && ['game', 'movie', 'series'].includes(i.kind);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [household, setHousehold] = useState<Household>(() => lsGet(LS_H, emptyHousehold()));
  const [items, setItems] = useState<Item[]>(() => lsGet(LS_I, [] as Item[]).filter(usable));
  const [plays, setPlays] = useState<Play[]>(() => lsGet(LS_P, [] as Play[]));
  const [activeId, setActiveId] = useState<string | null>(() => lsGet(LS_ACTIVE, null as string | null));
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hRef = useRef(household);
  hRef.current = household;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const playsRef = useRef(plays);
  playsRef.current = plays;
  // Foyers dont le document et les titres sont bien arrivés du nuage
  const loaded = useRef({ h: '', i: '' });
  const current = () => ({ household: hRef.current, items: itemsRef.current, plays: playsRef.current });

  // ---------- Sauvegardes ----------
  // Les données telles que trouvées à l'ouverture, avant que quoi que ce soit ne les remplace
  const boot = useRef({ household, items, plays });
  useEffect(() => { snapshot('first', boot.current); }, []);
  // Ensuite une par semaine (et la première si l'appareil était vide à l'ouverture) : vérifié une fois par foyer
  const checked = useRef('');
  useEffect(() => {
    if ((mode !== 'cloud' && mode !== 'local') || !items.length || checked.current === household.id) return;
    if (mode === 'cloud' && (loaded.current.h !== household.id || loaded.current.i !== household.id)) return;
    checked.current = household.id;
    snapshot('auto', { household, items, plays });
  }, [mode, household, items, plays]);

  // ---------- Auth ----------
  useEffect(() => {
    if (!firebaseEnabled) {
      setMode(lsGet<string>(LS_MODE, '') === 'local' ? 'local' : 'signedOut');
      return;
    }
    return watchUser((u) => {
      setUser(u);
      if (u) {
        setMode('cloud');
        if (!pushRegistered.has(u.uid)) {
          pushRegistered.add(u.uid);
          initPush(u.uid);
        }
      } else setMode(lsGet<string>(LS_MODE, '') === 'local' ? 'local' : 'signedOut');
    });
  }, []);

  // ---------- Cloud subscription ----------
  useEffect(() => {
    if (mode !== 'cloud' || !user || !db) return;
    const fdb = db;
    let unsubH = () => {};
    let unsubI = () => {};
    let unsubP = () => {};
    let cancelled = false;
    let firstPlays = true;
    loaded.current = { h: '', i: '' };
    (async () => {
      try {
        setSyncing(true);
        // Données encore locales : on les met à l'abri avant que le nuage ne les remplace
        if (hRef.current.id === 'local') await snapshot('sync', current());
        const uref = doc(fdb, 'users', user.uid);
        const usnap = await getDoc(uref);
        let hid: string | undefined = usnap.exists() ? usnap.data().householdId : undefined;
        if (!hid) {
          // Nouveau foyer : on y verse les données locales s'il y en a
          hid = uid(20);
          const local = lsGet<Household>(LS_H, emptyHousehold());
          const localItems = lsGet<Item[]>(LS_I, []);
          const profiles = local.profiles.length ? local.profiles : [newProfile(user.displayName?.split(' ')[0] || t('Moi'), 0)];
          await setDoc(doc(fdb, 'households', hid), stripUndefined({
            name: local.name || t('Ma maison'), members: [user.uid], profiles, settings: local.settings || {},
          }));
          await setDoc(uref, { householdId: hid, email: user.email || null }, { merge: true });
          for (const part of chunks(localItems)) {
            const b = writeBatch(fdb);
            part.forEach((it) => b.set(doc(fdb, 'households', hid!, 'items', it.id), stripUndefined(it)));
            await b.commit();
          }
        }
        if (cancelled) return;
        const finalHid = hid;
        unsubH = onSnapshot(doc(fdb, 'households', finalHid), (s) => {
          if (!s.exists()) return;
          const d = s.data() as Omit<Household, 'id'>;
          const h: Household = { id: finalHid, name: d.name, members: d.members || [], profiles: d.profiles || [], settings: d.settings || {} };
          hRef.current = h;
          loaded.current.h = finalHid;
          setHousehold(h);
          lsSet(LS_H, h);
          setSyncing(false);
        }, (e) => { setError(e.message); setSyncing(false); });
        unsubI = onSnapshot(collection(fdb, 'households', finalHid, 'items'), (s) => {
          const arr = s.docs.map((d) => ({ ...(d.data() as Item), id: d.id })).filter(usable);
          arr.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
          loaded.current.i = finalHid;
          setItems(arr);
          lsSet(LS_I, arr);
        }, (e) => setError(e.message));
        unsubP = onSnapshot(collection(fdb, 'households', finalHid, 'plays'), (s) => {
          const cloud = s.docs.map((d) => ({ ...(d.data() as Play), id: d.id }));
          const have = new Set(cloud.map((p) => p.id));
          // Le cache peut être incomplet : il complète la copie locale au lieu de la remplacer
          const keep = s.metadata.fromCache ? null : new Set(unsynced());
          const extra = playsRef.current.filter((p) => !have.has(p.id) && (!keep || keep.has(p.id)));
          if (!s.metadata.fromCache && firstPlays) {
            firstPlays = false;
            // Une seule fois : les parties v1 restées sur l'appareil rejoignent le nuage au lieu de disparaître
            const mine = [finalHid, 'local'].includes(boot.current.household.id);
            if (mine && !merged().includes(finalHid)) {
              playsRef.current.filter((p) => !have.has(p.id) && !keep!.has(p.id)).forEach((p) => { keep!.add(p.id); extra.push(p); });
              lsSet(LS_UNSYNCED, [...keep!]);
            }
            setMerged(finalHid);
            // Parties en attente : nouvel essai d'envoi
            playsRef.current.filter((p) => !have.has(p.id) && keep!.has(p.id)).forEach((p) => {
              setDoc(doc(fdb, 'households', finalHid, 'plays', p.id), stripUndefined(p))
                .then(() => lsSet(LS_UNSYNCED, unsynced().filter((x) => x !== p.id))).catch(() => { /* toujours refusé */ });
            });
            if (playsRef.current.some((p) => !have.has(p.id) && !keep!.has(p.id))) snapshot('sync', current());
          }
          const arr = [...cloud, ...extra].sort((a, b) => b.date - a.date);
          playsRef.current = arr;
          setPlays(arr);
          lsSet(LS_P, arr);
        }, () => { /* journal optionnel : la copie locale reste */ });
      } catch (e: any) {
        setError(e?.message || String(e));
        setSyncing(false);
      }
    })();
    return () => { cancelled = true; unsubH(); unsubI(); unsubP(); };
  }, [mode, user]);

  // ---------- Profil actif ----------
  useEffect(() => {
    if (!household.profiles.length) return;
    if (!activeId || !household.profiles.find((p) => p.id === activeId)) {
      const first = household.profiles.find((p) => !p.guest) || household.profiles[0];
      setActiveId(first.id);
      lsSet(LS_ACTIVE, first.id);
    }
  }, [household.profiles, activeId]);

  const isCloud = () => modeRef.current === 'cloud' && !!db && hRef.current.id !== 'local';
  const hdoc = () => doc(db!, 'households', hRef.current.id);

  // ---------- Écritures ----------
  const writeHousehold = useCallback(async (patch: Partial<Household>) => {
    const next = { ...hRef.current, ...patch };
    hRef.current = next;
    setHousehold(next);
    lsSet(LS_H, next);
    if (isCloud()) {
      const { id, members, ...rest } = patch as any;
      await updateDoc(hdoc(), stripUndefined(rest));
    }
  }, []);

  const addItems = useCallback(async (newItems: Item[]) => {
    setItems((prev) => {
      const next = [...newItems, ...prev.filter((p) => !newItems.find((n) => n.id === p.id))];
      lsSet(LS_I, next);
      return next;
    });
    if (isCloud()) {
      // Tous les lots sont mis en file avant d'attendre : hors ligne, rien n'est oublié
      const hid = hRef.current.id;
      await Promise.all(chunks(newItems).map((part) => {
        const b = writeBatch(db!);
        part.forEach((it) => b.set(doc(db!, 'households', hid, 'items', it.id), stripUndefined(it)));
        return b.commit();
      }));
    }
  }, []);

  const updateItem = useCallback(async (id: string, patch: Partial<Item>) => {
    let merged: Item | undefined;
    setItems((prev) => {
      const next = prev.map((p) => (p.id === id ? (merged = { ...p, ...patch }) : p));
      lsSet(LS_I, next);
      return next;
    });
    if (isCloud()) {
      // updateDoc : ne recrée jamais une fiche retirée entre-temps
      await updateDoc(doc(db!, 'households', hRef.current.id, 'items', id), stripUndefined(patch) as any)
        .catch((e) => { if (e?.code !== 'not-found') throw e; });
    }
  }, []);

  const addPlay = useCallback(async (p: Play) => {
    playsRef.current = [p, ...playsRef.current.filter((x) => x.id !== p.id)];
    setPlays((prev) => { const next = [p, ...prev.filter((x) => x.id !== p.id)].sort((a, b) => b.date - a.date); lsSet(LS_P, next); return next; });
    // Sans attendre : le journal peut être refusé par les règles Firestore, ou l'appareil hors ligne
    if (isCloud()) {
      setDoc(doc(db!, 'households', hRef.current.id, 'plays', p.id), stripUndefined(p))
        .catch(() => lsSet(LS_UNSYNCED, [...new Set([...unsynced(), p.id])]));
    }
  }, []);

  const deletePlay = useCallback(async (id: string) => {
    playsRef.current = playsRef.current.filter((x) => x.id !== id);
    setPlays((prev) => { const next = prev.filter((x) => x.id !== id); lsSet(LS_P, next); return next; });
    lsSet(LS_UNSYNCED, unsynced().filter((x) => x !== id));
    if (isCloud()) deleteDoc(doc(db!, 'households', hRef.current.id, 'plays', id)).catch(() => { /* refusé : déjà retirée ici */ });
  }, []);

  const deleteItem = useCallback(async (id: string) => {
    setItems((prev) => { const next = prev.filter((p) => p.id !== id); lsSet(LS_I, next); return next; });
    if (isCloud()) await deleteDoc(doc(db!, 'households', hRef.current.id, 'items', id));
  }, []);

  /** Modifie les profils à partir de la version du serveur : deux téléphones ne s'écrasent pas. Hors ligne : écriture simple. */
  const mutateProfiles = useCallback(async (fn: (l: Profile[]) => Profile[]) => {
    const next = { ...hRef.current, profiles: fn(hRef.current.profiles) };
    if (isCloud() && navigator.onLine) {
      const ref = hdoc();
      hRef.current = next; setHousehold(next); lsSet(LS_H, next);
      try {
        await runTransaction(db!, async (tr) => {
          const s = await tr.get(ref);
          tr.update(ref, { profiles: stripUndefined(fn(s.data()?.profiles || [])) });
        });
        return;
      } catch { /* réseau : écriture en file ci-dessous */ }
    }
    await writeHousehold({ profiles: next.profiles });
  }, [writeHousehold]);

  const saveProfile = useCallback((p: Profile) => mutateProfiles((list) => (list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p])), [mutateProfiles]);

  const deleteProfile = useCallback(async (id: string) => {
    await mutateProfiles((list) => list.filter((x) => x.id !== id));
  }, [mutateProfiles]);

  const rate = useCallback(async (profileId: string, itemId: string, n: number) => {
    await mutateProfiles((list) => list.map((p) => {
      if (p.id !== profileId) return p;
      const ratings = { ...p.ratings };
      if (n <= 0) delete ratings[itemId]; else ratings[itemId] = n;
      return { ...p, ratings };
    }));
  }, [mutateProfiles]);

  const updateSettings = useCallback(async (s: Partial<Settings>) => {
    await writeHousehold({ settings: { ...hRef.current.settings, ...s } });
  }, [writeHousehold]);

  const renameHousehold = useCallback(async (name: string) => { await writeHousehold({ name }); }, [writeHousehold]);

  const joinHousehold = useCallback(async (code: string) => {
    if (!db || !user) throw new Error(t('Connecte-toi pour rejoindre un foyer.'));
    const c = code.trim();
    await snapshot('join', current());
    await updateDoc(doc(db, 'households', c), { members: arrayUnion(user.uid) });
    await setDoc(doc(db, 'users', user.uid), { householdId: c }, { merge: true });
    loaded.current = { h: '', i: '' };
    setMerged(c); // le journal de l'ancien foyer ne va pas dans le nouveau (il reste dans la sauvegarde)
    // relance l'abonnement
    setMode('loading');
    setTimeout(() => setMode('cloud'), 50);
  }, [user]);

  const importData = useCallback(async (data: { profiles?: Profile[]; items?: Item[]; settings?: Settings; plays?: Play[] }, replace = false) => {
    if (data.profiles) {
      const base = replace ? [] : hRef.current.profiles.filter((p) => !data.profiles!.find((q) => q.id === p.id));
      await writeHousehold({ profiles: [...base, ...data.profiles] });
    }
    if (data.settings) await writeHousehold({ settings: { ...hRef.current.settings, ...data.settings } });
    if (data.items?.length) await addItems(data.items);
    for (const p of data.plays || []) await addPlay(p);
  }, [writeHousehold, addItems, addPlay]);

  const restoreData = useCallback(async (data: { profiles?: Profile[]; items?: Item[]; plays?: Play[] }) => {
    const ids = (l: { id: string }[]) => new Set(l.map((x) => x.id));
    const items = ids(itemsRef.current), profiles = ids(hRef.current.profiles), plays = ids(playsRef.current);
    if (isCloud()) {
      // On compare avec le serveur : une liste locale en retard ferait écraser des fiches
      const hid = hRef.current.id;
      try {
        const [h, i] = await Promise.all([getDocFromServer(hdoc()), getDocsFromServer(collection(db!, 'households', hid, 'items'))]);
        i.docs.forEach((d) => items.add(d.id));
        const list: Profile[] = h.data()?.profiles || [];
        list.forEach((p) => profiles.add(p.id));
        if (h.exists()) hRef.current = { ...hRef.current, profiles: list };
      } catch { throw new Error(t('Connexion requise pour restaurer.')); }
      try { (await getDocsFromServer(collection(db!, 'households', hid, 'plays'))).docs.forEach((d) => plays.add(d.id)); } catch { /* journal refusé */ }
    }
    const missing = <T extends { id: string }>(l: T[] | undefined, have: Set<string>) => (l || []).filter((x) => x.id && !have.has(x.id));
    const add = { items: missing(data.items, items), profiles: missing(data.profiles, profiles), plays: missing(data.plays, plays) };
    if (add.profiles.length) await writeHousehold({ profiles: [...hRef.current.profiles, ...add.profiles] });
    if (add.items.length) await addItems(add.items);
    for (const p of add.plays) await addPlay(p);
    return { items: add.items.length, profiles: add.profiles.length, plays: add.plays.length };
  }, [writeHousehold, addItems, addPlay]);

  const useLocal = useCallback(() => {
    lsSet(LS_MODE, 'local');
    if (!hRef.current.profiles.length) {
      const h = { ...hRef.current, profiles: [newProfile(t('Moi'), 0)] };
      setHousehold(h); lsSet(LS_H, h);
    }
    setMode('local');
  }, []);

  const signOut = useCallback(async () => {
    // La copie de secours est écrite AVANT d'effacer quoi que ce soit
    const saved = await snapshot('signout', current());
    lsSet(LS_MODE, '');
    if (modeRef.current === 'cloud') {
      await fbSignOut();
      // on garde une copie locale hors-ligne mais on repart d'un foyer local vide
      localStorage.removeItem(LS_H); localStorage.removeItem(LS_I); setPlays([]);
      // Sans sauvegarde, le journal (parfois absent du nuage) reste sur l'appareil
      if (saved) { localStorage.removeItem(LS_P); localStorage.removeItem(LS_UNSYNCED); }
      setHousehold(emptyHousehold()); setItems([]);
    }
    setMode('signedOut');
  }, []);

  const setActive = useCallback((id: string) => { setActiveId(id); lsSet(LS_ACTIVE, id); }, []);

  const value = useMemo<Ctx>(() => ({
    mode, user, household, items, profiles: household.profiles, settings: household.settings,
    activeId, active: household.profiles.find((p) => p.id === activeId) || null, syncing, error,
    plays, addPlay, deletePlay,
    setActive, useLocal, signOut, addItems, updateItem, deleteItem, saveProfile, deleteProfile, rate,
    updateSettings, renameHousehold, joinHousehold, importData, restoreData,
  }), [mode, user, household, items, activeId, syncing, error, setActive, useLocal, signOut, addItems, updateItem,
    deleteItem, saveProfile, deleteProfile, rate, updateSettings, renameHousehold, joinHousehold, importData, restoreData, plays, addPlay, deletePlay]);

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}
