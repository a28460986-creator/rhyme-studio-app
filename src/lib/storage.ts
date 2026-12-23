import { DELIVERY_STYLES } from '../../shared/types.ts';
import type { DeliveryStyle, PronunciationOverrides } from '../../shared/types.ts';
import { sanitizeOverrides } from '../../shared/phonetics.ts';
import { SONG_SECTION_CYCLE } from '../../shared/songPatterns.ts';
import type { SongSectionName } from '../../shared/songPatterns.ts';

const STORAGE_KEY = 'rhyme-studio-v1-0-9';
const LEGACY_KEYS = ['rhyme-studio-v2-5', 'rhyme-studio-v2-4', 'rhyme-studio-v2-3', 'rhyme-studio-v2-2', 'rhyme-studio-v2-1', 'rs2v2'];
const MAX_SAVED_SONGS = 100;

export interface OverheadBar {
  id: string;
  text: string;
  isHook?: boolean;
  section?: SongSectionName;
}

export interface SavedSong {
  id: string;
  title: string;
  bars: OverheadBar[];
  delivery: DeliveryStyle;
  updatedAt: number;
}

export interface PersistedStudio {
  draft: string;
  bars: OverheadBar[];
  activeSongId: string | null;
  activeSongTitle: string;
  delivery: DeliveryStyle;
  phraseLibrary: string[];
  pronunciationOverrides: PronunciationOverrides;
  savedSongs: SavedSong[];
}

export function makeBarId(): string {
  return `b_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeSongId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function deriveSongTitle(bars: OverheadBar[]): string {
  const hook = bars.find((b) => b.isHook)?.text;
  const source = (hook ?? bars[0]?.text ?? 'Untitled').trim();
  const words = source.split(/\s+/).filter(Boolean).slice(0, 6);
  const title = words.join(' ').replace(/[.,!?;:]+$/, '');
  return title || 'Untitled';
}

export const DEFAULT_STUDIO: PersistedStudio = {
  draft: '',
  bars: [],
  activeSongId: null,
  activeSongTitle: '',
  delivery: 'Natural',
  phraseLibrary: [],
  pronunciationOverrides: {},
  savedSongs: [],
};

function isValidSection(value: unknown): value is SongSectionName {
  return typeof value === 'string' && (SONG_SECTION_CYCLE as string[]).includes(value);
}

function normalizeBars(raw: unknown): OverheadBar[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const bar: OverheadBar = {
        id: typeof item.id === 'string' && item.id.trim() ? item.id : makeBarId(),
        text: typeof item.text === 'string' ? item.text.trim() : '',
        isHook: Boolean(item.isHook),
      };
      if (isValidSection(item.section)) {
        bar.section = item.section;
      }
      return bar;
    })
    .filter((b) => b.text.length > 0);
}

function normalizeSavedSongs(raw: unknown): SavedSong[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const bars = normalizeBars(item.bars);
      const delivery =
        typeof item.delivery === 'string' && (DELIVERY_STYLES as string[]).includes(item.delivery)
          ? (item.delivery as DeliveryStyle)
          : 'Natural';
      const title =
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 80)
          : deriveSongTitle(bars);
      const updatedAt =
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : Date.now();
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id : makeSongId(),
        title,
        bars,
        delivery,
        updatedAt,
      };
    })
    .filter((song) => song.bars.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SAVED_SONGS);
}

export function loadStudio(): PersistedStudio {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const oldKey of LEGACY_KEYS) {
        const candidate = localStorage.getItem(oldKey);
        if (candidate) {
          raw = candidate;
          break;
        }
      }
    }
    if (!raw) return DEFAULT_STUDIO;

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const delivery =
      typeof parsed.delivery === 'string' && (DELIVERY_STYLES as string[]).includes(parsed.delivery)
        ? (parsed.delivery as DeliveryStyle)
        : 'Natural';

    const bars = normalizeBars(parsed.bars);
    let draft = '';
    if (typeof parsed.draft === 'string') {
      draft = parsed.draft;
    } else if (typeof parsed.text === 'string' && !bars.length) {
      const lines = parsed.text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length > 1) {
        bars.push(...lines.slice(0, -1).map((t) => ({ id: makeBarId(), text: t })));
        draft = lines[lines.length - 1];
      } else {
        draft = lines[0] ?? '';
      }
    }

    const phraseLibrary = Array.isArray(parsed.phraseLibrary)
      ? parsed.phraseLibrary.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : Array.isArray(parsed.library)
        ? parsed.library.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];

    return {
      draft,
      bars,
      activeSongId: typeof parsed.activeSongId === 'string' ? parsed.activeSongId : null,
      activeSongTitle: typeof parsed.activeSongTitle === 'string' ? parsed.activeSongTitle : '',
      delivery,
      phraseLibrary,
      pronunciationOverrides: sanitizeOverrides(parsed.pronunciationOverrides ?? parsed.overrides),
      savedSongs: normalizeSavedSongs(parsed.savedSongs),
    };
  } catch {
    return DEFAULT_STUDIO;
  }
}

export function saveStudio(state: PersistedStudio): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...state,
        savedSongs: state.savedSongs.slice(0, MAX_SAVED_SONGS),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}
