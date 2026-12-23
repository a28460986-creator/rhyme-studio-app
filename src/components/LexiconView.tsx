import { useState } from 'react';
import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import type { PronounceResponse, PronunciationOverrides } from '../../shared/types.ts';
import { normalizeWord, validateArpabetSequence } from '../../shared/phonetics.ts';
import { lookupPronunciation } from '../lib/api.ts';
import { PhonemeTail } from './PhonemeTail.tsx';

interface LexiconViewProps {
  lexiconCount: number | null;
  seedCount: number;
  phraseLibrary: string[];
  overrides: PronunciationOverrides;
  initialOverrideWord?: string;
  onAddPhrase: (phrase: string) => void;
  onRemovePhrase: (phrase: string) => void;
  onUsePhraseInWorkspace: (phrase: string) => void;
  onSaveOverride: (word: string, phones: string[]) => void;
  onRemoveOverride: (word: string) => void;
}

export function LexiconView({
  lexiconCount,
  seedCount,
  phraseLibrary,
  overrides,
  initialOverrideWord = '',
  onAddPhrase,
  onRemovePhrase,
  onUsePhraseInWorkspace,
  onSaveOverride,
  onRemoveOverride,
}: LexiconViewProps) {
  const [lookupText, setLookupText] = useState('open road');
  const [lookupResult, setLookupResult] = useState<PronounceResponse | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const [overrideWord, setOverrideWord] = useState(initialOverrideWord);
  const [overridePhones, setOverridePhones] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null,
  );

  const [newPhrase, setNewPhrase] = useState('');

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = lookupText.trim();
    if (!trimmed) return;
    setIsLookingUp(true);
    setLookupError(null);
    try {
      const res = await lookupPronunciation({ text: trimmed, overrides });
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleSaveOverrideSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const word = normalizeWord(overrideWord);
    if (!word) {
      setOverrideStatus({ type: 'error', text: 'Enter a valid word to override.' });
      return;
    }
    const check = validateArpabetSequence(overridePhones);
    if (!check.valid) {
      setOverrideStatus({ type: 'error', text: check.error ?? 'Invalid ARPAbet sequence.' });
      return;
    }
    onSaveOverride(word, check.tokens);
    setOverrideStatus({ type: 'ok', text: `Saved override for "${word}".` });
    setOverrideWord('');
    setOverridePhones('');
  };

  const handleAddPhraseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPhrase.trim();
    if (!trimmed) return;
    onAddPhrase(trimmed);
    setNewPhrase('');
  };

  const overrideEntries = Object.entries(overrides).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-line pb-6">
        <div className="max-w-2xl">
          <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
            Lexicon &amp; overrides
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Inspect CMUdict pronunciations, define custom ARPAbet readings for slang or names, and grow your personal multiword phrase library.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-muted tabular-nums shrink-0">
          <span>{lexiconCount ? `${lexiconCount.toLocaleString()} words indexed` : 'Indexing lexicon…'}</span>
          <span aria-hidden="true">·</span>
          <span>{seedCount} starter phrases</span>
          <span aria-hidden="true">·</span>
          <span>{phraseLibrary.length} saved phrases</span>
        </div>
      </div>

      {/* Pronunciation Lookup */}
      <section className="bg-surface border border-line rounded-xl p-6">
        <h2 className="text-base font-semibold text-ink">Pronunciation lookup</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Check how any word or short phrase resolves in the server-side dictionary (your overrides take priority).
        </p>

        <form onSubmit={handleLookup} className="mt-4 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={lookupText}
            onChange={(e) => setLookupText(e.target.value)}
            placeholder="Enter a word or phrase…"
            className="flex-1 h-10 rounded-lg bg-canvas border border-line px-3.5 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLookingUp || !lookupText.trim()}
            className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-accent text-sm font-semibold text-[#08101c] hover:bg-accent-hover disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {isLookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Inspect
          </button>
        </form>

        {lookupError && <p className="mt-3 text-xs text-partial">{lookupError}</p>}

        {lookupResult && (
          <div className="mt-5 pt-5 border-t border-line space-y-4">
            {lookupResult.combined ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-ink-muted tabular-nums">
                  <span className="font-serif text-lg text-ink">{lookupResult.input}</span>
                  <span>{lookupResult.combined.syllables} syllables</span>
                  <span aria-hidden="true">·</span>
                  <span>stress {lookupResult.combined.stress}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lookupResult.combined.variantCount} {lookupResult.combined.variantCount === 1 ? 'variant' : 'variants'}</span>
                </div>
                <PhonemeTail
                  phonemes={lookupResult.combined.phonemes}
                  tail={lookupResult.combined.tail}
                  className="text-xs"
                />
              </div>
            ) : (
              <p className="text-xs text-partial">
                Missing pronunciations for: {lookupResult.missingWords.join(', ')}. Add an override below to include them.
              </p>
            )}

            <div className="divide-y divide-line">
              {lookupResult.words.map((w) => (
                <div key={w.word} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-medium text-ink">{w.word}</span>
                    <span className={w.source === 'override' ? 'text-accent' : w.found ? 'text-ink-subtle' : 'text-partial'}>
                      {w.source === 'override' ? 'custom override' : w.found ? 'CMUdict' : 'not found'}
                    </span>
                  </div>
                  <div className="font-mono text-ink-muted break-words">
                    {w.pronunciations.length > 0 ? (
                      w.pronunciations.map((p) => p.join(' ')).join('  /  ')
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideWord(w.word);
                          setOverrideStatus(null);
                        }}
                        className="font-sans text-accent hover:text-accent-hover underline underline-offset-4 cursor-pointer"
                      >
                        Add override for “{w.word}”
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Pronunciation Overrides */}
        <section className="bg-surface border border-line rounded-xl p-6">
          <h2 className="text-base font-semibold text-ink">Pronunciation overrides</h2>
          <p className="mt-1 text-xs text-ink-muted leading-relaxed">
            Provide ARPAbet phonemes separated by spaces, marking vowel stress with 0, 1, or 2 (for example: <span className="font-mono text-ink">N EH1 V ER0</span>).
          </p>

          <form onSubmit={handleSaveOverrideSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={overrideWord}
                onChange={(e) => setOverrideWord(e.target.value)}
                placeholder="Word"
                className="h-10 rounded-lg bg-canvas border border-line px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
              <input
                type="text"
                value={overridePhones}
                onChange={(e) => setOverridePhones(e.target.value)}
                placeholder="K AH1 M P AE2 R"
                className="sm:col-span-2 h-10 rounded-lg bg-canvas border border-line px-3 font-mono text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-surface-elevated border border-line text-xs font-medium text-ink hover:border-accent cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Save override
            </button>
          </form>

          {overrideStatus && (
            <p className={`mt-3 text-xs ${overrideStatus.type === 'ok' ? 'text-near' : 'text-partial'}`}>
              {overrideStatus.text}
            </p>
          )}

          <div className="mt-5 pt-4 border-t border-line divide-y divide-line">
            {overrideEntries.length === 0 ? (
              <p className="py-6 text-xs text-ink-subtle">No custom overrides saved in this browser yet.</p>
            ) : (
              overrideEntries.map(([word, phones]) => (
                <div key={word} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-ink">{word}</span>
                    <div className="font-mono text-xs text-ink-muted break-words">{phones.join(' ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveOverride(word)}
                    aria-label={`Remove override for ${word}`}
                    className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg bg-canvas border border-line text-ink-muted hover:text-partial cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Custom Phrase Library */}
        <section className="bg-surface border border-line rounded-xl p-6">
          <h2 className="text-base font-semibold text-ink">Custom phrase library</h2>
          <p className="mt-1 text-xs text-ink-muted leading-relaxed">
            Save multiword hooks, motifs, or recurring endings. Every phrase is checked automatically during rhyme matching.
          </p>

          <form onSubmit={handleAddPhraseSubmit} className="mt-4 flex gap-3">
            <input
              type="text"
              value={newPhrase}
              onChange={(e) => setNewPhrase(e.target.value)}
              placeholder="Add a phrase, e.g. neon highway…"
              className="flex-1 h-10 rounded-lg bg-canvas border border-line px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-w-0"
            />
            <button
              type="submit"
              className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg bg-surface-elevated border border-line text-xs font-medium text-ink hover:border-accent whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add phrase
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-line divide-y divide-line">
            {phraseLibrary.length === 0 ? (
              <p className="py-6 text-xs text-ink-subtle">No custom phrases saved yet. Saved phrases stay in your browser and export with JSON backups.</p>
            ) : (
              phraseLibrary.map((phrase) => (
                <div key={phrase} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm text-ink min-w-0 truncate">{phrase}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUsePhraseInWorkspace(phrase)}
                      className="text-xs text-accent hover:text-accent-hover cursor-pointer whitespace-nowrap"
                    >
                      Analyze
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemovePhrase(phrase)}
                      aria-label={`Remove ${phrase}`}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-canvas border border-line text-ink-muted hover:text-partial cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
