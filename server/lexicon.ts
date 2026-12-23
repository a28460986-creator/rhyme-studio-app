import fs from 'node:fs';
import path from 'node:path';
import {
  analyzePhrase,
  bestVariantMatch,
  buildMatchRecord,
  extractTail,
  isVowelPhone,
  lastVowelBase,
  stripStress,
  strippedTailKey,
  tokenizePhrase,
  vowelSuffixKey,
} from '../shared/phonetics.ts';
import type { LexiconMap } from '../shared/phonetics.ts';
import { SEED_PHRASES } from '../shared/types.ts';
import type {
  PhraseAnalysis,
  PronunciationOverrides,
  RhymeMatch,
  RhymeMode,
  SourceFilter,
  Tonality,
} from '../shared/types.ts';
import { commonWordRank, isCommonWord } from './commonWords.ts';

export interface IndexedLexicon {
  raw: LexiconMap;
  entryCount: number;
  exactTailBuckets: number;
  slantTailBuckets: number;
  vowelTailBuckets: number;
  seedCount: number;
  exactTailIndex: Map<string, string[]>;
  slantTailIndex: Map<string, string[]>;
  vowelSuffixIndex: Map<string, string[]>;
  lastVowelIndex: Map<string, string[]>;
  seedAnalyses: Map<string, PhraseAnalysis>;
}

