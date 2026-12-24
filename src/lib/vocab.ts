import { t } from './i18n';

// Vocabulaire commun : l'IA, les quiz et le calcul de compatibilité utilisent ces étiquettes.

export const GAME_CATEGORIES: { key: string; emoji: string; hint: string }[] = [
  { key: 'Stratégie', emoji: '♟️', hint: 'Planifier, optimiser' },
  { key: 'Party', emoji: '🎉', hint: 'Rires, grand groupe' },
  { key: 'Coopératif', emoji: '🤝', hint: 'Tous contre le jeu' },
  { key: 'Famille', emoji: '🏡', hint: 'Simple, tous âges' },
  { key: 'Ambiance', emoji: '🎭', hint: 'Bluff, social' },
  { key: 'Déduction', emoji: '🔎', hint: 'Indices, enquête' },
  { key: 'Mots', emoji: '🔤', hint: 'Vocabulaire, devinettes' },
  { key: 'Cartes', emoji: '🃏', hint: 'Jeux de cartes' },
  { key: 'Deck-building', emoji: '📚', hint: 'Construire son paquet' },
  { key: 'Placement', emoji: '👷', hint: "Placement d'ouvriers" },
  { key: 'Abstrait', emoji: '🔷', hint: 'Pur, sans thème' },
  { key: 'Dés', emoji: '🎲', hint: 'Hasard, lancers' },
  { key: 'Rapidité', emoji: '⚡', hint: 'Réflexes' },
  { key: 'Aventure', emoji: '🗺️', hint: 'Exploration, campagne' },
  { key: 'Enchères', emoji: '💰', hint: 'Négociation, économie' },
  { key: 'Duel', emoji: '⚔️', hint: 'Idéal à deux' },
  { key: 'Puzzle', emoji: '🧩', hint: 'Tuiles, combinaisons' },
  { key: 'Connaissances', emoji: '🧠', hint: 'Quiz, culture' },
];

export const MEDIA_GENRES: { key: string; emoji: string }[] = [
  { key: 'Action', emoji: '💥' },
  { key: 'Aventure', emoji: '🧭' },
  { key: 'Comédie', emoji: '😂' },
  { key: 'Drame', emoji: '🎭' },
  { key: 'Romance', emoji: '💕' },
  { key: 'Science-fiction', emoji: '🚀' },
  { key: 'Fantastique', emoji: '🐉' },
  { key: 'Thriller', emoji: '🔪' },
  { key: 'Horreur', emoji: '👻' },
  { key: 'Policier', emoji: '🕵️' },
  { key: 'Animation', emoji: '🎨' },
  { key: 'Documentaire', emoji: '🎥' },
  { key: 'Historique', emoji: '🏛️' },
  { key: 'Familial', emoji: '👨‍👩‍👧' },
  { key: 'Musical', emoji: '🎵' },
  { key: 'Guerre', emoji: '🎖️' },
  { key: 'Western', emoji: '🤠' },
  { key: 'Téléréalité', emoji: '📺' },
];

export const MOODS: { key: string; emoji: string }[] = [
  { key: 'Léger', emoji: '☀️' },
  { key: 'Intense', emoji: '🔥' },
  { key: 'Réflexion', emoji: '💭' },
  { key: 'Émouvant', emoji: '🥹' },
  { key: 'Feel-good', emoji: '🌈' },
  { key: 'Frissons', emoji: '😱' },
  { key: 'Épique', emoji: '🏔️' },
  { key: 'Cocooning', emoji: '🛋️' },
];

