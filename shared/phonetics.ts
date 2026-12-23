import {
  TONE_KEYWORDS,
  VALID_ARPABET_BASE,
  VOWEL_BASES,
} from './types.ts';
import type {
  CandidateSource,
  PaintedSyllable,
  PhoneticVariant,
  PhraseAnalysis,
  PronunciationOverrides,
  RhymeKind,
  RhymeMatch,
  RhymeMode,
  Tonality,
} from './types.ts';

export type LexiconMap = Record<string, string[][]>;

export function normalizeWord(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z']/g, '').replace(/^'+|'+$/g, '');
}

export function tokenizePhrase(input: string): string[] {
  return input
    .trim()
    .split(/\s+/)
    .map(normalizeWord)
    .filter(Boolean);
}

export function isVowelPhone(phone: string): boolean {
  return /[012]$/.test(phone);
}

export function stripStress(phone: string): string {
  return phone.replace(/[012]$/, '');
}

export function validateArpabetSequence(raw: string): {
  valid: boolean;
  tokens: string[];
  error?: string;
} {
  const tokens = raw
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);

  if (!tokens.length) {
    return { valid: false, tokens: [], error: 'Enter at least one ARPAbet phoneme.' };
  }

  for (const token of tokens) {
    const match = token.match(/^([A-Z]+)([012]?)$/);
    if (!match) {
      return { valid: false, tokens, error: `Invalid phoneme token "${token}".` };
    }
    const base = match[1];
    const stress = match[2];
    if (!VALID_ARPABET_BASE.has(base)) {
      return { valid: false, tokens, error: `Unknown ARPAbet symbol "${base}".` };
    }
    if (stress && !VOWEL_BASES.has(base)) {
      return {
        valid: false,
        tokens,
        error: `Stress digit "${stress}" only applies to vowel phonemes, not "${base}".`,
      };
    }
  }

  if (!tokens.some(isVowelPhone)) {
    return {
      valid: false,
      tokens,
      error: 'Include at least one stressed vowel digit (0, 1, or 2), e.g., AH1.',
    };
  }

  return { valid: true, tokens };
}

export function sanitizeOverrides(raw: unknown): PronunciationOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean: PronunciationOverrides = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const word = normalizeWord(key);
    if (!word || !Array.isArray(val)) continue;
    const phones = val
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim().toUpperCase());
    const check = validateArpabetSequence(phones.join(' '));
    if (check.valid) {
      clean[word] = check.tokens;
    }
  }
  return clean;
}

export function countSyllables(phones: string[]): number {
  let count = 0;
  for (const p of phones) {
    if (isVowelPhone(p)) count++;
  }
  return count;
}

export function stressPattern(phones: string[]): string {
  let out = '';
  for (const p of phones) {
    if (isVowelPhone(p)) out += p[p.length - 1];
  }
  return out;
}

export function vowelSkeleton(phones: string[]): string[] {
  const out: string[] = [];
  for (const p of phones) {
    if (isVowelPhone(p)) out.push(stripStress(p));
  }
  return out;
}

export function lastPrimaryIndex(phones: string[]): number {
  for (let i = phones.length - 1; i >= 0; i--) {
    if (phones[i].endsWith('1')) return i;
  }
  for (let i = phones.length - 1; i >= 0; i--) {
    if (phones[i].endsWith('2')) return i;
  }
  for (let i = phones.length - 1; i >= 0; i--) {
    if (isVowelPhone(phones[i])) return i;
  }
  return -1;
}

export function extractTail(phones: string[]): string[] {
  const idx = lastPrimaryIndex(phones);
  return idx < 0 ? [] : phones.slice(idx);
}

export function strippedTailKey(tail: string[]): string {
  return tail.map(stripStress).join(' ');
}

export function lastVowelBase(phones: string[]): string | null {
  for (let i = phones.length - 1; i >= 0; i--) {
    if (isVowelPhone(phones[i])) return stripStress(phones[i]);
  }
  return null;
}