const CLEAN_WORD_RE = /^[a-z]+(?:'[a-z]+)?$/;
const COMMON_3_ONSET = /^(str|scr|spr|spl|thr|shr|sch|chr|phr|squ)/;

/**
 * Consonant manner classes used in songwriting slant-rhyme architecture:
 * nasals (m/n/ng), plosives (p/t/k/b/d/g), fricatives (s/z/f/v/sh/th),
 * affricates (ch/jh), liquids/glides (l/r/w/y).
 */
const CONSONANT_CLASS: Record<string, string> = {
  M: 'N', N: 'N', NG: 'N',
  P: 'P', T: 'P', K: 'P', B: 'P', D: 'P', G: 'P',
  F: 'F', V: 'F', S: 'F', Z: 'F', SH: 'F', ZH: 'F', TH: 'F', DH: 'F', HH: 'F',
  CH: 'A', JH: 'A',
  L: 'L', R: 'L', W: 'L', Y: 'L',
};

export function slantClassKey(tail: string[]): string {
  if (!tail.length) return '';
  return tail
    .map((p) => {
      if (isVowelPhone(p)) return stripStress(p);
      return CONSONANT_CLASS[p] ?? p;
    })
    .join(' ');
}

function isNaturalLexiconWord(word: string): boolean {
  if (!CLEAN_WORD_RE.test(word) || word.length > 14 || word.length < 2) return false;
  // Exclude obvious acronym / non-English leading clusters
  if (/^[^aeiouy]{2,}/.test(word) && word.length >= 4) {
    if (/^[bcdfghjklmnpqrstvwxz]{3,}/.test(word) && !COMMON_3_ONSET.test(word)) {
      return false;
    }
    if (!/^(bl|br|ch|cl|cr|dr|dw|fl|fr|gh|gl|gn|gr|kn|ph|pl|pr|ps|qu|rh|sc|sh|sk|sl|sm|sn|sp|st|sw|th|tr|tw|wh|wr)/.test(word)) {
      return false;
    }
  }
  return true;
}

function isEverydayWordCandidate(word: string): boolean {
  // Light preference heuristic: shorter common words without apostrophes or odd suffixes
  return (
    word.length >= 3 &&
    word.length <= 9 &&
    !word.includes("'") &&
    !/(berg|stein|baum|holm|bloem|blohm|boehm|roehm|holtz|litz|witz|ovski|wicz|czyk)$/i.test(word)
  );
}

function resolveLexiconPath(): string {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'cmudict_16a0b177.json'),
    path.resolve(process.cwd(), 'dist', 'assets', 'aistudio', 'cmudict_16a0b177.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('CMUdict lexicon file could not be located in public/assets/aistudio.');
}

function pushToBucket(map: Map<string, string[]>, key: string, word: string, cap: number): void {
  if (!key) return;
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  if (list.length < cap && list[list.length - 1] !== word) {
    list.push(word);
  }
}

export function loadAndIndexLexicon(): IndexedLexicon {
  const filePath = resolveLexiconPath();
  const content = fs.readFileSync(filePath, 'utf8');
  const raw = JSON.parse(content) as LexiconMap;

  const exactTailIndex = new Map<string, string[]>();
  const slantTailIndex = new Map<string, string[]>();
  const vowelSuffixIndex = new Map<string, string[]>();
  const lastVowelIndex = new Map<string, string[]>();

  const entries = Object.keys(raw);
  // Pass 1: index high-frequency everyday words FIRST so caps never drop words like "night", "right", "show"
  const commonEntries: string[] = [];
  const otherEntries: string[] = [];
  for (const word of entries) {
    if (!isNaturalLexiconWord(word)) continue;
    if (isCommonWord(word)) {
      commonEntries.push(word);
    } else {
      otherEntries.push(word);
    }
  }
  commonEntries.sort((a, b) => commonWordRank(a) - commonWordRank(b));

  const orderedEntries = [...commonEntries, ...otherEntries];
  for (const word of orderedEntries) {
    const prons = raw[word];
    if (!Array.isArray(prons) || prons.length === 0) continue;

    for (const phones of prons.slice(0, 1)) {
      const tail = extractTail(phones);
      if (tail.length === 0) continue;
      pushToBucket(exactTailIndex, strippedTailKey(tail), word, 360);
      pushToBucket(slantTailIndex, slantClassKey(tail), word, 360);
      pushToBucket(vowelSuffixIndex, vowelSuffixKey(tail), word, 320);
      const lv = lastVowelBase(phones);
      if (lv) {
        pushToBucket(lastVowelIndex, lv, word, 450);
      }
    }
  }

  const seedAnalyses = new Map<string, PhraseAnalysis>();
  for (const phrase of SEED_PHRASES) {
    const analysis = analyzePhrase(phrase, raw);
    if (analysis && analysis.missingWords.length === 0) {
      seedAnalyses.set(phrase, analysis);
    }
  }

  return {
    raw,
    entryCount: entries.length,
    exactTailBuckets: exactTailIndex.size,
    slantTailBuckets: slantTailIndex.size,
    vowelTailBuckets: vowelSuffixIndex.size,
    seedCount: seedAnalyses.size,
    exactTailIndex,
    slantTailIndex,
    vowelSuffixIndex,
    lastVowelIndex,
    seedAnalyses,
  };
}

/**
 * Extracts a diverse, balanced palette of real CMUdict exact rhymes,
 * consonant-class slant rhymes, assonance words, and multiword phrases
 * to feed directly into the ghostwriter's creative context.
 */
export function buildRhymePalette(
  index: IndexedLexicon,
  target: PhraseAnalysis,
  overrides: PronunciationOverrides = {},
  customPhrases: string[] = [],
): {
  exact: string[];
  slant: string[];
  assonance: string[];
  phrases: string[];
} {
  const variant = target.variants[0];
  if (!variant || !variant.tail.length) {
    return { exact: [], slant: [], assonance: [], phrases: [] };
  }

  const exclude = new Set([
    target.phrase.toLowerCase(),
    ...(target.words.length ? [target.words[target.words.length - 1].toLowerCase()] : []),
  ]);

  const sampleClean = (bucket: string[] | undefined, limit: number): string[] => {
    if (!bucket) return [];
    const common = bucket.filter((w) => !exclude.has(w) && isCommonWord(w));
    if (common.length >= limit) return common.slice(0, limit);
    const picked = [...common];
    const pickedSet = new Set(picked);
    const rest = bucket.filter(
      (w) => !exclude.has(w) && !pickedSet.has(w) && isEverydayWordCandidate(w),
    );
    const need = limit - picked.length;
    if (rest.length <= need) return [...picked, ...rest];
    const step = rest.length / need;
    for (let i = 0; i < need; i++) {
      const item = rest[Math.floor(i * step)];
      if (item && !pickedSet.has(item)) {
        picked.push(item);
        pickedSet.add(item);
      }
    }
    return picked;
  };

  const exactKey = strippedTailKey(variant.tail);
  const slantKey = slantClassKey(variant.tail);
  const lv = lastVowelBase(variant.tail);

  const exact = sampleClean(index.exactTailIndex.get(exactKey), 14);
  const exactSet = new Set(exact);
  const slant = sampleClean(index.slantTailIndex.get(slantKey), 16)
    .filter((w) => !exactSet.has(w))
    .slice(0, 10);
  const slantSet = new Set(slant);
  const assonance = sampleClean(lv ? index.lastVowelIndex.get(lv) : undefined, 16)
    .filter((w) => !exactSet.has(w) && !slantSet.has(w))
    .slice(0, 8);

  // Pull matching multiword phrases from starter + user library
  const phrases: string[] = [];
  const candidates = [...customPhrases, ...SEED_PHRASES];
  for (const p of candidates) {
    const clean = p.trim();
    if (!clean || exclude.has(clean.toLowerCase())) continue;
    const analysis =
      index.seedAnalyses.get(clean) ?? analyzePhrase(clean, index.raw, overrides);
    if (!analysis || analysis.missingWords.length > 0) continue;
    const cmp = bestVariantMatch(target, analysis, 'end');
    if (cmp && (cmp.kind === 'Exact' || cmp.kind.startsWith('Multisyllabic') || cmp.kind === 'Near / slant')) {
      phrases.push(clean);
      if (phrases.length >= 6) break;
    }
  }

  return { exact, slant, assonance, phrases };
}

export interface SearchOptions {
  targetAnalysis: PhraseAnalysis;
  fullBarWords?: string[];
  tone: Tonality;
  mode: RhymeMode;
  source: SourceFilter;
  maxResults: number;
  customPhrases: string[];
  overrides: PronunciationOverrides;
}

export interface SearchResult {
  scannedCandidates: number;
  totalMatches: number;
  matches: RhymeMatch[];
  countsByKind: Record<string, number>;
}

/**
 * Queries curated multiword starter phrases, user custom phrases, and the
 * inverted 124k-word CMUdict phonetic indexes (exact, consonant-class slant,
 * vowel suffix, and assonance) to return verified rhymes.
 */
export function findRhymes(index: IndexedLexicon, opts: SearchOptions): SearchResult {
  const { targetAnalysis, tone, mode, source, maxResults, customPhrases, overrides } = opts;
  const targetNorm = targetAnalysis.phrase.toLowerCase();
  const lastTargetWord = targetAnalysis.words[targetAnalysis.words.length - 1]?.toLowerCase();
  const seen = new Set<string>([targetNorm]);
  if (lastTargetWord) seen.add(lastTargetWord);
  const hasOverrides = Object.keys(overrides).length > 0;

  const matches: RhymeMatch[] = [];
  let scanned = 0;

  const includePhrases = source === 'all' || source === 'phrases';
  const includeWords = source === 'all' || source === 'words';

  const internalTargets: Array<{ label: string; analysis: PhraseAnalysis }> = [];
  if (mode === 'internal' && opts.fullBarWords && opts.fullBarWords.length > 1) {
    for (let i = 0; i < opts.fullBarWords.length - 1; i++) {
      const w = opts.fullBarWords[i];
      if (w.length < 3) continue;
      const wa = analyzePhrase(w, index.raw, overrides);
      if (wa && wa.missingWords.length === 0) {
        internalTargets.push({ label: w, analysis: wa });
      }
      if (i + 1 < opts.fullBarWords.length - 1) {
        const pair = `${opts.fullBarWords[i]} ${opts.fullBarWords[i + 1]}`;
        const pa = analyzePhrase(pair, index.raw, overrides);
        if (pa && pa.missingWords.length === 0) {
          internalTargets.push({ label: pair, analysis: pa });
        }
      }
    }
  }

  const scoreCandidate = (
    phrase: string,
    analysis: PhraseAnalysis,
    candidateSource: 'seed' | 'custom' | 'lexicon',
  ): void => {
    const key = phrase.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    scanned++;

    let bestCmp = bestVariantMatch(targetAnalysis, analysis, mode);
    let matchedWindow: string | undefined;

    if (mode === 'internal' && internalTargets.length > 0) {
      for (const it of internalTargets) {
        const cmp = bestVariantMatch(it.analysis, analysis, 'end');
        if (cmp && cmp.kind !== 'No match' && (!bestCmp || cmp.score > bestCmp.score)) {
          bestCmp = cmp;
          matchedWindow = it.label;
        }
      }
    }

    if (bestCmp && bestCmp.kind !== 'No match' && bestCmp.score > 0) {
      matches.push(buildMatchRecord(phrase, bestCmp, tone, candidateSource, matchedWindow));
    }
  };

  if (includePhrases) {
    for (const rawPhrase of customPhrases) {
      const trimmed = rawPhrase.trim();
      if (!trimmed) continue;
      const words = tokenizePhrase(trimmed);
      if (source === 'phrases' && words.length < 2) continue;
      const analysis = analyzePhrase(trimmed, index.raw, overrides);
      if (analysis && analysis.missingWords.length === 0) {
        scoreCandidate(trimmed, analysis, 'custom');
      }
    }

    for (const [phrase, cached] of index.seedAnalyses.entries()) {
      const analysis = hasOverrides ? analyzePhrase(phrase, index.raw, overrides) : cached;
      if (analysis && analysis.missingWords.length === 0) {
        scoreCandidate(phrase, analysis, 'seed');
      }
    }
  }

  if (includeWords) {
    const activeTargets =
      mode === 'internal' && internalTargets.length > 0
        ? [targetAnalysis, ...internalTargets.slice(-4).map((t) => t.analysis)]
        : [targetAnalysis];

    const pool = new Set<string>();
    const addFromBucket = (bucket: string[] | undefined, take: number): void => {
      if (!bucket) return;
      let added = 0;
      for (let i = 0; i < bucket.length && added < take; i++) {
        const w = bucket[i];
        if (!seen.has(w) && isEverydayWordCandidate(w)) {
          pool.add(w);
          added++;
        }
      }
    };

    for (const tgt of activeTargets) {
      for (const variant of tgt.variants.slice(0, 4)) {
        addFromBucket(index.exactTailIndex.get(strippedTailKey(variant.tail)), 120);
        addFromBucket(index.slantTailIndex.get(slantClassKey(variant.tail)), 80);
        addFromBucket(index.vowelSuffixIndex.get(vowelSuffixKey(variant.tail)), 60);
        if (mode === 'assonance' || pool.size < 80) {
          const lv = lastVowelBase(variant.tail);
          if (lv) addFromBucket(index.lastVowelIndex.get(lv), 60);
        }
      }
    }

    for (const word of Array.from(pool).slice(0, 320)) {
      const analysis = analyzePhrase(word, index.raw, overrides);
      if (analysis && analysis.missingWords.length === 0) {
        scoreCandidate(word, analysis, 'lexicon');
      }
    }
  }

  matches.sort((a, b) => {
    const aCommon = a.source === 'lexicon' && isCommonWord(a.phrase) ? 3.5 : 0;
    const bCommon = b.source === 'lexicon' && isCommonWord(b.phrase) ? 3.5 : 0;
    const aTotal =
      a.score + a.toneBonus * 1.5 + aCommon + (a.source === 'custom' ? 2 : 0) + (a.wordCount >= 2 ? 1.5 : 0);
    const bTotal =
      b.score + b.toneBonus * 1.5 + bCommon + (b.source === 'custom' ? 2 : 0) + (b.wordCount >= 2 ? 1.5 : 0);
    return bTotal - aTotal;
  });

  const countsByKind: Record<string, number> = {};
  for (const m of matches) {
    countsByKind[m.kind] = (countsByKind[m.kind] ?? 0) + 1;
  }

  return {
    scannedCandidates: scanned,
    totalMatches: matches.length,
    matches: matches.slice(0, maxResults),
    countsByKind,
  };
}
