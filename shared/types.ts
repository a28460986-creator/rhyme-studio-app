export const APP_VERSION = '1.0.9';
export const API_VERSION = 'v1';
export const LEXICON_SOURCE = 'CMU Pronouncing Dictionary';

export type DeliveryStyle =
  | 'Natural'
  | 'Direct'
  | 'Smooth'
  | 'Poetic'
  | 'Sharp'
  | 'Vulnerable';

export type Tonality =
  | 'Conversational'
  | 'Poetic'
  | 'Street'
  | 'Romantic'
  | 'Reflective'
  | 'Energetic';

export type RhymeKind =
  | 'Exact'
  | 'Multisyllabic exact'
  | 'Near / slant'
  | 'Multisyllabic near'
  | 'Partial'
  | 'Assonance'
  | 'Unconfirmed'
  | 'No match';

export type SuggestionRole = 'story' | 'hook' | 'repeat' | 'callback' | 'bridge';
export type RhymeMode = 'end' | 'internal' | 'assonance';
export type CandidateSource = 'seed' | 'custom' | 'lexicon' | 'gemini';
export type SourceFilter = 'all' | 'phrases' | 'words';

export interface SectionDefinition {
  name: string;
  targetBars: number;
}

export type PronunciationOverrides = Record<string, string[]>;

export interface PhoneticVariant {
  phones: string[];
  tail: string[];
  syllables: number;
  stress: string;
}

export interface PhraseAnalysis {
  phrase: string;
  words: string[];
  missingWords: string[];
  variants: PhoneticVariant[];
  wordBreakdown: Array<{
    word: string;
    found: boolean;
    source: 'override' | 'lexicon' | 'missing';
    pronunciations: string[][];
  }>;
}

export interface RhymeMatch {
  phrase: string;
  kind: Exclude<RhymeKind, 'No match'>;
  score: number;
  shared: number;
  ratio: number;
  sharedStress: number;
  stressAligned: boolean;
  syllableDelta: number;
  syllables: number;
  stress: string;
  phonemes: string;
  targetPhones: string;
  tail: string;
  targetTail: string;
  toneBonus: number;
  source: CandidateSource;
  verified: boolean;
  wordCount: number;
  matchedWindow?: string;
  role?: SuggestionRole;
  why?: string;
  painted?: PaintedSyllable[];
  echoOverlap?: string[];
  echoCount?: number;
}

export interface PaintedSyllable {
  text: string;
  word: string;
  vowel: string;
  vowelBase: string;
  stress: 0 | 1 | 2;
  wordEnd: boolean;
  index: number;
  found: boolean;
}

export interface PaintResponse {
  version: string;
  text: string;
  syllables: number;
  painted: PaintedSyllable[];
  soundMap: string;
  vowelFamilies: string[];
  missingWords: string[];
  items?: Array<{ text: string; painted: PaintedSyllable[]; syllables: number }>;
}

export interface RandomSparkResponse {
  version: string;
  phrase: string;
  syllables: number;
  painted: PaintedSyllable[];
}

export interface ArcMeta {
  barCount: number;
  phase: string;
  phaseLabel: string;
  rhymeScheme: string;
  nextRhymeLetter: string;
  avgSyllables: number;
  repeatedMotifs: string[];
  pinnedHooks: string[];
  hookCandidate: string | null;
  rhymePalette: {
    exact: string[];
    slant: string[];
    assonance: string[];
  };
}

export interface SuggestResponse {
  version: string;
  model: string | null;
  source: 'gemini+cmudict' | 'cmudict';
  line: string;
  endingPhrase: string;
  syllables: number | null;
  stress: string;
  phonemes: string;
  tail: string;
  missingWords: string[];
  painted?: PaintedSyllable[];
  soundMap?: string;
  arc?: ArcMeta;
  bars: RhymeMatch[];
  note?: string;
}

export interface RephrasedBar {
  text: string;
  syllables: number | null;
  stress: string;
  tail: string;
  note: string;
  verified: boolean;
  painted?: PaintedSyllable[];
  echoCount?: number;
}

export interface RephraseResponse {
  version: string;
  model: string;
  original: string;
  originalSyllables: number | null;
  delivery: DeliveryStyle;
  painted?: PaintedSyllable[];
  options: RephrasedBar[];
}

export interface AnalyzeResponse {
  version: string;
  bar: string;
  barWordCount: number;
  window: number;
  phrase: string;
  words: string[];
  missingWords: string[];
  syllables: number | null;
  stress: string;
  phonemes: string;
  tail: string;
  variantCount: number;
  variants: PhoneticVariant[];
  wordBreakdown: PhraseAnalysis['wordBreakdown'];
  warning?: string;
}

export interface RhymesResponse {
  version: string;
  query: {
    phrase: string;
    window: number;
    tone: Tonality;
    mode: RhymeMode;
    source: SourceFilter;
    maxResults: number;
  };
  target: {
    syllables: number;
    stress: string;
    phonemes: string;
    tail: string;
    variantCount: number;
  } | null;
  missingWords: string[];
  scannedCandidates: number;
  totalMatches: number;
  matches: RhymeMatch[];
  countsByKind: Record<string, number>;
  palette?: {
    exact: string[];
    slant: string[];
    assonance: string[];
    phrases: string[];
  };
}

