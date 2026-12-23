import {
  analyzePhrase,
  commonStresslessSuffixCount,
  lastVowelBase,
  stripStress,
  strippedTailKey,
  tokenizePhrase,
} from './phonetics.ts';
import type { LexiconMap } from './phonetics.ts';
import type { PronunciationOverrides } from './types.ts';

export type SongPhase =
  | 'opening'
  | 'verse_build'
  | 'pre_hook'
  | 'hook_lock'
  | 'verse_two'
  | 'bridge_outro';

export type SuggestionRole = 'story' | 'hook' | 'repeat' | 'callback' | 'bridge';

export interface AnalyzedSongBar {
  index: number;
  text: string;
  syllables: number | null;
  stress: string;
  tail: string[];
  tailKey: string;
  vowelBase: string | null;
  rhymeLabel: string;
  isHook: boolean;
}

export interface SongArcSummary {
  barCount: number;
  phase: SongPhase;
  phaseLabel: string;
  guidance: string;
  rhymeScheme: string;
  nextRhymeLetter: string;
  nextTargetLine: string;
  nextTargetTail: string;
  nextTargetSyllables: number;
  avgSyllables: number;
  repeatedMotifs: string[];
  pinnedHooks: string[];
  hookCandidate: string | null;
  analyzedBars: AnalyzedSongBar[];
}

const STOP_WORDS = new Set([
  'the', 'and', 'but', 'for', 'with', 'that', 'this', 'from', 'into', 'onto',
  'your', 'mine', 'ours', 'just', 'like', 'been', 'have', 'when', 'what', 'where',
  'were', 'will', 'would', 'could', 'should', 'they', 'them', 'then', 'than',
  'some', 'more', 'most', 'only', 'even', 'very', 'here', 'there', 'over', 'under',
  'about', 'after', 'before', 'because', 'through', 'still', 'also', 'back', 'down',
  'out', 'off', 'all', 'not', 'don', 'dont', 'can', 'cant', 'wont', 'aint', 'was',
  'are', 'you', 'she', 'her', 'his', 'him', 'its', 'our', 'who', 'why', 'how',
]);

/**
 * Classifies where a writer is in a song purely from their selected bars so the
 * ghostwriter can shape openings, build tension, carve out hooks, and tie callbacks.
 */
function resolvePhase(count: number, hasPinnedHook: boolean): {
  phase: SongPhase;
  label: string;
  guidance: string;
} {
  if (count === 0) {
    return {
      phase: 'opening',
      label: 'Opening',
      guidance: 'Open with a concrete moment, sharp voice, or unforgettable image.',
    };
  }
  if (count <= 3) {
    return {
      phase: 'verse_build',
      label: 'Building verse',
      guidance: 'Deepen the scene with grounded detail and lock in the opening rhyme pattern.',
    };
  }
  if (count <= 6) {
    return {
      phase: 'pre_hook',
      label: 'Hook lift',
      guidance:
        'Start distilling the emotional point into a shorter, punchier line worth repeating as a hook.',
    };
  }
  if (count <= 10) {
    return {
      phase: 'hook_lock',
      label: hasPinnedHook ? 'Locking hook' : 'Chorus / hook',
      guidance: hasPinnedHook
        ? 'Echo, reinforce, or slightly twist the pinned hook so the refrain sticks.'
        : 'Deliver a memorable central refrain and repeat strong imagery from earlier bars.',
    };
  }
  if (count <= 14) {
    return {
      phase: 'verse_two',
      label: 'Verse 2 arc',
      guidance: 'Advance the story—raise the stakes, flip the angle, or show what changed.',
    };
  }
  return {
    phase: 'bridge_outro',
    label: 'Bridge & callback',
    guidance:
      'Callback to bar one or the hook with a fresh perspective to land the ending cleanly.',
  };
}

