import type { PaintedSyllable } from '../../shared/types.ts';
import { getVowelTone } from '../lib/vowelColors.ts';

interface HeroSoundStripProps {
  painted: PaintedSyllable[];
  activeVowel: string | null;
  onSelectVowel: (vowelBase: string | null) => void;
}

/**
 * Bold syllable-by-syllable sound breakdown strip showing each syllable chunk,
 * its exact ARPAbet vowel tag (AE1, EY1, ER0), and numbered beat index underneath.
 * Clicking any tile spotlights every matching vowel sound across the entire song.
 */
export function HeroSoundStrip({
  painted,
  activeVowel,
  onSelectVowel,
}: HeroSoundStripProps) {
  if (!painted.length) return null;

  // Group syllables by word so multi-syllable words sit fused together smoothly
  const wordGroups: PaintedSyllable[][] = [];
  let current: PaintedSyllable[] = [];
  for (const s of painted) {
    current.push(s);
    if (s.wordEnd) {
      wordGroups.push(current);
      current = [];
    }
  }
  if (current.length) wordGroups.push(current);

  return (
    <div
      aria-label="Syllable sound breakdown"
      className="flex flex-wrap items-start gap-x-2.5 gap-y-3 py-1"
    >
      {wordGroups.map((group, gIdx) => (
        <div key={`wg-${gIdx}`} className="inline-flex items-start">
          {group.map((syl, sIdx) => {
            const tone = getVowelTone(syl.vowelBase);
            const isActive = activeVowel === syl.vowelBase;
            const isDimmed = Boolean(activeVowel && !isActive);
            const isFirst = sIdx === 0;
            const isLast = sIdx === group.length - 1;
            const radiusClass =
              isFirst && isLast
                ? 'rounded-lg'
                : isFirst
                  ? 'rounded-l-lg'
                  : isLast
                    ? 'rounded-r-lg'
                    : 'rounded-none';

            return (
              <button
                key={`hs-${syl.index}`}
                type="button"
                onClick={() => onSelectVowel(isActive ? null : syl.vowelBase)}
                title={`${syl.text} · ${syl.vowel} (${tone.label}) — click to spotlight matching sounds`}
                className={`group flex flex-col items-center cursor-pointer transition-opacity ${
                  isDimmed ? 'opacity-30 hover:opacity-75' : 'opacity-100'
                }`}
              >
                <div
                  className={`relative min-w-[44px] sm:min-w-[54px] px-3 pt-4 pb-2 border ${radiusClass} ${
                    isActive ? 'ring-2 ring-white/70 z-10' : ''
                  } ${!isFirst ? '-ml-px' : ''}`}
                  style={{
                    backgroundColor: syl.stress >= 1 ? tone.bgStrong : tone.bgSoft,
                    borderColor: tone.border,
                    color: tone.text,
                  }}
                >
                  <span className="absolute top-1 right-1.5 font-mono text-[9px] leading-none tracking-tight opacity-85">
                    {syl.vowel === '?' ? '—' : syl.vowel}
                  </span>
                  <span className="font-serif text-base sm:text-lg font-medium leading-none block text-center">
                    {syl.text}
                  </span>
                </div>

                <span
                  className="mt-1.5 h-4 w-4 rounded-full text-[9px] font-mono font-semibold flex items-center justify-center tabular-nums"
                  style={{
                    backgroundColor: isActive ? tone.dot : syl.stress >= 1 ? `${tone.dot}cc` : 'rgba(100,117,135,0.28)',
                    color: syl.stress >= 1 || isActive ? '#08101c' : '#8f9fb0',
                  }}
                >
                  {syl.index}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

interface InlinePaintedLineProps {
  painted: PaintedSyllable[];
  activeVowel?: string | null;
  highlightVowels?: string[];
  className?: string;
}

/**
 * Renders any bar or suggested phrase painted syllable-by-syllable by vowel family
 * so internal rhymes, assonance chains, and whole-message sound flow leap off the page.
 */
export function InlinePaintedLine({
  painted,
  activeVowel = null,
  highlightVowels,
  className = 'text-lg sm:text-[19px]',
}: InlinePaintedLineProps) {
  const highlightSet = highlightVowels && highlightVowels.length > 0 ? new Set(highlightVowels) : null;

  const wordGroups: PaintedSyllable[][] = [];
  let current: PaintedSyllable[] = [];
  for (const s of painted) {
    current.push(s);
    if (s.wordEnd) {
      wordGroups.push(current);
      current = [];
    }
  }
  if (current.length) wordGroups.push(current);

  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 font-serif leading-snug ${className}`}>
      {wordGroups.map((group, gIdx) => (
        <span key={`iw-${gIdx}`} className="inline-flex items-center">
          {group.map((syl, sIdx) => {
            const tone = getVowelTone(syl.vowelBase);
            const matchesActive = activeVowel === syl.vowelBase;
            const matchesEcho = highlightSet ? highlightSet.has(syl.vowelBase) && syl.stress >= 1 : false;
            const isDimmed = Boolean(activeVowel && !matchesActive);
            const isFirst = sIdx === 0;
            const isLast = sIdx === group.length - 1;
            const radiusClass =
              isFirst && isLast
                ? 'rounded-md'
                : isFirst
                  ? 'rounded-l-md'
                  : isLast
                    ? 'rounded-r-md'
                    : 'rounded-none';

            return (
              <span
                key={`is-${syl.index}`}
                title={`${syl.vowel} (${tone.label})`}
                className={`px-1 py-0.25 border leading-tight transition-opacity ${radiusClass} ${
                  !isFirst ? '-ml-px' : ''
                } ${isDimmed ? 'opacity-28' : 'opacity-100'} ${
                  matchesActive ? 'ring-1 ring-white/80 z-10' : ''
                }`}
                style={{
                  backgroundColor:
                    matchesActive || (syl.stress >= 1 && (matchesEcho || !highlightSet))
                      ? tone.bgSoft
                      : 'rgba(255,255,255,0.03)',
                  borderColor:
                    matchesActive || (matchesEcho && syl.stress >= 1)
                      ? tone.border
                      : syl.stress >= 1
                        ? 'rgba(255,255,255,0.08)'
                        : 'rgba(255,255,255,0.03)',
                  color: syl.stress >= 1 || matchesActive ? tone.text : '#a7b6c6',
                }}
              >
                {syl.text}
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}