export function vowelSuffixKey(tail: string[]): string {
  let idx = -1;
  for (let i = tail.length - 1; i >= 0; i--) {
    if (isVowelPhone(tail[i])) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return '';
  return tail
    .slice(idx)
    .map(stripStress)
    .join(' ');
}

export function lookupWordPronunciations(
  word: string,
  lexicon: LexiconMap,
  overrides: PronunciationOverrides = {},
): { phones: string[][]; source: 'override' | 'lexicon' | 'missing' } {
  const norm = normalizeWord(word);
  if (overrides[norm] && overrides[norm].length > 0) {
    return { phones: [overrides[norm]], source: 'override' };
  }
  const found = lexicon[norm];
  if (found && found.length > 0) {
    return { phones: found, source: 'lexicon' };
  }
  return { phones: [], source: 'missing' };
}

export function combinePronunciations(
  words: string[],
  lexicon: LexiconMap,
  overrides: PronunciationOverrides = {},
  maxVariants = 48,
): string[][] | null {
  let out: string[][] = [[]];
  for (const w of words) {
    const entry = lookupWordPronunciations(w, lexicon, overrides);
    if (!entry.phones.length) return null;
    const next: string[][] = [];
    for (const prefix of out) {
      for (const variant of entry.phones.slice(0, 6)) {
        next.push(prefix.concat(variant));
        if (next.length >= maxVariants) break;
      }
      if (next.length >= maxVariants) break;
    }
    out = next;
  }
  return out;
}

export function analyzePhrase(
  input: string,
  lexicon: LexiconMap,
  overrides: PronunciationOverrides = {},
): PhraseAnalysis | null {
  const words = tokenizePhrase(input);
  if (!words.length) return null;

  const missingWords: string[] = [];
  const wordBreakdown = words.map((word) => {
    const entry = lookupWordPronunciations(word, lexicon, overrides);
    if (entry.source === 'missing') {
      if (!missingWords.includes(word)) missingWords.push(word);
    }
    return {
      word,
      found: entry.source !== 'missing',
      source: entry.source,
      pronunciations: entry.phones.slice(0, 4),
    };
  });

  const combined = missingWords.length
    ? null
    : combinePronunciations(words, lexicon, overrides);

  const variants: PhoneticVariant[] = combined
    ? combined.map((phones) => ({
        phones,
        tail: extractTail(phones),
        syllables: countSyllables(phones),
        stress: stressPattern(phones),
      }))
    : [];

  return {
    phrase: words.join(' '),
    words,
    missingWords,
    variants,
    wordBreakdown,
  };
}

export function commonSuffixCount(a: string[], b: string[]): number {
  let n = 0;
  const max = Math.min(a.length, b.length);
  while (n < max && a[a.length - 1 - n] === b[b.length - 1 - n]) {
    n++;
  }
  return n;
}

export function commonStresslessSuffixCount(a: string[], b: string[]): number {
  let n = 0;
  const max = Math.min(a.length, b.length);
  while (
    n < max &&
    stripStress(a[a.length - 1 - n]) === stripStress(b[b.length - 1 - n])
  ) {
    n++;
  }
  return n;
}

export function stressedVowelCount(phones: string[]): number {
  let count = 0;
  for (const p of phones) {
    if (/[12]$/.test(p)) count++;
  }
  return count;
}

export function toneBonusScore(phrase: string, tone: Tonality): number {
  const words = tokenizePhrase(phrase);
  const kw = TONE_KEYWORDS[tone] ?? [];
  let bonus = 0;
  for (const k of kw) {
    if (words.includes(k)) bonus++;
  }
  return bonus;
}

export interface VariantComparison {
  kind: RhymeKind;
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
}

export function compareVariants(
  target: PhoneticVariant,
  candidate: PhoneticVariant,
  mode: RhymeMode = 'end',
): VariantComparison {
  const ta = target.tail;
  const tb = candidate.tail;

  const exactShared = commonSuffixCount(ta, tb);
  const baseShared = commonStresslessSuffixCount(ta, tb);
  const shared = Math.max(exactShared, baseShared);

  const longLen = Math.max(ta.length, tb.length);
  const ratio = longLen > 0 ? shared / longLen : 0;

  const suffix = ta.slice(ta.length - exactShared);
  const baseSuffix = ta.slice(ta.length - baseShared);

  const lvA = lastVowelBase(ta);
  const lvB = lastVowelBase(tb);
  const sameLastVowel = Boolean(lvA && lvB && lvA === lvB);

  const targetVowels = vowelSkeleton(ta);
  const candVowels = vowelSkeleton(tb);
  const sharedVowels = commonSuffixCount(targetVowels, candVowels);

  const sharedStress = Math.max(
    stressedVowelCount(suffix),
    stressedVowelCount(baseSuffix),
  );

  // Also check full-phrase suffix match for multiword exactness beyond final primary stress
  const phraseSuffix = commonStresslessSuffixCount(target.phones, candidate.phones);
  const phraseSharedStress = stressedVowelCount(
    target.phones.slice(target.phones.length - phraseSuffix),
  );

  const effectiveSharedStress = Math.max(sharedStress, phraseSharedStress);

  let kind: RhymeKind = 'No match';
  if (longLen > 0 && baseShared === longLen && ta.length === tb.length) {
    kind = effectiveSharedStress >= 2 ? 'Multisyllabic exact' : 'Exact';
  } else if (baseShared >= 2 && sameLastVowel && ratio >= 0.62) {
    kind = effectiveSharedStress >= 2 ? 'Multisyllabic near' : 'Near / slant';
  } else if (mode === 'assonance' && sharedVowels >= 1 && (sharedVowels >= 2 || sameLastVowel)) {
    kind = sharedVowels >= 2 ? 'Assonance' : 'Partial';
  } else if (sameLastVowel) {
    kind = 'Partial';
  }

  const stressA = target.stress;
  const stressB = candidate.stress;
  const overlap = Math.min(stressA.length, stressB.length);
  const stressAligned =
    overlap > 0 &&
    stressA.slice(-overlap) === stressB.slice(-overlap);

  const syllableDelta = Math.abs(target.syllables - candidate.syllables);

  let score =
    shared * 10 +
    (exactShared === longLen && ta.length === tb.length ? 8 : 0) +
    (sameLastVowel ? 12 : 0) +
    (stressAligned ? 7 : 0) +
    (effectiveSharedStress >= 2 ? 10 : 0) +
    (phraseSuffix > shared ? Math.min(phraseSuffix - shared, 4) * 3 : 0) -
    syllableDelta * 2 -
    (stressA.length === stressB.length ? 0 : 3);

  if (mode === 'assonance') {
    score += sharedVowels * 8;
  }

  return {
    kind,
    score,
    shared: Math.max(shared, mode === 'assonance' ? sharedVowels : 0),
    ratio,
    sharedStress: effectiveSharedStress,
    stressAligned,
    syllableDelta,
    syllables: candidate.syllables,
    stress: candidate.stress,
    phonemes: candidate.phones.join(' '),
    targetPhones: target.phones.join(' '),
    tail: tb.join(' '),
    targetTail: ta.join(' '),
  };
}

export function bestVariantMatch(
  target: PhraseAnalysis,
  candidate: PhraseAnalysis,
  mode: RhymeMode = 'end',
): VariantComparison | null {
  let best: VariantComparison | null = null;
  for (const tv of target.variants) {
    for (const cv of candidate.variants) {
      const cmp = compareVariants(tv, cv, mode);
      if (!best || cmp.score > best.score) {
        best = cmp;
      }
    }
  }
  return best;
}

export function buildMatchRecord(
  phrase: string,
  comparison: VariantComparison,
  tone: Tonality,
  source: CandidateSource,
  matchedWindow?: string,
): RhymeMatch {
  return {
    phrase,
    kind: comparison.kind as Exclude<RhymeKind, 'No match'>,
    score: Math.round(comparison.score * 10) / 10,
    shared: comparison.shared,
    ratio: Math.round(comparison.ratio * 100) / 100,
    sharedStress: comparison.sharedStress,
    stressAligned: comparison.stressAligned,
    syllableDelta: comparison.syllableDelta,
    syllables: comparison.syllables,
    stress: comparison.stress,
    phonemes: comparison.phonemes,
    targetPhones: comparison.targetPhones,
    tail: comparison.tail,
    targetTail: comparison.targetTail,
    toneBonus: toneBonusScore(phrase, tone),
    source,
    verified: true,
    wordCount: tokenizePhrase(phrase).length,
    matchedWindow,
  };
}

export function buildUnconfirmedRecord(
  phrase: string,
  source: CandidateSource,
  tone: Tonality,
  targetTail: string,
  targetPhones: string,
): RhymeMatch {
  return {
    phrase,
    kind: 'Unconfirmed',
    score: 0,
    shared: 0,
    ratio: 0,
    sharedStress: 0,
    stressAligned: false,
    syllableDelta: 0,
    syllables: 0,
    stress: '',
    phonemes: '',
    targetPhones,
    tail: '',
    targetTail,
    toneBonus: toneBonusScore(phrase, tone),
    source,
    verified: false,
    wordCount: tokenizePhrase(phrase).length,
  };
}

function splitWordToSyllableChunks(displayWord: string, targetCount: number): string[] {
  if (targetCount <= 1 || displayWord.length <= 2) return [displayWord];

  // Find vowel cluster spans in the word (ignoring trailing silent 'e' when over-counted)
  const spans: Array<{ start: number; end: number }> = [];
  const vowelRe = /[aeiouy]+/gi;
  let match: RegExpExecArray | null;
  while ((match = vowelRe.exec(displayWord)) !== null) {
    spans.push({ start: match.index, end: match.index + match[0].length });
  }

  // Drop trailing silent 'e' span if we have more spans than CMUdict syllables
  if (spans.length > targetCount) {
    const last = spans[spans.length - 1];
    if (
      last.end === displayWord.length &&
      displayWord.slice(last.start, last.end).toLowerCase() === 'e' &&
      spans.length >= 2
    ) {
      spans.pop();
    }
  }

  // Fallback to even character split if orthography diverges from pronunciation
  if (spans.length < targetCount) {
    const chunks: string[] = [];
    const step = displayWord.length / targetCount;
    for (let i = 0; i < targetCount; i++) {
      const start = Math.round(i * step);
      const end = i === targetCount - 1 ? displayWord.length : Math.round((i + 1) * step);
      chunks.push(displayWord.slice(start, end));
    }
    return chunks.filter(Boolean);
  }

  // Merge extra spans gently if still > targetCount
  while (spans.length > targetCount) {
    const last = spans.pop()!;
    spans[spans.length - 1].end = last.end;
  }

  // Compute split boundaries between consecutive vowel spans (favor splitting after first consonant in 2+ clusters)
  const cuts: number[] = [0];
  for (let i = 0; i < spans.length - 1; i++) {
    const gapStart = spans[i].end;
    const gapEnd = spans[i + 1].start;
    const gapLen = gapEnd - gapStart;
    if (gapLen <= 0) {
      cuts.push(gapEnd);
    } else if (gapLen === 1) {
      // Keep single consonant with following syllable for cleaner reading (e.g. "ma·ker", "ba·by")
      cuts.push(gapStart);
    } else {
      // Split between consonants (e.g. "stran·ger" / "let·ter")
      const mid = gapStart + Math.floor(gapLen / 2);
      cuts.push(mid);
    }
  }
  cuts.push(displayWord.length);

  const chunks: string[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const part = displayWord.slice(cuts[i], cuts[i + 1]);
    if (part) chunks.push(part);
  }
  return chunks.length === targetCount ? chunks : [displayWord];
}

function stressDigit(phone: string): 0 | 1 | 2 {
  if (phone.endsWith('1')) return 1;
  if (phone.endsWith('2')) return 2;
  return 0;
}

/**
 * Slices any spoken line into syllable chunks aligned to their exact CMUdict
 * ARPAbet vowel phonemes so the UI can paint the entire message's sound map.
 */
export function paintPhraseSyllables(
  input: string,
  lexicon: LexiconMap,
  overrides: PronunciationOverrides = {},
): {
  painted: PaintedSyllable[];
  syllables: number;
  missingWords: string[];
  vowelFamilies: string[];
} {
  const rawTokens = input.trim().match(/[A-Za-z0-9']+|[^A-Za-z0-9'\s]+/g) ?? [];
  const painted: PaintedSyllable[] = [];
  const missingWords: string[] = [];
  const familySet = new Set<string>();
  let sylIndex = 0;

  for (let t = 0; t < rawTokens.length; t++) {
    const raw = rawTokens[t];
    const clean = normalizeWord(raw);
    if (!clean) continue;

    // Attach trailing punctuation directly onto the previous syllable if present
    if (!/[a-z]/.test(clean)) {
      if (painted.length > 0 && /^[,.;:!?—–-]+$/.test(raw)) {
        painted[painted.length - 1].text += raw;
      }
      continue;
    }

    const entry = lookupWordPronunciations(clean, lexicon, overrides);
    if (entry.source === 'missing' || !entry.phones[0]) {
      if (!missingWords.includes(clean)) missingWords.push(clean);
      sylIndex += 1;
      painted.push({
        text: raw,
        word: clean,
        vowel: '?',
        vowelBase: 'UNKNOWN',
        stress: 0,
        wordEnd: true,
        index: sylIndex,
        found: false,
      });
      continue;
    }

    const vowels = entry.phones[0].filter(isVowelPhone);
    if (vowels.length === 0) {
      sylIndex += 1;
      painted.push({
        text: raw,
        word: clean,
        vowel: '?',
        vowelBase: 'UNKNOWN',
        stress: 0,
        wordEnd: true,
        index: sylIndex,
        found: false,
      });
      continue;
    }

    const chunks = splitWordToSyllableChunks(raw, vowels.length);
    for (let i = 0; i < chunks.length; i++) {
      const vowel = vowels[Math.min(i, vowels.length - 1)];
      const base = stripStress(vowel);
      const stress = stressDigit(vowel);
      if (stress >= 1) familySet.add(base);
      sylIndex += 1;
      painted.push({
        text: chunks[i],
        word: clean,
        vowel,
        vowelBase: base,
        stress,
        wordEnd: i === chunks.length - 1,
        index: sylIndex,
        found: true,
      });
    }
  }

  return {
    painted,
    syllables: painted.length,
    missingWords,
    vowelFamilies: Array.from(familySet),
  };
}

/**
 * Summarizes the stressed vowel melody across an entire bar (not just its ending)
 * so the ghostwriter can match how the whole message sounds.
 */
export function summarizeSoundMap(painted: PaintedSyllable[]): string {
  const groups = new Map<string, string[]>();
  for (const s of painted) {
    if (!s.found || s.stress === 0) continue;
    const label = s.word;
    const list = groups.get(s.vowelBase) ?? [];
    if (!list.includes(label) && list.length < 3) {
      list.push(label);
      groups.set(s.vowelBase, list);
    }
  }
  return Array.from(groups.entries())
    .slice(0, 5)
    .map(([v, words]) => `${v} (${words.join(', ')})`)
    .join(' · ');
}

/**
 * Measures full-line vowel resonance between the writer's anchor bar and a candidate
 * bar so internal rhymes and assonance echoes count across the whole message.
 */
export function computeVowelEchoOverlap(
  anchor: PaintedSyllable[],
  candidate: PaintedSyllable[],
): { overlap: string[]; count: number } {
  const anchorFreq = new Map<string, number>();
  for (const s of anchor) {
    if (!s.found || s.stress === 0) continue;
    anchorFreq.set(s.vowelBase, (anchorFreq.get(s.vowelBase) ?? 0) + 1);
  }
  const candHits = new Set<string>();
  let totalEchoes = 0;
  for (const s of candidate) {
    if (!s.found || s.stress === 0) continue;
    if (anchorFreq.has(s.vowelBase)) {
      candHits.add(s.vowelBase);
      totalEchoes += 1;
    }
  }
  return { overlap: Array.from(candHits), count: totalEchoes };
}

