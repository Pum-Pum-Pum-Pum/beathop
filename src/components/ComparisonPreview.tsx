import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Download,
  Globe,
  Info,
  Lock,
  Play,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  CategorySelection,
  ComparisonPlan,
  PlaylistAccessibility,
  PlaylistConflictResolution,
  ScannedSourceLibrary,
  TransferCategory,
} from '../types/spotify';
import {
  buildMinimalBackupObject,
  exportMinimalBackupJson,
} from '../lib/backup/backupExporter';
import { isRealDataExportEnabled } from '../lib/storage/localPrefs';
import {
  hasUnresolvedPlaylistConflicts,
  updatePlaylistInPlan,
} from '../lib/transfer/conflictResolver';

interface ComparisonPreviewProps {
  plan: ComparisonPlan;
  scannedSource: ScannedSourceLibrary | null;
  selection: CategorySelection;
  disabled: boolean;
  missingWriteScopes?: string[];
  inlineError?: string | null;
  onToggleCategory: (cat: TransferCategory) => void;
  onUpdatePlan: (nextPlan: ComparisonPlan) => void;
  onRecompare: () => void;
  onGrantWriteScopes?: () => void;
  onStartTransfer: () => void;
}

const CATEGORY_LABELS: Record<TransferCategory, { title: string; note: string }> = {
  likedSongs: {
    title: 'Liked Songs',
    note: 'Preserves your Liked Songs order as closely as Spotify allows (40 items/batch)',
  },
  playlists: {
    title: 'Playlists',
    note: 'Created private by default · 100 items/batch · tracks & episodes preserved',
  },
  savedAlbums: {
    title: 'Saved Albums',
    note: 'Copies missing albums in reversed order (40 items/batch)',
  },
  followedArtists: {
    title: 'Followed Artists',
    note: 'Follows missing artists in your destination library',
  },
  savedShows: {
    title: 'Podcasts & Shows',
    note: 'Saves missing podcast shows to your destination library',
  },
};

function accessibilityBadge(acc: PlaylistAccessibility) {
  switch (acc) {
    case 'owned':
      return { label: 'Owned', cls: 'border-[#1E3A2B] bg-[#0F2117] text-[#83E3A4]' };
    case 'followed_readable':
      return { label: 'Followed', cls: 'border-[#22333D] bg-[#0E181E] text-[#8ACCF3]' };
    case 'collaborative':
      return {
        label: 'Collaborative (copy?)',
        cls: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
      };
    case 'editorial_404':
      return {
        label: 'Editorial 404 · Follow only',
        cls: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
      };
    case 'inaccessible':
      return {
        label: 'Inaccessible · Skipped',
        cls: 'border-red-500/30 bg-red-500/10 text-red-200',
      };
  }
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `~${Math.max(1, seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`;
}