// ---------- Classement enrichi (v2) ----------
export const GAME_THEMES: { key: string; emoji: string }[] = [
  { key: 'Médiéval', emoji: '🏰' }, { key: 'Magie', emoji: '🪄' }, { key: 'Espace', emoji: '🪐' }, { key: 'Nature', emoji: '🌿' },
  { key: 'Animaux', emoji: '🦜' }, { key: 'Ville', emoji: '🏙️' }, { key: 'Voyage', emoji: '🚂' }, { key: 'Mythologie', emoji: '🏺' },
  { key: 'Enquête', emoji: '🔎' }, { key: 'Horreur', emoji: '👻' }, { key: 'Guerre', emoji: '🛡️' }, { key: 'Pirates', emoji: '🏴‍☠️' },
  { key: 'Cuisine', emoji: '🍳' }, { key: 'Art', emoji: '🎨' }, { key: 'Pop culture', emoji: '🍿' }, { key: 'Sans thème', emoji: '◽' },
];
export const MEDIA_THEMES: { key: string; emoji: string }[] = [
  { key: 'Super-héros', emoji: '🦸' }, { key: 'Espace', emoji: '🪐' }, { key: 'Magie', emoji: '🪄' }, { key: 'Voyage dans le temps', emoji: '⏳' },
  { key: 'Enquête', emoji: '🔎' }, { key: 'Braquage', emoji: '💼' }, { key: 'Survie', emoji: '🏕️' }, { key: 'Fin du monde', emoji: '🌋' },
  { key: 'Amitié', emoji: '🤝' }, { key: 'Famille', emoji: '🏡' }, { key: 'Passage à l’âge adulte', emoji: '🎒' }, { key: 'Histoire vraie', emoji: '📰' },
  { key: 'Médecine', emoji: '🩺' }, { key: 'Politique', emoji: '🏛️' }, { key: 'Sport', emoji: '🏅' }, { key: 'Musique', emoji: '🎵' },
  { key: 'Cuisine', emoji: '🍳' }, { key: 'Robots et IA', emoji: '🤖' }, { key: 'Monstres', emoji: '🧟' }, { key: 'Animaux', emoji: '🦜' },
];
export const OCCASIONS: { key: string; emoji: string; for: 'game' | 'media' | 'both' }[] = [
  { key: 'À deux', emoji: '🥂', for: 'both' }, { key: 'Entre amis', emoji: '🎉', for: 'both' }, { key: 'En famille', emoji: '🧸', for: 'both' },
  { key: 'Soir de semaine', emoji: '🌙', for: 'both' }, { key: 'Dimanche pluvieux', emoji: '🌧️', for: 'both' }, { key: 'Temps des fêtes', emoji: '🎄', for: 'both' },
  { key: 'Avec des débutants', emoji: '👋', for: 'game' }, { key: 'Pour briser la glace', emoji: '🧊', for: 'game' }, { key: 'En voyage', emoji: '🧳', for: 'game' },
  { key: 'En fond', emoji: '🛋️', for: 'media' }, { key: 'Marathon', emoji: '🍿', for: 'media' }, { key: 'Grand écran', emoji: '📽️', for: 'media' },
];
export const occasionsFor = (kind: 'game' | 'movie' | 'series') => OCCASIONS.filter((o) => o.for === 'both' || o.for === (kind === 'game' ? 'game' : 'media'));
export const themesFor = (kind: 'game' | 'movie' | 'series') => (kind === 'game' ? GAME_THEMES : MEDIA_THEMES);
export const PLAY_STYLES: { key: string; emoji: string }[] = [
  { key: 'Compétitif', emoji: '⚔️' }, { key: 'Coopératif', emoji: '🤝' }, { key: 'Équipes', emoji: '👥' }, { key: 'Solo', emoji: '🧍' },
];

export const PROFILE_COLORS = ['#FF6B4A', '#8B5CF6', '#22D3EE', '#34D399', '#F59E0B', '#EC4899', '#3B82F6', '#A3E635'];
export const PROFILE_EMOJIS = ['🦊', '🐼', '🦉', '🐙', '🦄', '🐯', '🐸', '🐧', '🦁', '🐨', '🐳', '🌵', '🍕', '🎸', '🚀', '⭐'];

export const KIND_META = {
  game: { get label() { return t('Jeux'); }, get single() { return t('Jeu de société'); }, color: 'var(--c-game)', emoji: '🎲' },
  movie: { get label() { return t('Films'); }, get single() { return t('Film'); }, color: 'var(--c-movie)', emoji: '🎬' },
  series: { get label() { return t('Séries'); }, get single() { return t('Série télé'); }, color: 'var(--c-series)', emoji: '📺' },
};

export const FORMATS = ['DVD', 'Blu-ray', '4K', 'Numérique', 'Streaming'];
