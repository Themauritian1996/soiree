# Soirée v2 — spécification

Objectif : plus belle, mieux classée, IA à jour, **sans perdre une seule donnée**.

## Règles non négociables
1. DONNÉES. Mêmes clés localStorage (`soiree.*`), mêmes chemins Firestore, même `appId`, même signature. On n'ajoute que des champs optionnels (`Item.facets`, `Settings.aiMode`). Aucun champ existant n'est renommé, vidé ou écrasé sans geste de l'utilisateur. Toute fiche v1 (sans `facets`, parfois sans `categories`, `minPlayers`, etc.) doit s'afficher. Aucun nettoyage de vieilles données. L'autre membre du foyer peut encore rouler la v1.
2. BILINGUE. Tout texte visible passe par `t('texte français')`. Vocabulaire (types, genres, thèmes, occasions) par `tv(clé)`. Ne modifie PAS `i18n-en.ts` : liste tes nouvelles chaînes dans `docs/i18n/<tâche>.txt`, une par ligne, texte français exact tel qu'écrit dans `t()` (accolades comprises). Réutilise les chaînes existantes quand c'est possible.
3. CLAVIER / BARRES. Aucun champ caché par le clavier, aucun bouton sous une barre fixe. Utiliser `Sheet`. `.float-pill`, `.fab`, `.nav` se masquent déjà avec `body.kb-open`.
4. `npm run build` passe. Pas de nouvelle dépendance.

## Direction visuelle — « une table de jeu, le soir »
- Prune profond, lumière ambrée (`--c-lamp`), UNE couleur par type : jeux `--c-game`, films `--c-movie`, séries `--c-series`. Utiliser les variables de `src/styles.css`, jamais de hex en dur. Texte sur une couleur pleine : `var(--on-accent)`.
- Titres `--display` (Bricolage Grotesque), texte `--font` (Figtree). Casse de phrase, jamais de MAJUSCULES espacées. Pas de petit surtitre au-dessus des titres.
- Pas de dégradés décoratifs, pas de gros emoji décoratif derrière du texte. Icônes `lucide-react`. Les emojis restent pour les étiquettes de vocabulaire et les avatars.
- La vedette, ce sont les pochettes et boîtes de l'utilisateur. Le reste est calme.
- Éviter les séparateurs « · » en chaîne quand des colonnes ou des étiquettes suffisent. Pas de « → » dans les boutons.
- Pas d'animation d'entrée. Le mouvement répond à un geste. Cibles tactiles ≥ 40 px. Contraste AA en clair ET en sombre.
- Classe commune `.action` (+ `.ico`, `.stacked`) pour les tuiles d'action.
- Doit marcher à 360 px, 390 px et ≥ 1000 px (barre de navigation à gauche).

## Tâche A — Collection et classement
Fichiers : `src/screens/Library.tsx`, `src/screens/ItemDetail.tsx`, `src/components/PhotoPeek.tsx`, `src/lib/shelves.ts` (nouveau, logique pure), `src/components/Filters.tsx` et `src/components/Classify.tsx` (nouveaux), `src/styles/library.css`, `docs/i18n/A.txt`. Garder l'export `InventoryRow` (utilisé ailleurs).
- `shelves.ts` : filtrage et regroupement, purs.
  - Filtres combinables : ET entre critères, OU à l'intérieur d'un critère. Jeux : nombre de joueurs exact (1 à 8+, inclut le jeu si min ≤ n ≤ max), durée max, complexité (4 paliers existants), types, style de jeu, thèmes, occasions, jamais joué. Films/séries : genres, ambiances, thèmes, occasions, durée max (films), décennie, format, jamais vu, anime. Une valeur inconnue ne passe pas un filtre actif sur ce critère.
  - Le statut (Tout, À la maison, Souhaits/À voir, Suggestions, Prêtés, Anime) reste, avec le même comportement qu'aujourd'hui.
  - Rangements (étagère/mur) : garder tous les actuels et ajouter Occasion, Thème, Franchise, Style de jeu (jeux), et « Jamais joués / vus ». Pour Occasion et Thème, un titre peut apparaître dans plusieurs rayons. Groupes inconnus (❔) toujours à la fin. Durée, joueurs, complexité : ordre logique et non par taille.