export function ComparisonPreview({
  plan,
  scannedSource,
  selection,
  disabled,
  missingWriteScopes = [],
  inlineError = null,
  onToggleCategory,
  onUpdatePlan,
  onRecompare,
  onGrantWriteScopes,
  onStartTransfer,
}: ComparisonPreviewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [playlistFilter, setPlaylistFilter] = useState<
    'all' | 'conflicts' | 'selected' | 'special'
  >('all');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const exportEnabled = isRealDataExportEnabled();
  const unresolvedConflicts = hasUnresolvedPlaylistConflicts(plan);

  const totals = useMemo(() => {
    const cats: TransferCategory[] = [
      'likedSongs',
      'playlists',
      'savedAlbums',
      'followedArtists',
      'savedShows',
    ];
    return cats.reduce(
      (acc, cat) => {
        if (!selection[cat]) return acc;
        const row = plan.categories[cat];
        acc.source += row.sourceCount;
        acc.exists += row.alreadyExistsCount;
        acc.toCopy += row.toTransferCount;
        acc.unavailable += row.unavailableCount;
        return acc;
      },
      { source: 0, exists: 0, toCopy: 0, unavailable: 0 }
    );
  }, [plan, selection]);

  const filteredPlaylists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plan.playlists.filter((pl) => {
      if (q && !pl.sourceName.toLowerCase().includes(q)) return false;
      if (playlistFilter === 'conflicts') return pl.conflictCandidates.length > 0;
      if (playlistFilter === 'selected') return pl.selected && pl.action !== 'skip';
      if (playlistFilter === 'special') {
        return (
          pl.accessibility === 'editorial_404' ||
          pl.accessibility === 'inaccessible' ||
          pl.accessibility === 'collaborative' ||
          pl.skippedCount > 0
        );
      }
      return true;
    });
  }, [plan.playlists, searchQuery, playlistFilter]);

  const conflictCount = plan.playlists.filter((p) => p.conflictCandidates.length > 0).length;

  const handlePatchPlaylist = async (
    sourcePlaylistId: string,
    patch: Parameters<typeof updatePlaylistInPlan>[2]
  ) => {
    const updated = await updatePlaylistInPlan(plan, sourcePlaylistId, patch);
    onUpdatePlan(updated);
  };

  const handleExportBackup = () => {
    if (!scannedSource) return;
    try {
      const backup = buildMinimalBackupObject(scannedSource, {
        synthetic: plan.sourceAccountId === 'backup_fixture',
      });
      exportMinimalBackupJson(backup);
      setExportNotice('Minimal URI backup exported locally.');
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Export disabled.');
    }
  };

  const canConfirm = !disabled && totals.toCopy > 0 && unresolvedConflicts.length === 0;

  return (
    <section className="space-y-5 rounded-2xl border border-[#1E2B27] bg-[#111615] p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1D2724] pb-4">
        <div>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1ED760]">
            Dry-Run Preview · Zero Writes Sent Yet
          </span>
          <h2 className="mt-1 text-lg font-bold text-[#F3F7F5]">
            Review exactly what will be copied
          </h2>
          <p className="mt-1 text-xs text-[#8FA39A]">
            Source (<code className="font-mono">{plan.sourceAccountId.slice(0, 12)}</code>) →
            Destination (<code className="font-mono">{plan.destinationAccountId.slice(0, 12)}</code>).
            Your source account and unmatched destination items stay untouched.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#24322D] bg-[#0D1311] px-3 py-1 font-mono text-[#B8CAC2]">
            <Sparkles className="h-3.5 w-3.5 text-[#1ED760]" />
            ~{plan.estimatedRequests} Spotify requests
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#24322D] bg-[#0D1311] px-3 py-1 font-mono text-[#B8CAC2]">
            <Clock className="h-3.5 w-3.5 text-[#38BDF8]" />
            ETA {formatEta(plan.estimatedSeconds)}
          </span>
        </div>
      </div>

      {/* Category Diff Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[#1D2724] text-[11px] uppercase tracking-wider text-[#7C9087]">
              <th className="py-2.5 pr-3 font-medium">Category</th>
              <th className="px-2 py-2.5 text-right font-medium">Source</th>
              <th className="px-2 py-2.5 text-right font-medium">Already exists</th>
              <th className="px-2 py-2.5 text-right font-medium text-[#1ED760]">To transfer</th>
              <th className="py-2.5 pl-2 text-right font-medium">Unavailable</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A2420]">
            {(Object.keys(CATEGORY_LABELS) as TransferCategory[]).map((cat) => {
              const row = plan.categories[cat];
              const meta = CATEGORY_LABELS[cat];
              const checked = selection[cat];
              return (
                <tr key={cat} className={checked ? '' : 'opacity-45'}>
                  <td className="py-3 pr-3">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleCategory(cat)}
                        className="mt-0.5 h-4 w-4 rounded border-[#31433C] bg-[#0B100E] accent-[#1ED760]"
                      />
                      <div>
                        <p className="font-medium text-[#EFF5F2]">{meta.title}</p>
                        <p className="text-[11px] text-[#7D9289]">{meta.note}</p>
                      </div>
                    </label>
                  </td>
                  <td className="px-2 py-3 text-right font-mono text-[#A6B9B0]">
                    {row.sourceCount.toLocaleString()}
                  </td>
                  <td className="px-2 py-3 text-right font-mono text-[#7C9087]">
                    {row.alreadyExistsCount.toLocaleString()}
                  </td>
                  <td className="px-2 py-3 text-right font-mono font-semibold text-[#1ED760]">
                    {checked ? `+${row.toTransferCount.toLocaleString()}` : '0'}
                  </td>
                  <td className="py-3 pl-2 text-right font-mono text-[#D9A74A]">
                    {row.unavailableCount.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-[#26342F] font-semibold text-[#F3F7F5]">
              <td className="py-3 pr-3">Selected Total</td>
              <td className="px-2 py-3 text-right font-mono">{totals.source.toLocaleString()}</td>
              <td className="px-2 py-3 text-right font-mono text-[#889D94]">
                {totals.exists.toLocaleString()}
              </td>
              <td className="px-2 py-3 text-right font-mono text-[#1ED760]">
                +{totals.toCopy.toLocaleString()}
              </td>
              <td className="py-3 pl-2 text-right font-mono text-[#D9A74A]">
                {totals.unavailable.toLocaleString()}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Playlist Picker & Conflict Resolver */}
      {selection.playlists && plan.playlists.length > 0 && (
        <div className="rounded-xl border border-[#1E2A26] bg-[#0C110F] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F3F7F5]">
                Playlist Selection & Conflict Controls ({plan.playlists.length})
              </h3>
              <p className="text-[11px] text-[#83978E]">
                New playlists default to <strong>Private</strong>. Name collisions are
                never merged automatically — choose an explicit action below.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#6F837B]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search playlists..."
                  className="rounded-full border border-[#23312C] bg-[#111715] py-1.5 pl-8 pr-3 text-xs text-[#F3F7F5] placeholder-[#657971] focus:border-[#1ED760] focus:outline-none"
                />
              </div>

              <div className="flex rounded-full border border-[#22302B] bg-[#111615] p-0.5 text-[11px]">
                {(
                  [
                    ['all', 'All'],
                    ['selected', 'Selected'],
                    ['conflicts', `Conflicts (${conflictCount})`],
                    ['special', 'Special'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPlaylistFilter(key)}
                    className={`rounded-full px-2.5 py-1 transition ${
                      playlistFilter === key
                        ? 'bg-[#1D2B25] font-semibold text-[#F3F7F5]'
                        : 'text-[#899D94] hover:text-[#D1DDD7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
            {filteredPlaylists.map((pl) => {
              const badge = accessibilityBadge(pl.accessibility);
              const hasCollision = pl.conflictCandidates.length > 0;
              const isCopyable =
                pl.accessibility !== 'editorial_404' &&
                pl.accessibility !== 'inaccessible';

              return (
                <div
                  key={pl.sourcePlaylistId}
                  className="rounded-xl border border-[#1B2622] bg-[#111615] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label className="flex min-w-0 cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={pl.selected}
                        disabled={pl.accessibility === 'inaccessible'}
                        onChange={(e) =>
                          void handlePatchPlaylist(pl.sourcePlaylistId, {
                            selected: e.target.checked,
                            action: e.target.checked
                              ? pl.accessibility === 'editorial_404'
                                ? 'follow'
                                : pl.action === 'skip'
                                  ? 'copy'
                                  : pl.action
                              : 'skip',
                          })
                        }
                        className="mt-0.5 h-4 w-4 rounded accent-[#1ED760]"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-[#EEF4F1]">
                            {pl.sourceName}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          {hasCollision && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              {pl.conflictCandidates.length} same-name on Destination
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#7F938A]">
                          {pl.accessibility === 'editorial_404'
                            ? 'Editorial playlist items return 404 — Follow keeps it in your destination library without creating an empty copy.'
                            : `${pl.totalSourceItems} transferable item(s)${
                                pl.skippedCount > 0 ? ` · ${pl.skippedCount} skipped (local/unavailable)` : ''
                              }`}
                        </p>
                      </div>
                    </label>

                    {/* Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      {pl.accessibility === 'followed_readable' && pl.selected && (
                        <select
                          aria-label={`Action for ${pl.sourceName}`}
                          value={pl.action}
                          onChange={(e) =>
                            void handlePatchPlaylist(pl.sourcePlaylistId, {
                              action: e.target.value as 'follow' | 'copy',
                            })
                          }
                          className="rounded-lg border border-[#263530] bg-[#0B100E] px-2.5 py-1 text-[11px] text-[#DDE8E3]"
                        >
                          <option value="follow">Follow original</option>
                          <option value="copy">Create independent copy</option>
                        </select>
                      )}

                      {pl.selected && pl.action === 'copy' && isCopyable && (
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchPlaylist(pl.sourcePlaylistId, {
                              makePublic: !pl.makePublic,
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                            pl.makePublic
                              ? 'border-[#254534] bg-[#102519] text-[#83E3A4]'
                              : 'border-[#25322E] bg-[#0C110F] text-[#B8C9C1]'
                          }`}
                        >
                          {pl.makePublic ? (
                            <>
                              <Globe className="h-3 w-3" /> Public
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" /> Private
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Explicit Name Collision Resolver */}
                  {hasCollision && isCopyable && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2">
                      <span className="text-[11px] text-amber-200">Name collision choice:</span>
                      <select
                        aria-label={`Conflict resolution for ${pl.sourceName}`}
                        value={pl.conflictResolution}
                        onChange={(e) =>
                          void handlePatchPlaylist(pl.sourcePlaylistId, {
                            conflictResolution: e.target.value as PlaylistConflictResolution,
                          })
                        }
                        className="rounded-lg border border-[#3B3322] bg-[#15120D] px-2.5 py-1 text-[11px] text-amber-100"
                      >
                        <option value="create_copy">Create a separate copy</option>
                        <option value="skip">Skip existing playlist</option>
                        <option value="merge_missing">Merge missing tracks</option>
                        <option value="review_later">Review manually (skip for now)</option>
                      </select>

                      {pl.conflictResolution === 'merge_missing' && (
                        <select
                          aria-label={`Target destination playlist for ${pl.sourceName}`}
                          value={pl.targetDestinationPlaylistId ?? ''}
                          onChange={(e) =>
                            void handlePatchPlaylist(pl.sourcePlaylistId, {
                              targetDestinationPlaylistId: e.target.value,
                            })
                          }
                          className="rounded-lg border border-[#2B3A34] bg-[#0B100E] px-2.5 py-1 text-[11px] text-[#DDE8E3]"
                        >
                          {pl.conflictCandidates.map((cand) => (
                            <option key={cand.id} value={cand.id}>
                              Into “{cand.name}” ({cand.total} items · {cand.id.slice(0, 6)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Zero-write note */}
      {totals.toCopy === 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-[#1E3B2B] bg-[#0F2117] p-3.5 text-xs text-[#8BE6AA]">
          <Info className="h-4 w-4 shrink-0 text-[#1ED760]" />
          <span>
            Everything selected already exists in your Destination account — zero writes are
            needed!
          </span>
        </div>
      )}

      {exportNotice && (
        <p className="text-xs text-[#9BB0A6]">{exportNotice}</p>
      )}

      {/* Inline Missing Destination Write Permissions Banner right above Confirm */}
      {missingWriteScopes.length > 0 && totals.toCopy > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold text-amber-50">
                Destination account needs write permissions before copying
              </p>
              <p className="mt-0.5 text-amber-200/90">
                Missing: <code className="font-mono">{missingWriteScopes.join(', ')}</code>.
                If you swapped accounts, make sure Spotify is signed into your Destination account
                (<a
                  href="https://accounts.spotify.com/logout"
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-white"
                >sign out of Spotify first</a>{' '}
                if needed), then click <strong>Grant Write Permissions</strong>.
              </p>
            </div>
          </div>
          {onGrantWriteScopes && (
            <button
              type="button"
              onClick={onGrantWriteScopes}
              className="rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-[#171204] transition hover:bg-amber-300"
            >
              Grant Write Permissions
            </button>
          )}
        </div>
      )}

      {inlineError && (
        <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{inlineError}</span>
        </div>
      )}

      {/* Confirmation Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1D2724] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRecompare}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#25342F] bg-[#161E1C] px-4 py-2 text-xs font-medium text-[#D3E0DA] hover:bg-[#1E2A26] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-compare
          </button>

          {scannedSource && (
            <button
              type="button"
              onClick={handleExportBackup}
              disabled={!exportEnabled && plan.sourceAccountId !== 'backup_fixture'}
              title={
                exportEnabled
                  ? 'Export minimal URI-only backup JSON'
                  : 'Real-data JSON export is disabled by default (VITE_ENABLE_DATA_EXPORT=false) pending Spotify policy confirmation.'
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#24322D] bg-[#121816] px-3.5 py-2 text-xs font-medium text-[#A9BCB3] hover:bg-[#192320] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              {exportEnabled ? 'Export Minimal JSON' : 'JSON Export Gated (Policy)'}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={missingWriteScopes.length > 0 && onGrantWriteScopes ? onGrantWriteScopes : onStartTransfer}
          disabled={!canConfirm}
          className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
            missingWriteScopes.length > 0
              ? 'bg-amber-400 text-[#171204] hover:bg-amber-300'
              : 'bg-[#1ED760] text-[#06120B] hover:bg-[#2BE46D]'
          }`}
        >
          <Play className="h-4 w-4 fill-current" />
          {missingWriteScopes.length > 0
            ? 'Grant Write Permissions to Transfer'
            : `Confirm & Start Transfer (${totals.toCopy.toLocaleString()})`}
        </button>
      </div>
    </section>
  );
}