function tailsRhyme(a: string[], b: string[]): boolean {
  if (!a.length || !b.length) return false;
  const keyA = strippedTailKey(a);
  const keyB = strippedTailKey(b);
  if (keyA === keyB) return true;
  const shared = commonStresslessSuffixCount(a, b);
  const maxLen = Math.max(a.length, b.length);
  if (shared >= 2 && shared / maxLen >= 0.65) return true;
  const va = lastVowelBase(a);
  const vb = lastVowelBase(b);
  return Boolean(va && vb && va === vb && shared >= 1);
}

/**
 * Predicts the next rhyme letter and target anchor bar based on the detected
 * rhyme scheme across the entire song so suggestions stay musically structured.
 */
function inferNextRhymeTarget(analyzed: AnalyzedSongBar[]): {
  scheme: string;
  nextLetter: string;
  targetBar: AnalyzedSongBar | null;
} {
  if (!analyzed.length) {
    return { scheme: '—', nextLetter: 'A', targetBar: null };
  }

  const last4 = analyzed.slice(-4);
  const scheme = analyzed.slice(-8).map((b) => b.rhymeLabel).join('');
  const labels4 = last4.map((b) => b.rhymeLabel);

  // If the last bar opened a fresh unrhymed pair (e.g. A -> ?, or AAB -> B, or ABA -> ?)
  if (last4.length === 1) {
    return { scheme, nextLetter: last4[0].rhymeLabel, targetBar: last4[0] };
  }

  // Detect ABAB alternation: if last 3 are X, Y, X -> suggest matching Y
  if (
    labels4.length >= 3 &&
    labels4[labels4.length - 3] === labels4[labels4.length - 1] &&
    labels4[labels4.length - 2] !== labels4[labels4.length - 1]
  ) {
    const partner = last4[last4.length - 2];
    return { scheme, nextLetter: partner.rhymeLabel, targetBar: partner };
  }

  // Detect AABB couplet: if last bar matches the one before it, it's open to keep the streak OR flip to a fresh rhyme
  const last = last4[last4.length - 1];
  const prev = last4[last4.length - 2];
  if (last.rhymeLabel === prev.rhymeLabel) {
    // Encourage staying locked on strong 2-bar tail or answering the last bar
    return { scheme, nextLetter: last.rhymeLabel, targetBar: last };
  }

  // Otherwise last bar is unpaired — close the rhyme!
  return { scheme, nextLetter: last.rhymeLabel, targetBar: last };
}

