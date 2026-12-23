import { useState } from 'react';
import { Check, Pencil, Plus, Repeat2, X } from 'lucide-react';
import { summarizeStructure } from '../../shared/songPatterns.ts';
import type { OverheadBar, SavedSong } from '../lib/storage.ts';

interface SavedSongsViewProps {
  songs: SavedSong[];
  activeSongId: string | null;
  hasUnsavedBars: boolean;
  onOpenSong: (song: SavedSong) => void;
  onPullBars: (bars: OverheadBar[], label: string) => void;
  onRenameSong: (id: string, title: string) => void;
  onDeleteSong: (id: string) => void;
  onSaveCurrentNow: () => void;
  onStartNew: () => void;
}

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function SavedSongsView({
  songs,
  activeSongId,
  hasUnsavedBars,
  onOpenSong,
  onPullBars,
  onRenameSong,
  onDeleteSong,
  onSaveCurrentNow,
  onStartNew,
}: SavedSongsViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const beginRename = (song: SavedSong) => {
    setEditingId(song.id);
    setDraftTitle(song.title);
  };

  const commitRename = (id: string) => {
    const clean = draftTitle.trim();
    if (clean) {
      onRenameSong(id, clean.slice(0, 80));
    }
    setEditingId(null);
    setDraftTitle('');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-6">
        <div className="max-w-xl">
          <h1 className="font-serif text-3xl font-normal tracking-tight text-ink">
            Saved songs
          </h1>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">
            Reopen any draft, or pull its hook or bars straight into the song you are writing now.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasUnsavedBars && (
            <button
              type="button"
              onClick={onSaveCurrentNow}
              className="h-9 px-3.5 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-line-strong whitespace-nowrap cursor-pointer"
            >
              Save current
            </button>
          )}
          <button
            type="button"
            onClick={onStartNew}
            className="h-9 px-3.5 rounded-lg bg-accent text-xs font-semibold text-[#08101c] hover:bg-accent-hover whitespace-nowrap cursor-pointer"
          >
            New song
          </button>
        </div>
      </div>

      {songs.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <p className="font-serif text-xl text-ink-muted">No saved songs yet</p>
          <p className="text-sm text-ink-subtle">
            Write a few bars and click <strong className="text-ink-muted font-medium">Save</strong> inside the writing box to keep them here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-line border-t border-line">
          {songs.map((song) => {
            const isActive = song.id === activeSongId;
            const hooks = song.bars.filter((b) => b.isHook);
            const structure = summarizeStructure(song.bars);
            const isEditing = editingId === song.id;

            return (
              <section key={song.id} className="py-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    {isEditing ? (
                      <form
                        className="flex items-center gap-2 max-w-sm"
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename(song.id);
                        }}
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          autoFocus
                          maxLength={80}
                          aria-label="Song title"
                          className="h-8 flex-1 rounded-lg bg-canvas border border-line-strong px-2.5 font-serif text-base text-ink focus:border-accent focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save title"
                          className="p-1.5 text-accent hover:text-accent-hover cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenSong(song)}
                          className="text-left font-serif text-xl text-ink hover:text-accent transition-colors truncate cursor-pointer"
                        >
                          {song.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => beginRename(song)}
                          aria-label={`Rename ${song.title}`}
                          title="Rename"
                          className="p-1 text-ink-subtle hover:text-ink shrink-0 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isActive && (
                          <span className="text-[11px] text-accent shrink-0">open</span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-subtle tabular-nums">
                      <span>{song.bars.length} {song.bars.length === 1 ? 'bar' : 'bars'}</span>
                      {structure && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-ink-muted">{structure}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{song.delivery}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(song.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenSong(song)}
                      className="h-8 px-3 rounded-lg bg-surface border border-line text-xs font-medium text-ink hover:border-accent whitespace-nowrap cursor-pointer"
                    >
                      Open
                    </button>
                    {hooks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onPullBars(hooks, `Pulled ${hooks.length === 1 ? 'hook' : `${hooks.length} hooks`} from “${song.title}”`)}
                        className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-surface border border-line text-xs text-multi hover:border-multi/60 whitespace-nowrap cursor-pointer"
                      >
                        <Repeat2 className="w-3.5 h-3.5" />
                        Bring hook
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPullBars(song.bars, `Pulled ${song.bars.length} bars from “${song.title}”`)}
                      className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-surface border border-line text-xs text-ink-muted hover:text-ink hover:border-line-strong whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Pull bars
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSong(song.id)}
                      aria-label={`Delete ${song.title}`}
                      title="Delete saved song"
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-ink-subtle hover:text-partial cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Quiet preview of opening lines */}
                <div className="space-y-0.5 pl-0.5">
                  {song.bars.slice(0, 3).map((b) => (
                    <div key={b.id} className="flex items-baseline gap-2 font-serif text-sm text-ink-muted">
                      <span className="truncate">{b.text}</span>
                      {b.isHook && (
                        <span className="font-sans text-[10px] text-multi shrink-0">hook</span>
                      )}
                    </div>
                  ))}
                  {song.bars.length > 3 && (
                    <div className="text-xs text-ink-subtle tabular-nums">
                      + {song.bars.length - 3} more {song.bars.length - 3 === 1 ? 'bar' : 'bars'}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