export interface PronounceResponse {
  version: string;
  input: string;
  words: PhraseAnalysis['wordBreakdown'];
  missingWords: string[];
  combined: {
    syllables: number;
    stress: string;
    phonemes: string;
    tail: string;
    variantCount: number;
  } | null;
}

export interface HealthResponse {
  status: 'ok';
  product: string;
  version: string;
  apiVersion: string;
  lexicon: {
    source: string;
    entries: number;
    exactTailBuckets: number;
    slantTailBuckets: number;
    vowelTailBuckets: number;
    seedPhrases: number;
  };
  discovery: {
    provider: string;
    model: string;
    configured: boolean;
  };
  uptimeSeconds: number;
}

export interface SeedResponse {
  version: string;
  tonalities: Tonality[];
  deliveries: DeliveryStyle[];
  sections: SectionDefinition[];
  seedPhrases: string[];
}

export const DELIVERY_STYLES: DeliveryStyle[] = [
  'Natural',
  'Direct',
  'Smooth',
  'Poetic',
  'Sharp',
  'Vulnerable',
];

export const TONALITIES: Tonality[] = [
  'Conversational',
  'Poetic',
  'Street',
  'Romantic',
  'Reflective',
  'Energetic',
];

export const SONG_SECTIONS: SectionDefinition[] = [
  { name: 'Verse 1', targetBars: 4 },
  { name: 'Chorus', targetBars: 4 },
  { name: 'Verse 2', targetBars: 4 },
  { name: 'Bridge', targetBars: 4 },
];

export const TONE_KEYWORDS: Record<Tonality, string[]> = {
  Conversational: ['know', 'home', 'real', 'feel', 'life', 'time', 'say', 'same', 'way', 'back'],
  Poetic: ['velvet', 'silver', 'shadows', 'sacred', 'ocean', 'stars', 'silent', 'dawn', 'echo', 'breeze'],
  Street: ['block', 'grind', 'pressure', 'streets', 'hustle', 'crew', 'cage', 'smoke', 'odds', 'code'],
  Romantic: ['heart', 'love', 'close', 'touch', 'you', 'kiss', 'smile', 'hold', 'tender', 'sweet'],
  Reflective: ['memory', 'yesterday', 'alone', 'change', 'past', 'distance', 'mirror', 'scar', 'window', 'fade'],
  Energetic: ['wild', 'fire', 'rising', 'run', 'break', 'alive', 'shine', 'awake', 'beat', 'rush'],
};

export const SEED_PHRASES: string[] = [
  'pretty nights', 'neon lights', 'city lights', 'midnight drives', 'endless skies',
  'empty eyes', 'open roads', 'broken homes', 'golden days', 'frozen rain',
  'ocean waves', 'slowly fades', 'hold me close', 'let it go', 'never know',
  'heavy soul', 'paper planes', 'summer rain', 'silent prayers', 'distant stars',
  'rising tides', 'velvet skies', 'restless minds', 'reckless hearts', 'sacred ground',
  'second chances', 'hidden scars', 'silver lining', 'wildest dreams', 'fading memories',
  'higher ground', 'fire inside', 'desert rose', 'better days', 'lonely road',
  'only you', 'overdue', 'brand new', 'back to life', 'out of time',
  'under pressure', 'another night', 'beautiful lies', 'through the smoke', 'against the odds',
  'voices calling', 'shadows dancing', 'the world turns', 'all alone', 'coming home',
  'falling slowly', 'running wild', 'breaking through', 'stay awake', 'wide awake',
  'take the blame', 'make it right', 'never again', 'heaven knows', 'let me breathe',
  'tender touch', 'summer nights', 'crystal clear', 'dancing shoes', 'familiar face',
  'change the view', 'one more time', 'turn the page', 'find a way', 'far away',
  'yesterday', 'better place', 'the same thing', 'nothing left', 'something real',
  'out of reach', 'counting stars', 'city streets', 'different beat', 'heart of gold',
  'lost control', 'beautiful soul', 'radio silence', 'slow motion', 'open season',
  'underneath', 'all i need', 'set me free', 'back again', 'feel the rain',
  'chasing time', 'stay with me', 'walk away', 'fade away', 'light the way',
  'say my name', 'make believe', 'never sleep', 'deep within', 'sweet release',
  'midnight train', 'summer breeze', 'broken dreams', 'new beginnings', 'running through the night',
  'under city lights', 'walking in the rain', 'another chance to shine', 'looking for a sign', 'never leave me behind',
  'echoes in the hallway', 'memories of yesterday', 'diamonds in the sky', 'voices in my head', 'dancing with the shadows',
  'waiting for the sunrise', 'falling into place', 'trying to make it right', 'living on borrowed time', 'silence after midnight',
  'somewhere in the distance', 'fire beneath the surface', 'heavy on my mind', 'beautiful when you smile', 'the world is spinning',
  'nothing feels the same', 'chasing after daylight', 'standing in the doorway', 'breaking out of the cage',
];

export const VALID_ARPABET_BASE = new Set([
  'AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH',
  'EH', 'ER', 'EY', 'F', 'G', 'HH', 'IH', 'IY', 'JH', 'K',
  'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH',
  'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z', 'ZH',
]);

export const VOWEL_BASES = new Set([
  'AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY',
  'IH', 'IY', 'OW', 'OY', 'UH', 'UW',
]);
