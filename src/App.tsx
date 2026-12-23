import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Palette,
  Play,
  Repeat2,
  Search,
  Shuffle,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchHealth,
  fetchNextBars,
  fetchPaint,
  fetchQuickRhymes,
  fetchRandomSpark,
  fetchRephrases,
} from './lib/api.ts';
import {
  deriveSongTitle,
  loadStudio,
  makeBarId,
  makeSongId,
  saveStudio,
} from './lib/storage.ts';
import type { OverheadBar, SavedSong } from './lib/storage.ts';
import { tokenizePhrase } from '../shared/phonetics.ts';
import {
  SONG_SECTION_CYCLE,
  inferSongStructure,
} from '../shared/songPatterns.ts';
import type { SongSectionName } from '../shared/songPatterns.ts';
import { APP_VERSION, DELIVERY_STYLES } from '../shared/types.ts';
import type {
  DeliveryStyle,
  HealthResponse,
  PaintResponse,
  PaintedSyllable,
  RephraseResponse,
  RhymeMatch,
  RhymesResponse,
  SuggestResponse,
  SuggestionRole,
} from '../shared/types.ts';
import { LexiconView } from './components/LexiconView.tsx';
import { ApiDocsView } from './components/ApiDocsView.tsx';
import { SavedSongsView } from './components/SavedSongsView.tsx';
import { PhonemeTail } from './components/PhonemeTail.tsx';
import { HeroSoundStrip, InlinePaintedLine } from './components/PaintedPhrase.tsx';

type ViewTab = 'write' | 'saved' | 'dictionary' | 'api';
type ResultMode = 'next' | 'rephrase';

const ROLE_LABELS: Record<SuggestionRole, string> = {
  story: 'Story',
  hook: 'Hook',
  repeat: 'Repeat',
  callback: 'Callback',
  bridge: 'Bridge',
};

function roleColor(role?: SuggestionRole): string {
  if (role === 'hook') return 'text-multi';
  if (role === 'repeat') return 'text-accent';
  if (role === 'callback') return 'text-near';
  if (role === 'bridge') return 'text-partial';
  return 'text-ink-muted';
}

function kindColor(kind: RhymeMatch['kind']): string {
  if (kind.includes('Multisyllabic')) return 'text-multi';
  if (kind === 'Exact') return 'text-exact';
  if (kind === 'Near / slant') return 'text-near';
  if (kind === 'Partial' || kind === 'Assonance') return 'text-partial';
  return 'text-unconfirmed';
}

function flyBarToOverhead(
  sourceEl: HTMLElement | null,
  targetEl: HTMLElement | null,
  label: string,
  onDone: () => void,
): void {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!sourceEl || !targetEl || prefersReduced || typeof Element.prototype.animate !== 'function') {
    onDone();
    return;
  }

  const firstRect = sourceEl.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();
  const destX = targetRect.left + 16;
  const destY = Math.max(76, targetRect.bottom - 34);

  const deltaX = destX - firstRect.left;
  const deltaY = destY - firstRect.top;

  const ghost = document.createElement('div');
  ghost.textContent = label;
  ghost.style.position = 'fixed';
  ghost.style.left = `${firstRect.left}px`;
  ghost.style.top = `${firstRect.top}px`;
  ghost.style.width = `${Math.min(firstRect.width, targetRect.width - 32)}px`;
  ghost.style.margin = '0';
  ghost.style.padding = '0';
  ghost.style.pointerEvents = 'none';
  ghost.style.zIndex = '60';
  ghost.style.fontFamily = 'var(--font-serif)';
  ghost.style.fontSize = '1.2rem';
  ghost.style.lineHeight = '1.35';
  ghost.style.color = '#eef2f6';
  ghost.style.transformOrigin = 'left center';
  ghost.style.willChange = 'transform, opacity';

  document.body.appendChild(ghost);

  const animation = ghost.animate(
    [
      { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
      { transform: `translate3d(${deltaX}px, ${deltaY}px, 0) scale(0.95)`, opacity: 0.9 },
    ],
    {
      duration: 380,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      fill: 'forwards',
    },
  );

  animation.onfinish = () => {
    ghost.remove();
    onDone();
  };
  animation.oncancel = () => {
    ghost.remove();
    onDone();
  };
}