- UI : en-tête compact ; une ligne « Rangé par : X » (ouvre une feuille de choix) et un bouton « Filtres » avec le nombre de filtres actifs ; feuille de filtres avec compteur en direct (« Voir 12 jeux ») et « Tout effacer » ; filtres actifs en chips retirables. État vide utile si les filtres ne donnent rien (bouton pour effacer). Persister le rangement comme aujourd'hui (`soiree.libview`, `soiree.libgroup` : une ancienne valeur inconnue retombe sur le défaut). Ne pas persister les filtres.
- Mur : les pochettes en vedette. Étagère : garder l'idée du casier, plus fin et élégant. Liste : lisible, colonnes alignées.
- `Classify.tsx` : bandeau discret quand des fiches `needsClassify` existent et qu'une clé Gemini existe : « 14 titres à mieux classer » + bouton « Classer ». Traite par lots de 15 par type avec `classifyBatch`, applique `fillMissing(item, résultat)` puis `updateItem(id, patch)`. RELIRE l'item courant depuis le store au moment d'écrire (ref), jamais une copie du début. Progression, bouton Arrêter, message final. Une erreur arrête proprement et garde ce qui est fait. Masquable pour la session. Si un titre reste non classé après passage, ne pas le retraiter en boucle.
- Fiche (`ItemDetail`) : afficher thèmes, occasions, style, franchise (touche = rien de plus). `EditItem` : pouvoir éditer types/genres, ambiances, thèmes, occasions, style, franchise ; garder tous les champs actuels. ATTENTION : l'édition doit n'écrire que les champs que l'utilisateur a changés, pas tout l'item, et vider un champ doit réellement le vider aussi dans Firestore (`stripUndefined` supprime `undefined`, donc écrire `null` ou `[]`, et l'affichage doit tolérer `null`).

- IMAGE (demande de l'utilisateur) : l'image d'un jeu ajouté par l'IA manque parfois. Le composant `src/components/ImagePicker.tsx` existe déjà (ne pas le réécrire) : `<ImagePicker item onClose />`. L'ouvrir : dans la fiche, sur la pochette vide et par le bouton photo de l'en-tête (il remplace l'actuel sélecteur de fichier direct, le sélecteur offre déjà photo et galerie) ; dans `PhotoPeek`, bouton « Trouver une image » toujours présent (avec ou sans image). Une pochette sans image dans la fiche affiche clairement « Trouver une image ».

## Tâche B — Accueil, Suggestions, Outils, Profils, Connexion
Fichiers : `src/screens/{Home,Suggest,Blend,Party,Tools,Profiles,Login,Deals}.tsx`, `src/styles/home.css`, `docs/i18n/B.txt`.
- Accueil, dans l'ordre : en-tête (profil actif, langue, réglages) ; **« Ce soir »**, la seule pièce spectaculaire : un vrai titre tiré de la collection (meilleur score de `blend` pour le profil actif, titres à la maison), grande pochette éclairée par une lueur ambrée, 2-3 faits utiles, contrôles compacts type / nombre de joueurs / temps, boutons « Voir la fiche » et « Autre idée » (parcourt le classement) ; actions (Entre amis, Mélange, Scanner, Au hasard, Aubaines avec compteur) en `.action`, sans tuile orpheline ; compteurs par type cliquables vers la collection ; « Pour {name} » et « Ajoutés récemment ». Collection vide : invitation à scanner ou voir la démo (existante).
- Suggestions, Outils, Profils, Connexion, Mélange, Soirée entre amis, Aubaines : même fonctions, nouveau style. Aucun `hero-card` restant. Outils : grille de `.action.stacked` avec icônes lucide, texte jamais chevauché.
- Ne change aucune logique (scores, quiz, dés, minuterie…).

## Tâche C — Réglages IA et sauvegarde
Fichiers : `src/screens/Settings.tsx`, `src/lib/backup.ts` (nouveau), `src/lib/store.tsx`, `src/screens/{Scan,AddManual}.tsx`, `src/components/{LogPlay,Stats}.tsx`, `vite.config.ts`, `src/styles/settings.css`, `docs/i18n/C.txt`.
- Section IA (voir `src/lib/models.ts`) : 3 choix clairs, Automatique (recommandé) / Rapide / Précis, puis « Choisir un modèle moi-même » qui déplie la liste `modelOptions()` : nom, note traduite, étiquette Gratuit / Payant / Nouveau. Choisir un modèle payant demande une confirmation. Écrire `aiMode` et, pour un modèle imposé, `geminiModel`. Bouton « Actualiser la liste » (`refreshModels(key, true)`) et date de vérification. Afficher le dernier modèle utilisé (`lastModelUsed`, `modelLabel`). « Tester et enregistrer » garde son comportement.
- `backup.ts` (IndexedDB, base `soiree-backup`, ne lève jamais) : `snapshot(reason, {household, items, plays})` sans les clés API ; garder la toute première (« avant la v2 ») pour toujours + les 4 plus récentes ; `listBackups()`, `readBackup(id)`.
- Dans le store : une sauvegarde au premier lancement de la v2, dès que les données sont chargées et non vides ; ensuite une par semaine ; et une AVANT `signOut` et avant `joinHousehold`, attendue avant d'effacer. Ne jamais sauvegarder un état vide par-dessus. Pas de changement aux chemins Firestore ni aux clés.
- Réglages > Données : liste des sauvegardes avec date et nombre de titres, « Restaurer » = AJOUTE seulement ce qui manque (id absent) ; ne supprime ni n'écrase rien ; confirmation avant. Export JSON : ajouter `plays` et le nom du foyer (`version: 2`), toujours sans clés API. Import : accepte v1 et v2, y compris les parties.
- Numéro de version : `define __APP_VERSION__` dans vite (`process.env.GITHUB_RUN_NUMBER` → `1.N`, sinon `dev`), affiché en bas des réglages à la place de « v1.8 ».
- Restyle léger de Scan, AddManual, LogPlay, Stats selon la direction visuelle.