function extractMotifs(bars: string[]): string[] {
  const counts = new Map<string, number>();
  for (const bar of bars) {
    const uniqueInBar = new Set(tokenizePhrase(bar));
    for (const w of uniqueInBar) {
      if (w.length < 3 || STOP_WORDS.has(w)) continue;
      counts.set(w, (counts.get(w) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([word]) => word);
}

function pickHookCandidate(analyzed: AnalyzedSongBar[], pinnedHooks: string[]): string | null {
  if (pinnedHooks.length > 0) return pinnedHooks[pinnedHooks.length - 1];
  // Prefer a crisp, memorable 4–9 syllable bar from the top selected lines
  const candidates = analyzed.filter(
    (b) => typeof b.syllables === 'number' && b.syllables >= 4 && b.syllables <= 9 && b.text.length >= 12,
  );
  if (candidates.length > 0) {
    // Favor repeated or later punchy lines
    return candidates[candidates.length - 1].text;
  }
  return analyzed[0]?.text ?? null;
}

/**
 * Computes full ghostwriter awareness across every selected bar in the song:
 * narrative phase, CMUdict-verified rhyme scheme, expected next rhyme letter,
 * average cadence/syllables, recurring motifs, and pinned/candidate hooks.
 */
export function analyzeSongArc(
  rawBars: string[],
  lexicon: LexiconMap,
  overrides: PronunciationOverrides = {},
  pinnedHooks: string[] = [],
): SongArcSummary {
  const cleanedBars = rawBars.map((b) => b.trim()).filter(Boolean);
  const pinnedSet = new Set(pinnedHooks.map((h) => h.trim().toLowerCase()));

  const labelPool: Array<{ letter: string; tail: string[] }> = [];
  const analyzedBars: AnalyzedSongBar[] = [];
  let sylSum = 0;
  let sylCount = 0;

  for (let i = 0; i < cleanedBars.length; i++) {
    const text = cleanedBars[i];
    const words = tokenizePhrase(text);
    const full = analyzePhrase(text, lexicon, overrides);
    const tailWords = words.slice(-Math.min(2, words.length)).join(' ');
    const endAnalysis = analyzePhrase(tailWords, lexicon, overrides) ?? full;
    const primaryEnd = endAnalysis?.variants[0] ?? null;
    const primaryFull = full?.variants[0] ?? null;

    const tail = primaryEnd?.tail ?? [];
    const tailKey = strippedTailKey(tail);
    const syllables = primaryFull?.syllables ?? null;
    if (syllables !== null) {
      sylSum += syllables;
      sylCount++;
    }

    let rhymeLabel = '·';
    if (tail.length > 0) {
      const existing = labelPool.find((entry) => tailsRhyme(entry.tail, tail));
      if (existing) {
        rhymeLabel = existing.letter;
      } else {
        const nextCharCode = 65 + (labelPool.length % 26);
        rhymeLabel = String.fromCharCode(nextCharCode);
        labelPool.push({ letter: rhymeLabel, tail });
      }
    }

    analyzedBars.push({
      index: i,
      text,
      syllables,
      stress: primaryFull?.stress ?? '',
      tail,
      tailKey,
      vowelBase: tail.length ? stripStress(tail[0]) : null,
      rhymeLabel,
      isHook: pinnedSet.has(text.toLowerCase()),
    });
  }

  const phaseInfo = resolvePhase(cleanedBars.length, pinnedHooks.length > 0);
  const rhymeTarget = inferNextRhymeTarget(analyzedBars);
  const avgSyllables = sylCount > 0 ? Math.round(sylSum / sylCount) : 9;

  return {
    barCount: cleanedBars.length,
    phase: phaseInfo.phase,
    phaseLabel: phaseInfo.label,
    guidance: phaseInfo.guidance,
    rhymeScheme: rhymeTarget.scheme,
    nextRhymeLetter: rhymeTarget.nextLetter,
    nextTargetLine: rhymeTarget.targetBar?.text ?? '',
    nextTargetTail: rhymeTarget.targetBar ? rhymeTarget.targetBar.tail.join(' ') : '',
    nextTargetSyllables: rhymeTarget.targetBar?.syllables ?? avgSyllables,
    avgSyllables,
    repeatedMotifs: extractMotifs(cleanedBars),
    pinnedHooks: pinnedHooks.filter(Boolean).slice(-4),
    hookCandidate: pickHookCandidate(analyzedBars, pinnedHooks),
    analyzedBars,
  };
}

export type SongSectionName =
  | 'Intro'
  | 'Verse 1'
  | 'Pre-Hook'
  | 'Hook'
  | 'Verse 2'
  | 'Bridge'
  | 'Outro';

export const SONG_SECTION_CYCLE: SongSectionName[] = [
  'Intro',
  'Verse 1',
  'Pre-Hook',
  'Hook',
  'Verse 2',
  'Bridge',
  'Outro',
];

export interface StructureInputBar {
  id: string;
  text: string;
  isHook?: boolean;
  section?: SongSectionName;
}

export interface StructureSegment {
  section: SongSectionName;
  isManual: boolean;
  startIndex: number;
  bars: Array<StructureInputBar & { index: number }>;
}

/**
 * Labels song structure automatically as bars accumulate, respecting manual
 * section overrides, pinned hooks, and repeated refrain lines.
 */
export function inferSongStructure(bars: StructureInputBar[]): StructureSegment[] {
  if (!bars.length) return [];

  const textCounts = new Map<string, number>();
  for (const bar of bars) {
    const norm = bar.text.trim().toLowerCase();
    if (!norm) continue;
    textCounts.set(norm, (textCounts.get(norm) ?? 0) + 1);
  }

  const total = bars.length;
  const firstHookIdx = bars.findIndex(
    (b) => b.isHook || b.section === 'Hook' || (textCounts.get(b.text.trim().toLowerCase()) ?? 0) >= 2,
  );

  // Track where we last exited a hook so bars right after it become Verse 2 / Bridge / Outro
  let seenHookBefore = false;
  let verseCount = 1;
  let lastAutoSection: SongSectionName | null = null;
  let barsInCurrentSection = 0;

  const assigned: Array<{ bar: StructureInputBar; index: number; section: SongSectionName; isManual: boolean }> = [];

  for (let i = 0; i < total; i++) {
    const bar = bars[i];
    const norm = bar.text.trim().toLowerCase();
    const isRepeated = (textCounts.get(norm) ?? 0) >= 2;
    const isHookLike = Boolean(bar.isHook) || isRepeated;

    let section: SongSectionName;
    let isManual = false;

    if (bar.section) {
      section = bar.section;
      isManual = true;
      if (section === 'Hook') {
        seenHookBefore = true;
      } else if (lastAutoSection === 'Hook' && section === 'Verse 2') {
        verseCount = 2;
      }
      barsInCurrentSection = lastAutoSection === section ? barsInCurrentSection + 1 : 1;
      lastAutoSection = section;
    } else if (isHookLike) {
      section = 'Hook';
      seenHookBefore = true;
      barsInCurrentSection = lastAutoSection === 'Hook' ? barsInCurrentSection + 1 : 1;
      lastAutoSection = 'Hook';
    } else if (firstHookIdx !== -1 && i < firstHookIdx) {
      const remainingBeforeHook = firstHookIdx - i;
      if (firstHookIdx >= 5 && remainingBeforeHook <= 2) {
        section = 'Pre-Hook';
      } else {
        section = 'Verse 1';
      }
      barsInCurrentSection = lastAutoSection === section ? barsInCurrentSection + 1 : 1;
      lastAutoSection = section;
    } else if (!seenHookBefore) {
      // No pinned or repeated hooks yet — infer classic songwriting arcs cleanly as bars grow
      if (i < 4) {
        section = 'Verse 1';
      } else if (i < 6) {
        section = total >= 7 ? 'Pre-Hook' : 'Verse 1';
      } else if (i < 10) {
        section = 'Hook';
      } else if (i < 14) {
        section = 'Verse 2';
      } else if (i < 18) {
        section = 'Bridge';
      } else {
        section = 'Outro';
      }
      barsInCurrentSection = lastAutoSection === section ? barsInCurrentSection + 1 : 1;
      lastAutoSection = section;
    } else {
      // After at least one pinned/repeated hook
      if (lastAutoSection === 'Hook') {
        verseCount += 1;
      }
      if (total >= 14 && i >= total - 2) {
        section = 'Outro';
      } else if (verseCount >= 3 || (total >= 12 && i >= 10 && lastAutoSection !== 'Verse 2')) {
        section = 'Bridge';
      } else {
        section = 'Verse 2';
      }
      barsInCurrentSection = lastAutoSection === section ? barsInCurrentSection + 1 : 1;
      lastAutoSection = section;
    }

    assigned.push({ bar, index: i, section, isManual });
  }

  // Group contiguous bars sharing the same section label
  const segments: StructureSegment[] = [];
  for (const entry of assigned) {
    const prev = segments[segments.length - 1];
    if (prev && prev.section === entry.section) {
      prev.bars.push({ ...entry.bar, index: entry.index });
      if (entry.isManual) prev.isManual = true;
    } else {
      segments.push({
        section: entry.section,
        isManual: entry.isManual,
        startIndex: entry.index,
        bars: [{ ...entry.bar, index: entry.index }],
      });
    }
  }

  return segments;
}

/**
 * Returns a short, scannable label summary like "Verse 1 · Hook · Verse 2".
 */
export function summarizeStructure(bars: StructureInputBar[]): string {
  const segments = inferSongStructure(bars);
  if (!segments.length) return '';
  return segments.map((s) => s.section).join(' · ');
}