export default function App() {
  const initialRef = useRef(loadStudio());
  const inputRef = useRef<HTMLInputElement>(null);
  const overheadRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const quickAbortRef = useRef<AbortController | null>(null);
  const paintAbortRef = useRef<AbortController | null>(null);
  const prevBarCountRef = useRef<number>(initialRef.current.bars.length);
  const lastFetchedKeyRef = useRef<string>('');
  const lastQuickPhraseRef = useRef<string>('');
  const suggestCacheRef = useRef<Map<string, SuggestResponse>>(new Map());

  const [activeTab, setActiveTab] = useState<ViewTab>('write');
  const [draft, setDraft] = useState(initialRef.current.draft);
  const [bars, setBars] = useState<OverheadBar[]>(initialRef.current.bars);
  const [activeSongId, setActiveSongId] = useState<string | null>(initialRef.current.activeSongId);
  const [activeSongTitle, setActiveSongTitle] = useState(initialRef.current.activeSongTitle);
  const [savedSongs, setSavedSongs] = useState<SavedSong[]>(initialRef.current.savedSongs);
  const [delivery, setDelivery] = useState<DeliveryStyle>(initialRef.current.delivery);
  const [phraseLibrary, setPhraseLibrary] = useState<string[]>(initialRef.current.phraseLibrary);
  const [overrides, setOverrides] = useState(initialRef.current.pronunciationOverrides);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [resultMode, setResultMode] = useState<ResultMode>('next');
  const [suggestions, setSuggestions] = useState<SuggestResponse | null>(null);
  const [quickRhymes, setQuickRhymes] = useState<RhymesResponse | null>(null);
  const [isQuickLoading, setIsQuickLoading] = useState(false);
  const [livePaint, setLivePaint] = useState<PaintResponse | null>(null);
  const [paintedBarsMap, setPaintedBarsMap] = useState<Record<string, PaintedSyllable[]>>({});
  const [paintEnabled, setPaintEnabled] = useState(true);
  const [activeVowel, setActiveVowel] = useState<string | null>(null);
  const [showLooser, setShowLooser] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [suggestionVersion, setSuggestionVersion] = useState(0);
  const [rephrases, setRephrases] = useState<RephraseResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showSounds, setShowSounds] = useState(false);
  const [overrideSeedWord, setOverrideSeedWord] = useState('');
  const [justSavedAt, setJustSavedAt] = useState<number | null>(null);
  const [overheadHasTopFade, setOverheadHasTopFade] = useState(false);
  const [editingBarId, setEditingBarId] = useState<string | null>(null);
  const [editingBarText, setEditingBarText] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const speakText = useCallback((content: string) => {
    const cleaned = content.trim();
    if (!cleaned || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.rate = 0.96;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      paintAbortRef.current?.abort();
    };
  }, []);

  // Keep overhead song bars + active anchor line painted by exact CMUdict vowel codes (~10ms)
  useEffect(() => {
    if (activeTab !== 'write' || !paintEnabled) return;
    const anchor = draft.trim() || bars[bars.length - 1]?.text || '';
    const uniqueBars = Array.from(new Set(bars.map((b) => b.text)));
    if (!anchor && uniqueBars.length === 0) {
      setLivePaint(null);
      return;
    }

    const timer = window.setTimeout(() => {
      paintAbortRef.current?.abort();
      const controller = new AbortController();
      paintAbortRef.current = controller;
      fetchPaint({ text: anchor, items: uniqueBars, overrides }, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setLivePaint(res);
          if (res.items) {
            const nextMap: Record<string, PaintedSyllable[]> = {};
            for (const entry of res.items) {
              nextMap[entry.text] = entry.painted;
            }
            setPaintedBarsMap(nextMap);
          }
        })
        .catch(() => {
          // Non-blocking background paint pass
        });
    }, 80);

    return () => window.clearTimeout(timer);
  }, [activeTab, paintEnabled, draft, bars, overrides]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 1800);
  }, []);

  const handleShuffleSpark = useCallback(async () => {
    try {
      const spark = await fetchRandomSpark();
      setDraft(spark.phrase);
      setActiveVowel(null);
      setLivePaint({
        version: spark.version,
        text: spark.phrase,
        syllables: spark.syllables,
        painted: spark.painted,
        soundMap: '',
        vowelFamilies: Array.from(new Set(spark.painted.filter((s) => s.stress >= 1).map((s) => s.vowelBase))),
        missingWords: [],
      });
      lastFetchedKeyRef.current = '';
      inputRef.current?.focus();
    } catch {
      showToast('Could not load a random spark');
    }
  }, [showToast]);

  useEffect(() => {
    fetchHealth()
      .then((h) => setHealth(h))
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    saveStudio({
      draft,
      bars,
      activeSongId,
      activeSongTitle,
      delivery,
      phraseLibrary,
      pronunciationOverrides: overrides,
      savedSongs,
    });
  }, [draft, bars, activeSongId, activeSongTitle, delivery, phraseLibrary, overrides, savedSongs]);

  const updateOverheadFade = useCallback(() => {
    const el = overheadRef.current;
    if (!el) return;
    setOverheadHasTopFade(el.scrollTop > 8);
  }, []);

  useEffect(() => {
    const el = overheadRef.current;
    if (!el) return;
    // Only auto-scroll to the bottom when a new bar is added (not when deleting or reordering)
    if (bars.length > prevBarCountRef.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
    prevBarCountRef.current = bars.length;
    const raf = window.requestAnimationFrame(updateOverheadFade);
    return () => window.cancelAnimationFrame(raf);
  }, [bars.length, updateOverheadFade]);

  const activeAnchorLine = useMemo(() => {
    const trimmedDraft = draft.trim();
    if (trimmedDraft) return trimmedDraft;
    return bars[bars.length - 1]?.text ?? '';
  }, [draft, bars]);

  const pinnedHooks = useMemo(
    () => bars.filter((b) => b.isHook).map((b) => b.text),
    [bars],
  );

  const allBarTexts = useMemo(() => bars.map((b) => b.text), [bars]);

  const structureSegments = useMemo(() => inferSongStructure(bars), [bars]);

  const buildContextKey = useCallback(
    (cleaned: string, effectiveAll: string[], effectiveHooks: string[]) =>
      `${cleaned.toLowerCase()}|${delivery}|${effectiveAll.join('¶')}|${effectiveHooks.join('¶')}`,
    [delivery],
  );

  const upsertSavedSong = useCallback(
    (nextBars: OverheadBar[], silent = false) => {
      if (!nextBars.length) return;
      const id = activeSongId ?? makeSongId();
      const title = activeSongTitle.trim() || deriveSongTitle(nextBars);
      const updated: SavedSong = {
        id,
        title,
        bars: nextBars.map((b) => ({ ...b })),
        delivery,
        updatedAt: Date.now(),
      };
      setSavedSongs((prev) => [updated, ...prev.filter((s) => s.id !== id)].slice(0, 100));
      setActiveSongId(id);
      setActiveSongTitle(title);
      setJustSavedAt(Date.now());
      if (!silent) {
        showToast(`Saved “${title}”`);
      }
    },
    [activeSongId, activeSongTitle, delivery, showToast],
  );

  const requestSuggestions = useCallback(
    async (
      line: string,
      mode: ResultMode = 'next',
      opts?: { barsOverride?: OverheadBar[]; force?: boolean },
    ) => {
      const cleaned = line.trim();
      if (!cleaned) return;

      const effectiveBars = opts?.barsOverride ?? bars;
      const effectiveAll = effectiveBars.map((b) => b.text);
      const effectiveHooks = effectiveBars.filter((b) => b.isHook).map((b) => b.text);
      const cacheKey = buildContextKey(cleaned, effectiveAll, effectiveHooks);

      if (mode === 'next' && !opts?.force) {
        const cached = suggestCacheRef.current.get(cacheKey);
        if (cached) {
          lastFetchedKeyRef.current = cacheKey;
          setResultMode('next');
          setRephrases(null);
          setErrorMessage(null);
          setIsLoading(false);
          setSuggestions(cached);
          setSuggestionVersion((v) => v + 1);
          return;
        }
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setResultMode(mode);
      setIsLoading(true);
      setErrorMessage(null);
      if (mode === 'rephrase') {
        setSuggestions(null);
      } else {
        setRephrases(null);
      }

      try {
        if (mode === 'rephrase') {
          const res = await fetchRephrases(
            {
              line: cleaned,
              delivery,
              allBars: effectiveAll,
              overrides,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          setRephrases(res);
          setSuggestionVersion((v) => v + 1);
        } else {
          const res = await fetchNextBars(
            {
              line: cleaned,
              delivery,
              allBars: effectiveAll,
              pinnedHooks: effectiveHooks,
              customPhrases: phraseLibrary,
              overrides,
            },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          lastFetchedKeyRef.current = cacheKey;
          // Bound session cache cleanly so repeated edits feel instant
          if (suggestCacheRef.current.size >= 40) {
            const firstKey = suggestCacheRef.current.keys().next().value;
            if (firstKey) suggestCacheRef.current.delete(firstKey);
          }
          suggestCacheRef.current.set(cacheKey, res);
          setSuggestions(res);
          setSuggestionVersion((v) => v + 1);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof Error && err.name === 'AbortError') return;
        setErrorMessage(err instanceof Error ? err.message : 'Could not load suggestions right now.');
      } finally {
        if (abortControllerRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [bars, buildContextKey, delivery, overrides, phraseLibrary],
  );

  // Stage 1: Fast background CMUdict sound check (160ms) while typing 1+ word
  useEffect(() => {
    if (activeTab !== 'write') return;
    const trimmed = draft.trim();
    const words = tokenizePhrase(trimmed);
    const tailPhrase = words.slice(-Math.min(2, words.length)).join(' ');
    if (!tailPhrase || tailPhrase.length < 3) {
      setQuickRhymes(null);
      setIsQuickLoading(false);
      lastQuickPhraseRef.current = '';
      return;
    }

    if (tailPhrase.toLowerCase() === lastQuickPhraseRef.current) return;

    const timer = window.setTimeout(() => {
      quickAbortRef.current?.abort();
      const controller = new AbortController();
      quickAbortRef.current = controller;
      setIsQuickLoading(true);
      fetchQuickRhymes({ phrase: tailPhrase, overrides }, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          lastQuickPhraseRef.current = tailPhrase.toLowerCase();
          setQuickRhymes(res);
        })
        .catch(() => {
          // Non-blocking background hint
        })
        .finally(() => {
          if (quickAbortRef.current === controller) {
            setIsQuickLoading(false);
          }
        });
    }, 100);

    return () => window.clearTimeout(timer);
  }, [draft, activeTab, overrides]);

  // Stage 2: Fast background aware ghostwriter pass (260ms) as you type 2+ words
  useEffect(() => {
    if (activeTab !== 'write') return;
    const trimmed = draft.trim();
    if (!trimmed || tokenizePhrase(trimmed).length < 2) {
      if (trimmed) setErrorMessage(null);
      return;
    }

    const key = buildContextKey(trimmed, allBarTexts, pinnedHooks);
    if (key === lastFetchedKeyRef.current) return;

    const timer = window.setTimeout(() => {
      void requestSuggestions(trimmed, 'next');
    }, 260);

    return () => window.clearTimeout(timer);
  }, [draft, delivery, activeTab, allBarTexts, pinnedHooks, buildContextKey, requestSuggestions]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      quickAbortRef.current?.abort();
    };
  }, []);

  /**
   * Commits one or more bars synchronously into the overhead stack and auto-saves
   * the song so the original typed line is never dropped if an animation finishes late.
   */
  const commitBarsNow = useCallback(
    (
      entries: Array<{ text: string; isHook?: boolean }>,
      sourceEl: HTMLElement | null,
      flyLabel: string,
      clearDraftAfter: boolean,
    ): OverheadBar[] => {
      const additions: OverheadBar[] = [];
      for (const entry of entries) {
        const cleaned = entry.text.trim();
        if (!cleaned) continue;
        additions.push({ id: makeBarId(), text: cleaned, isHook: Boolean(entry.isHook) });
      }
      if (!additions.length) return bars;

      const updatedBars = [...bars, ...additions];
      setBars(updatedBars);
      upsertSavedSong(updatedBars, true);

      if (clearDraftAfter) {
        setDraft('');
        setQuickRhymes(null);
        lastQuickPhraseRef.current = '';
      }

      // Cosmetic fly-up flourish (never delays saving!)
      if (sourceEl && flyLabel.trim()) {
        flyBarToOverhead(sourceEl, overheadRef.current, flyLabel.trim(), () => {});
      }

      inputRef.current?.focus();
      return updatedBars;
    },
    [bars, upsertSavedSong],
  );

  const handleTapSuggestion = (
    item: RhymeMatch,
    e: React.MouseEvent<HTMLButtonElement>,
  ) => {
    const sourceEl = e.currentTarget.querySelector<HTMLElement>('[data-fly-text]') ?? e.currentTarget;
    const markAsHook = item.role === 'hook';
    const typedOriginal = draft.trim();
    const lastBarText = bars[bars.length - 1]?.text.trim().toLowerCase() ?? '';

    // Preserve the user's original typed line ABOVE the suggestion they tapped!
    const entries: Array<{ text: string; isHook?: boolean }> = [];
    if (
      typedOriginal &&
      typedOriginal.toLowerCase() !== lastBarText &&
      typedOriginal.toLowerCase() !== item.phrase.trim().toLowerCase()
    ) {
      entries.push({ text: typedOriginal, isHook: false });
    }
    entries.push({ text: item.phrase, isHook: markAsHook });

    const updatedBars = commitBarsNow(entries, sourceEl, item.phrase, true);
    // Start reading the next aware suggestions immediately (0ms delay)
    void requestSuggestions(item.phrase, 'next', { barsOverride: updatedBars });
  };

  const handleSendDraftBar = () => {
    const cleaned = draft.trim();
    if (!cleaned) return;
    const updatedBars = commitBarsNow([{ text: cleaned }], inputRef.current, cleaned, true);
    showToast('Saved line');
    void requestSuggestions(cleaned, 'next', { barsOverride: updatedBars });
  };

  const handleToggleHook = (id: string) => {
    const next = bars.map((b) => (b.id === id ? { ...b, isHook: !b.isHook } : b));
    const toggled = next.find((b) => b.id === id);
    setBars(next);
    if (toggled?.isHook) {
      showToast('Pinned as hook');
    }
    if (activeSongId) {
      upsertSavedSong(next, true);
    }
    lastFetchedKeyRef.current = '';
  };

  const handleRemoveOverheadBar = (id: string) => {
    const next = bars.filter((b) => b.id !== id);
    setBars(next);
    if (editingBarId === id) {
      setEditingBarId(null);
      setEditingBarText('');
    }
    if (activeSongId) {
      if (next.length > 0) {
        upsertSavedSong(next, true);
      } else {
        setJustSavedAt(null);
      }
    }
    lastFetchedKeyRef.current = '';
  };

  const handleStartEditBar = (bar: OverheadBar) => {
    setEditingBarId(bar.id);
    setEditingBarText(bar.text);
  };

  const handleCommitEditBar = (id: string) => {
    const cleaned = editingBarText.trim();
    setEditingBarId(null);
    setEditingBarText('');
    if (!cleaned) {
      handleRemoveOverheadBar(id);
      return;
    }
    const existing = bars.find((b) => b.id === id);
    if (!existing || existing.text === cleaned) return;
    const next = bars.map((b) => (b.id === id ? { ...b, text: cleaned } : b));
    setBars(next);
    if (activeSongId) {
      upsertSavedSong(next, true);
    }
    lastFetchedKeyRef.current = '';
    showToast('Updated bar');
  };

  const handleCancelEditBar = () => {
    setEditingBarId(null);
    setEditingBarText('');
  };

  const handleMoveBar = (id: string, delta: -1 | 1) => {
    const idx = bars.findIndex((b) => b.id === id);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= bars.length) return;
    const next = [...bars];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setBars(next);
    if (activeSongId) {
      upsertSavedSong(next, true);
    }
    lastFetchedKeyRef.current = '';
  };

  const handleCycleSection = (segmentBarIds: string[], current: SongSectionName) => {
    const idx = SONG_SECTION_CYCLE.indexOf(current);
    const nextSection = SONG_SECTION_CYCLE[(idx + 1) % SONG_SECTION_CYCLE.length];
    const idSet = new Set(segmentBarIds);
    const next = bars.map((b) => {
      if (!idSet.has(b.id)) return b;
      return {
        ...b,
        section: nextSection,
        isHook: nextSection === 'Hook' ? true : b.isHook && current === 'Hook' ? false : b.isHook,
      };
    });
    setBars(next);
    if (activeSongId) {
      upsertSavedSong(next, true);
    }
    lastFetchedKeyRef.current = '';
  };

  const handleSaveCurrentSong = useCallback(() => {
    const barsToSave = [...bars];
    if (draft.trim()) {
      barsToSave.push({ id: makeBarId(), text: draft.trim(), isHook: false });
      setBars(barsToSave);
      setDraft('');
    }
    if (!barsToSave.length) return;
    upsertSavedSong(barsToSave, false);
  }, [bars, draft, upsertSavedSong]);

  const handleOpenSavedSong = (song: SavedSong) => {
    setBars(song.bars.map((b) => ({ ...b })));
    setActiveSongId(song.id);
    setActiveSongTitle(song.title);
    setDelivery(song.delivery);
    setDraft('');
    setSuggestions(null);
    setRephrases(null);
    lastFetchedKeyRef.current = '';
    setActiveTab('write');
    showToast(`Opened “${song.title}”`);
  };

  const handlePullSavedBars = (incoming: OverheadBar[], label: string) => {
    const cloned = incoming.map((b) => ({
      ...b,
      id: makeBarId(),
    }));
    setBars((prev) => [...prev, ...cloned]);
    lastFetchedKeyRef.current = '';
    setActiveTab('write');
    showToast(label);
  };

  const handleRenameSavedSong = (id: string, title: string) => {
    setSavedSongs((prev) => prev.map((s) => (s.id === id ? { ...s, title, updatedAt: Date.now() } : s)));
    if (activeSongId === id) {
      setActiveSongTitle(title);
    }
  };

  const handleDeleteSavedSong = (id: string) => {
    setSavedSongs((prev) => prev.filter((s) => s.id !== id));
    if (activeSongId === id) {
      setActiveSongId(null);
      setActiveSongTitle('');
    }
    showToast('Removed saved song');
  };

  const handleStartNewSong = () => {
    setBars([]);
    setDraft('');
    setActiveSongId(null);
    setActiveSongTitle('');
    setSuggestions(null);
    setRephrases(null);
    lastFetchedKeyRef.current = '';
    setActiveTab('write');
    inputRef.current?.focus();
  };

  const handleApplyRephrase = (text: string) => {
    setDraft(text);
    setRephrases(null);
    setResultMode('next');
    lastFetchedKeyRef.current = '';
    inputRef.current?.focus();
    showToast('Updated bar');
  };

  const fullSongText = useMemo(() => {
    const blocks: string[] = [];
    if (structureSegments.length > 1) {
      for (const seg of structureSegments) {
        blocks.push(`[${seg.section}]\n${seg.bars.map((b) => b.text).join('\n')}`);
      }
    } else if (bars.length > 0) {
      blocks.push(bars.map((b) => b.text).join('\n'));
    }
    if (draft.trim()) {
      blocks.push(draft.trim());
    }
    return blocks.join('\n\n');
  }, [structureSegments, bars, draft]);

  const handleCopyText = (content: string, label = 'Copied') => {
    if (!content.trim()) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(content).then(
        () => showToast(label),
        () => showToast('Copy unavailable'),
      );
    } else {
      showToast('Copy unavailable');
    }
  };

  const handleSavePhrase = (phrase: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    setPhraseLibrary((prev) => {
      if (prev.some((p) => p.toLowerCase() === clean.toLowerCase())) return prev;
      showToast(`Saved "${clean}"`);
      return [...prev, clean];
    });
  };

  const handleRemovePhrase = (phrase: string) => {
    setPhraseLibrary((prev) => prev.filter((p) => p !== phrase));
  };

  const handleSaveOverride = (word: string, phones: string[]) => {
    setOverrides((prev) => ({ ...prev, [word]: phones }));
    lastFetchedKeyRef.current = '';
    showToast(`Saved override for "${word}"`);
  };

  const handleRemoveOverride = (word: string) => {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[word];
      return next;
    });
    lastFetchedKeyRef.current = '';
  };

  const handleQuickOverride = (word: string) => {
    setOverrideSeedWord(word);
    setActiveTab('dictionary');
  };

  const handleUsePhrase = (phrase: string) => {
    setDraft(phrase);
    setActiveTab('write');
  };

  const navItems: Array<{ id: ViewTab; label: string }> = [
    { id: 'write', label: 'Write' },
    { id: 'saved', label: savedSongs.length > 0 ? `Saved (${savedSongs.length})` : 'Saved' },
    { id: 'dictionary', label: 'Dictionary' },
    { id: 'api', label: 'API Docs' },
  ];

  const arc = suggestions?.arc;
  const heroPainted =
    livePaint && livePaint.painted.length > 0 && livePaint.text.toLowerCase() === activeAnchorLine.toLowerCase()
      ? livePaint.painted
      : suggestions?.painted && suggestions.line.toLowerCase() === activeAnchorLine.toLowerCase()
        ? suggestions.painted
        : [];
  const activeEchoFamilies = useMemo(
    () =>
      Array.from(
        new Set(heroPainted.filter((s) => s.found && s.stress >= 1).map((s) => s.vowelBase)),
      ),
    [heroPainted],
  );

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Studio top bar */}
      <header className="sticky top-0 z-30 bg-canvas/92 backdrop-blur-md border-b border-line/70">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('write')}
            className="inline-flex items-center gap-1.5 font-sans text-base sm:text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Rhyme</span>
            <span className="px-2 py-0.5 rounded-md bg-accent text-[#08101c] font-bold">
              Studio
            </span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar min-w-0"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 cursor-pointer ${
                    active
                      ? 'text-ink border-accent'
                      : 'text-ink-muted border-transparent hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'write' && (
              <button
                type="button"
                onClick={() => {
                  setPaintEnabled((v) => !v);
                  setActiveVowel(null);
                }}
                aria-pressed={paintEnabled}
                title={paintEnabled ? 'Hide vowel sound painting' : 'Paint vowel sounds across every line'}
                className={`h-9 px-2.5 sm:px-3 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  paintEnabled
                    ? 'bg-surface-elevated border-accent/60 text-accent'
                    : 'bg-surface border-line text-ink-muted hover:text-ink'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Paint</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopyText(fullSongText, 'Copied bars')}
              disabled={!fullSongText}
              className="h-9 px-3 sm:px-4 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-line-strong disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Copy{bars.length > 0 ? ` (${bars.length})` : ''}
            </button>
          </div>
        </div>
      </header>

      {/* Main Canvas */}
      <main className="flex-1 w-full flex flex-col px-5 sm:px-8">
        {activeTab === 'write' && (
          <div className="flex-1 max-w-[680px] w-full mx-auto flex flex-col justify-start pb-12">
            {/* Overhead Song Maker — crisp scrollable stack that fades softly only when older bars scroll up */}
            <div
              ref={overheadRef}
              onScroll={updateOverheadFade}
              aria-label="Song builder stack"
              className={`overhead-scroll overflow-y-auto scroll-pt-8 pt-6 pb-4 transition-[height] duration-200 ${
                bars.length === 0
                  ? 'h-[16vh] min-h-[84px] max-h-[140px]'
                  : 'h-[34vh] min-h-[180px] max-h-[340px]'
              } ${overheadHasTopFade ? 'overhead-fade-active' : ''}`}
            >
              <div className="min-h-full flex flex-col justify-end space-y-4">
                {structureSegments.map((segment) => {
                  const showHeader = bars.length >= 2 || segment.isManual || segment.bars.some((b) => b.isHook);
                  const segBarIds = segment.bars.map((b) => b.id);
                  return (
                    <div key={`${segment.section}-${segment.startIndex}`} className="space-y-1.5">
                      {showHeader && (
                        <button
                          type="button"
                          onClick={() => handleCycleSection(segBarIds, segment.section)}
                          title="Click to change section label"
                          className={`block px-2 text-[11px] font-medium tracking-[0.04em] cursor-pointer transition-colors ${
                            segment.section === 'Hook'
                              ? 'text-multi/90 hover:text-multi'
                              : segment.section === 'Pre-Hook'
                                ? 'text-accent/80 hover:text-accent'
                                : 'text-ink-subtle hover:text-ink-muted'
                          }`}
                        >
                          {segment.section}
                        </button>
                      )}

                      <div className="space-y-1">
                        {segment.bars.map((bar) => {
                          const isNewest = bar.index === bars.length - 1;
                          const isEditing = editingBarId === bar.id;
                          return (
                            <div
                              key={bar.id}
                              className={`group flex items-center justify-between gap-2 px-2 py-0.5 rounded-lg hover:bg-surface/45 transition-colors ${
                                isNewest && !isEditing ? 'animate-settle-bar' : ''
                              }`}
                            >
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editingBarText}
                                  onChange={(e) => setEditingBarText(e.target.value)}
                                  onBlur={() => handleCommitEditBar(bar.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleCommitEditBar(bar.id);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      handleCancelEditBar();
                                    }
                                  }}
                                  autoFocus
                                  aria-label={`Edit bar ${bar.index + 1}`}
                                  className="flex-1 min-w-0 bg-surface border border-accent/70 rounded-md px-2 py-0.5 font-serif text-lg sm:text-xl text-ink focus:outline-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditBar(bar)}
                                  title="Click to edit this bar in place"
                                  className="text-left leading-snug cursor-pointer min-w-0 flex-1"
                                >
                                  {paintEnabled && paintedBarsMap[bar.text]?.length ? (
                                    <InlinePaintedLine
                                      painted={paintedBarsMap[bar.text]}
                                      activeVowel={activeVowel}
                                      highlightVowels={activeEchoFamilies}
                                      className={bar.isHook ? 'text-lg sm:text-xl font-medium' : 'text-base sm:text-lg'}
                                    />
                                  ) : (
                                    <span
                                      className={`font-serif text-lg sm:text-xl transition-colors ${
                                        bar.isHook ? 'text-ink font-medium' : 'text-ink/85 hover:text-ink'
                                      }`}
                                    >
                                      {bar.text}
                                    </span>
                                  )}
                                </button>
                              )}

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => speakText(bar.text)}
                                  aria-label={`Listen to bar ${bar.index + 1}`}
                                  title="Hear how this bar sounds"
                                  className="p-1 rounded opacity-0 group-hover:opacity-80 focus:opacity-100 hover:!opacity-100 text-ink-subtle hover:text-accent cursor-pointer"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                </button>
                                {bars.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleMoveBar(bar.id, -1)}
                                      disabled={bar.index === 0}
                                      aria-label={`Move bar ${bar.index + 1} up`}
                                      title="Move up"
                                      className="p-1 rounded opacity-0 group-hover:opacity-75 focus:opacity-100 hover:!opacity-100 text-ink-subtle hover:text-ink disabled:hidden cursor-pointer"
                                    >
                                      <ChevronUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleMoveBar(bar.id, 1)}
                                      disabled={bar.index === bars.length - 1}
                                      aria-label={`Move bar ${bar.index + 1} down`}
                                      title="Move down"
                                      className="p-1 rounded opacity-0 group-hover:opacity-75 focus:opacity-100 hover:!opacity-100 text-ink-subtle hover:text-ink disabled:hidden cursor-pointer"
                                    >
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleToggleHook(bar.id)}
                                  aria-label={bar.isHook ? 'Unpin hook' : 'Pin as hook to repeat'}
                                  title={bar.isHook ? 'Unpin hook' : 'Pin as hook so ghostwriter repeats it'}
                                  className={`p-1 rounded cursor-pointer transition-opacity ${
                                    bar.isHook
                                      ? 'text-multi opacity-90 hover:opacity-100'
                                      : 'opacity-25 group-hover:opacity-100 focus:opacity-100 text-ink-subtle hover:text-multi'
                                  }`}
                                >
                                  <Repeat2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveOverheadBar(bar.id)}
                                  aria-label={`Remove line ${bar.index + 1}`}
                                  title="Remove bar"
                                  className="p-1 rounded opacity-50 group-hover:opacity-100 focus:opacity-100 text-ink-subtle hover:text-partial hover:opacity-100 transition-opacity cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Single Centered Studio Composer Box */}
            <div className="rounded-2xl bg-surface border border-line focus-within:border-line-strong transition-colors shadow-[0_10px_40px_rgba(0,0,0,0.34)]">
              <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center gap-3">
                <Search className="w-4 h-4 text-ink-subtle shrink-0" />
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendDraftBar();
                    }
                  }}
                  placeholder={
                    bars.length === 0
                      ? 'Say one bar — watch every vowel sound light up…'
                      : 'Keep the message moving, or tap a painted bar below…'
                  }
                  aria-label="Write your bar"
                  className="flex-1 min-w-0 bg-transparent font-serif text-lg sm:text-2xl text-ink placeholder:text-ink-subtle focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleShuffleSpark()}
                  title="Jump to a random starter phrase"
                  aria-label="Random starter phrase"
                  className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas/70 shrink-0 cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 sm:px-5 py-2.5 border-t border-line/80 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Spoken feel"
                    value={delivery}
                    onChange={(e) => {
                      const next = e.target.value as DeliveryStyle;
                      setDelivery(next);
                      lastFetchedKeyRef.current = '';
                    }}
                    className="h-8 rounded-lg bg-canvas border border-line px-2.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                  >
                    {DELIVERY_STYLES.map((style) => (
                      <option key={style} value={style}>
                        {style}
                      </option>
                    ))}
                  </select>

                  {bars.length > 0 && (
                    <button
                      type="button"
                      onClick={() => speakText(bars.map((b) => b.text).join('. '))}
                      title="Listen to the whole song so far"
                      className={`inline-flex items-center gap-1 text-xs cursor-pointer ${
                        isSpeaking ? 'text-accent' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Play</span>
                    </button>
                  )}

                  {(bars.length > 0 || draft.trim().length > 0) && (
                    <button
                      type="button"
                      onClick={handleSaveCurrentSong}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {justSavedAt && !draft.trim() ? 'Saved' : 'Save'}
                    </button>
                  )}

                  {bars.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setBars([]);
                        setActiveSongId(null);
                        setActiveSongTitle('');
                        setSuggestions(null);
                        setRephrases(null);
                        setQuickRhymes(null);
                        setLivePaint(null);
                        setPaintedBarsMap({});
                        setActiveVowel(null);
                        setJustSavedAt(null);
                        lastFetchedKeyRef.current = '';
                        inputRef.current?.focus();
                      }}
                      className="text-xs text-ink-subtle hover:text-ink cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void requestSuggestions(activeAnchorLine, 'rephrase')}
                    disabled={isLoading || !activeAnchorLine}
                    className="h-8 px-3 rounded-lg bg-canvas border border-line text-xs font-medium text-ink hover:border-line-strong disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    Rephrase
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (draft.trim()) {
                        handleSendDraftBar();
                      } else if (activeAnchorLine) {
                        void requestSuggestions(activeAnchorLine, 'next', { force: true });
                      }
                    }}
                    disabled={!activeAnchorLine}
                    className="h-8 px-3.5 rounded-lg bg-accent text-xs font-semibold text-[#08101c] hover:bg-accent-hover disabled:opacity-40 whitespace-nowrap cursor-pointer"
                  >
                    {draft.trim() ? 'Save & next' : 'Next bar'}
                  </button>
                </div>
              </div>
            </div>

            {/* Live Syllable Sound Painter Hero Strip — paints every syllable of your message */}
            {paintEnabled && heroPainted.length > 0 && (
              <div className="mt-5 px-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => speakText(activeAnchorLine)}
                      title="Listen to this line"
                      className="h-6 w-6 rounded-full bg-surface border border-line inline-flex items-center justify-center text-ink hover:border-accent hover:text-accent cursor-pointer"
                    >
                      <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                    </button>
                    <span>
                      <strong className="text-ink font-medium">{heroPainted.length}</strong>{' '}
                      {heroPainted.length === 1 ? 'syllable' : 'syllables'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeEchoFamilies.length} vowel {activeEchoFamilies.length === 1 ? 'sound' : 'sounds'}
                    </span>
                    {activeVowel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => setActiveVowel(null)}
                          className="text-accent hover:underline cursor-pointer"
                        >
                          Clear focus ({activeVowel})
                        </button>
                      </>
                    )}
                  </div>
                  <span className="text-[11px] text-ink-subtle">
                    Tap a tile to spotlight matching sounds
                  </span>
                </div>

                <HeroSoundStrip
                  painted={heroPainted}
                  activeVowel={activeVowel}
                  onSelectVowel={setActiveVowel}
                />
              </div>
            )}

            {/* Empty-state calm spark hint */}
            {!activeAnchorLine && !isLoading && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => void handleShuffleSpark()}
                  className="inline-flex items-center gap-2 text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Jump to a random rhyme starter
                </button>
              </div>
            )}

            {/* Live Background Reader & Floating Painted Suggestions */}
            <div className="mt-5 min-h-[240px] px-1 space-y-2">
              {/* Instant plain-English live reading strip while typing */}
              {(isLoading || isQuickLoading) && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted tabular-nums">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent shrink-0" />
                  <span className="truncate">
                    {isLoading && resultMode === 'rephrase'
                      ? 'Finding cleaner ways to say that…'
                      : isLoading
                        ? quickRhymes?.palette && quickRhymes.palette.exact.length > 0
                          ? `Listening to “${quickRhymes.query.phrase}” · rhymes: ${quickRhymes.palette.exact.slice(0, 4).join(', ')} — matching internal sound…`
                          : 'Listening to the whole message and song story…'
                        : 'Checking sounds as you type…'}
                  </span>
                </div>
              )}

              {!isLoading && errorMessage && (
                <p className="animate-float-up text-xs text-partial py-2">{errorMessage}</p>
              )}

              {resultMode === 'next' && suggestions && (
                <div
                  key={`next-${suggestionVersion}`}
                  className={`space-y-1 transition-opacity duration-200 ${
                    isLoading ? 'opacity-55' : 'opacity-100'
                  }`}
                >
                  {/* Single quiet song-arc + rhyme-scheme status line */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-2 text-xs text-ink-subtle tabular-nums">
                    <div className="min-w-0 truncate">
                      {arc ? (
                        <>
                          <span className="text-ink-muted">{arc.phaseLabel}</span>
                          {arc.rhymeScheme && arc.rhymeScheme !== '—' && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono">{arc.rhymeScheme}</span>
                              <span aria-hidden="true"> → </span>
                              <span className="font-mono text-ink-muted">{arc.nextRhymeLetter}</span>
                            </>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>~{arc.avgSyllables} syl</span>
                          {arc.repeatedMotifs.length > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>motifs: {arc.repeatedMotifs.slice(0, 3).join(', ')}</span>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          Rhyming with <span className="text-ink-muted">“{suggestions.endingPhrase}”</span>
                        </>
                      )}
                    </div>

                    {suggestions.phonemes && (
                      <button
                        type="button"
                        onClick={() => setShowSounds((v) => !v)}
                        className="shrink-0 hover:text-ink cursor-pointer"
                      >
                        {showSounds ? 'Hide sounds' : 'Sounds'}
                      </button>
                    )}
                  </div>

                  {/* Hidden-until-toggled CMUdict phoneme tail + exact/slant/vowel rhyme palette */}
                  {showSounds && (
                    <div className="pb-3 space-y-1.5 text-xs border-b border-line/60 mb-1">
                      {suggestions.phonemes && (
                        <PhonemeTail
                          phonemes={suggestions.phonemes}
                          tail={suggestions.tail}
                          className="text-xs block"
                        />
                      )}
                      {arc?.rhymePalette && (
                        <div className="space-y-0.5 text-[11px] text-ink-subtle">
                          {arc.rhymePalette.exact.length > 0 && (
                            <div>
                              <span className="text-exact">Exact:</span>{' '}
                              {arc.rhymePalette.exact.join(', ')}
                            </div>
                          )}
                          {arc.rhymePalette.slant.length > 0 && (
                            <div>
                              <span className="text-near">Slant:</span>{' '}
                              {arc.rhymePalette.slant.join(', ')}
                            </div>
                          )}
                          {arc.rhymePalette.assonance.length > 0 && (
                            <div>
                              <span className="text-partial">Vowel:</span>{' '}
                              {arc.rhymePalette.assonance.join(', ')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {suggestions.missingWords.length > 0 && (
                    <div className="pb-2 text-xs flex flex-wrap gap-2">
                      <span className="text-partial">Unknown word:</span>
                      {suggestions.missingWords.map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => handleQuickOverride(w)}
                          className="text-accent hover:underline cursor-pointer"
                        >
                          Override “{w}”
                        </button>
                      ))}
                    </div>
                  )}

                  {suggestions.note && (
                    <p className="text-xs text-ink-subtle pb-2">{suggestions.note}</p>
                  )}

                  <div className="space-y-1">
                    {suggestions.bars.map((item, idx) => (
                      <div
                        key={`${suggestionVersion}-${item.phrase}`}
                        style={{ animationDelay: `${idx * 40}ms` }}
                        className="animate-float-up flex items-start gap-2 py-2.5 px-2.5 -mx-2.5 rounded-xl hover:bg-surface/80 transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => speakText(item.phrase)}
                          aria-label={`Listen to: ${item.phrase}`}
                          title="Hear how this bar sounds"
                          className="mt-1.5 h-6 w-6 rounded-full bg-surface border border-line/80 inline-flex items-center justify-center text-ink-muted hover:text-accent hover:border-accent shrink-0 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleTapSuggestion(item, e)}
                          className="flex-1 min-w-0 text-left active:scale-[0.995] cursor-pointer"
                        >
                          <div data-fly-text className="leading-snug">
                            {paintEnabled && item.painted && item.painted.length > 0 ? (
                              <InlinePaintedLine
                                painted={item.painted}
                                activeVowel={activeVowel}
                                highlightVowels={item.echoOverlap ?? activeEchoFamilies}
                                className="text-[17px] sm:text-[18px]"
                              />
                            ) : (
                              <span className="font-serif text-lg sm:text-[19px] text-ink group-hover:text-accent">
                                {item.phrase}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-subtle tabular-nums">
                            {item.role && (
                              <>
                                <span className={`font-medium ${roleColor(item.role)}`}>
                                  {ROLE_LABELS[item.role]}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {item.why && (
                              <>
                                <span>{item.why}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            {typeof item.echoCount === 'number' && item.echoCount > 0 && (
                              <>
                                <span className="text-near">
                                  {item.echoCount} {item.echoCount === 1 ? 'echo' : 'echoes'}
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span className={kindColor(item.kind)}>{item.kind}</span>
                            {item.verified && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{item.syllables} syl</span>
                              </>
                            )}
                          </div>
                          {showSounds && item.verified && (
                            <div className="mt-1 text-[11px]">
                              <PhonemeTail phonemes={item.phonemes} tail={item.tail} />
                            </div>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Show looser rhymes / word-bank toggle inspired by the studio reference */}
                  {arc?.rhymePalette && (
                    <div className="pt-3 border-t border-line/50 mt-3 space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowLooser((v) => !v)}
                        className="text-xs text-ink-muted hover:text-ink underline underline-offset-4 cursor-pointer"
                      >
                        {showLooser ? 'Hide looser rhymes' : 'Show looser rhymes & word bank'}
                      </button>

                      {showLooser && (
                        <div className="space-y-1.5 text-xs pt-1">
                          {arc.rhymePalette.exact.length > 0 && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-exact font-medium">Exact:</span>
                              {arc.rhymePalette.exact.map((w) => (
                                <button
                                  key={`ex-${w}`}
                                  type="button"
                                  onClick={() => {
                                    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${w}` : w));
                                    inputRef.current?.focus();
                                  }}
                                  className="text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  {w}
                                </button>
                              ))}
                            </div>
                          )}
                          {arc.rhymePalette.slant.length > 0 && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-near font-medium">Slant:</span>
                              {arc.rhymePalette.slant.map((w) => (
                                <button
                                  key={`sl-${w}`}
                                  type="button"
                                  onClick={() => {
                                    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${w}` : w));
                                    inputRef.current?.focus();
                                  }}
                                  className="text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  {w}
                                </button>
                              ))}
                            </div>
                          )}
                          {arc.rhymePalette.assonance.length > 0 && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-partial font-medium">Vowel echoes:</span>
                              {arc.rhymePalette.assonance.map((w) => (
                                <button
                                  key={`as-${w}`}
                                  type="button"
                                  onClick={() => {
                                    setDraft((prev) => (prev.trim() ? `${prev.trim()} ${w}` : w));
                                    inputRef.current?.focus();
                                  }}
                                  className="text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  {w}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {!isLoading && resultMode === 'rephrase' && rephrases && (
                <div key={`rephrase-${suggestionVersion}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-4 pb-2 text-xs text-ink-subtle tabular-nums">
                    <span>Tap to swap into your box</span>
                    {rephrases.originalSyllables !== null && (
                      <span>Original: {rephrases.originalSyllables} syl</span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {rephrases.options.map((opt, idx) => (
                      <div
                        key={`${suggestionVersion}-${opt.text}`}
                        style={{ animationDelay: `${idx * 40}ms` }}
                        className="animate-float-up flex items-start gap-2 py-2.5 px-2.5 -mx-2.5 rounded-xl hover:bg-surface/80 transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => speakText(opt.text)}
                          aria-label={`Listen to: ${opt.text}`}
                          className="mt-1.5 h-6 w-6 rounded-full bg-surface border border-line/80 inline-flex items-center justify-center text-ink-muted hover:text-accent hover:border-accent shrink-0 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyRephrase(opt.text)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          {paintEnabled && opt.painted && opt.painted.length > 0 ? (
                            <InlinePaintedLine
                              painted={opt.painted}
                              activeVowel={activeVowel}
                              highlightVowels={activeEchoFamilies}
                              className="text-[17px] sm:text-[18px]"
                            />
                          ) : (
                            <div className="font-serif text-lg sm:text-[19px] text-ink group-hover:text-accent leading-snug">
                              {opt.text}
                            </div>
                          )}
                          <div className="mt-1 flex items-center gap-2 text-xs text-ink-subtle tabular-nums">
                            <span>{opt.note}</span>
                            {typeof opt.echoCount === 'number' && opt.echoCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-near">{opt.echoCount} echoes</span>
                              </>
                            )}
                            {opt.syllables !== null && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{opt.syllables} syl</span>
                              </>
                            )}
                          </div>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'saved' && (
          <div className="max-w-[1040px] w-full mx-auto py-10">
            <SavedSongsView
              songs={savedSongs}
              activeSongId={activeSongId}
              hasUnsavedBars={bars.length > 0 || draft.trim().length > 0}
              onOpenSong={handleOpenSavedSong}
              onPullBars={handlePullSavedBars}
              onRenameSong={handleRenameSavedSong}
              onDeleteSong={handleDeleteSavedSong}
              onSaveCurrentNow={handleSaveCurrentSong}
              onStartNew={handleStartNewSong}
            />
          </div>
        )}

        {activeTab === 'dictionary' && (
          <div className="max-w-[1040px] w-full mx-auto py-10">
            <LexiconView
              key={overrideSeedWord || 'dictionary'}
              lexiconCount={health?.lexicon.entries ?? null}
              seedCount={health?.lexicon.seedPhrases ?? 129}
              phraseLibrary={phraseLibrary}
              overrides={overrides}
              initialOverrideWord={overrideSeedWord}
              onAddPhrase={handleSavePhrase}
              onRemovePhrase={handleRemovePhrase}
              onUsePhraseInWorkspace={handleUsePhrase}
              onSaveOverride={handleSaveOverride}
              onRemoveOverride={handleRemoveOverride}
            />
          </div>
        )}

        {activeTab === 'api' && (
          <div className="max-w-[1040px] w-full mx-auto py-10">
            <ApiDocsView health={health} onCopy={handleCopyText} />
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-line/70 mt-auto">
        <div className="max-w-[1040px] mx-auto px-5 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle tabular-nums">
          <span>
            Rhyme Studio v{health?.version ?? APP_VERSION}
            {health
              ? ` · ${health.lexicon.entries.toLocaleString()} words · ${health.lexicon.slantTailBuckets.toLocaleString()} slant families`
              : ''}
          </span>
          <button
            type="button"
            onClick={() => setActiveTab('api')}
            className="text-ink-muted hover:text-ink underline-offset-4 hover:underline cursor-pointer"
          >
            API reference
          </button>
        </div>
      </footer>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 rounded-lg bg-surface-elevated border border-line-strong px-4 py-2 text-xs font-medium text-ink shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
