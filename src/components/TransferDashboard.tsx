import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Download,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  Terminal,
} from 'lucide-react';
import type {
  AccountRole,
  CategoryLiveProgress,
  QuotaHaltNotice,
  RateLimitNotice,
  ReconcilePrompt,
  SanitizedLogEntry,
  TransferCategory,
  TransferCheckpoint,
  VerificationReport,
} from '../types/spotify';
import { downloadErrorLog } from '../lib/backup/backupExporter';
import { SUPPORT_CONFIG } from '../lib/supportConfig';

interface TransferDashboardProps {
  isTransferring: boolean;
  isVerifying: boolean;
  checkpoint: TransferCheckpoint | null;
  progress: Record<TransferCategory, CategoryLiveProgress> | null;
  rateLimitNotice: RateLimitNotice | null;
  quotaHaltNotice: QuotaHaltNotice | null;
  reconcilePrompt: ReconcilePrompt | null;
  reauthNeeded: { role: AccountRole; message: string } | null;
  verificationReport: VerificationReport | null;
  logs: SanitizedLogEntry[];
  onPause: () => void;
  onResume: (resolvedDestMap?: Record<string, string>) => void;
  onCancel: () => void;
  onVerify: () => void;
  onRetryFailed: () => void;
  onReconnectRole: (role: AccountRole) => void;
}

const LABELS: Record<TransferCategory, string> = {
  likedSongs: 'Liked Songs',
  playlists: 'Playlists',
  savedAlbums: 'Saved Albums',
  followedArtists: 'Followed Artists',
  savedShows: 'Podcasts & Shows',
};

function formatCountdown(targetMs: number | null | undefined, nowMs: number): string {
  if (!targetMs) return 'Wait time unavailable — try again later';
  const remainingSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  if (remainingSec === 0) return 'Ready to retry now';
  const hrs = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function TransferDashboard(props: TransferDashboardProps) {
  const {
    isTransferring,
    isVerifying,
    checkpoint,
    progress,
    rateLimitNotice,
    quotaHaltNotice,
    reconcilePrompt,
    reauthNeeded,
    verificationReport,
    logs,
  } = props;

  const [now, setNow] = useState(Date.now());
  const [activeLogTab, setActiveLogTab] = useState<'activity' | 'skipped'>('activity');
  const [selectedReconcileDest, setSelectedReconcileDest] = useState<string>('');

  // Live 1-second ticker when rate-limited or quota-halted
  useEffect(() => {
    if (!rateLimitNotice && !quotaHaltNotice?.retryAfterUntil) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [rateLimitNotice, quotaHaltNotice]);

  if (!progress && !checkpoint && !verificationReport && logs.length === 0) {
    return null;
  }

  const catList: TransferCategory[] = [
    'likedSongs',
    'playlists',
    'savedAlbums',
    'followedArtists',
    'savedShows',
  ];

  const totalItems = progress
    ? catList.reduce((acc, c) => acc + progress[c].total, 0)
    : 0;
  const doneItems = progress
    ? catList.reduce((acc, c) => acc + progress[c].transferred, 0)
    : 0;
  const overallPct = totalItems > 0 ? Math.min(100, Math.round((doneItems / totalItems) * 100)) : 100;

  const skippedItems = checkpoint?.skippedItems ?? [];
  const failedItems = checkpoint?.failedItems ?? [];
  const canResume =
    !isTransferring &&
    checkpoint !== null &&
    checkpoint.status !== 'completed' &&
    checkpoint.status !== 'reconcile_needed' &&
    checkpoint.status !== 'reauth_required';

  return (
    <section className="space-y-5 rounded-2xl border border-[#1E2B27] bg-[#111615] p-5 sm:p-6">
      {/* QUOTA_EXCEEDED Halt Banner */}
      {quotaHaltNotice && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-100">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div>
                <p className="text-sm font-semibold text-red-100">
                  Spotify Quota Reached (QUOTA_EXCEEDED) — Transfer Halted Safely
                </p>
                <p className="mt-1 text-red-200/90">
                  Automatic retries stopped immediately so your developer account quota
                  isn’t exhausted. Your exact progress is saved safely in this browser.
                </p>
                <p className="mt-2 font-mono text-xs text-amber-200">
                  Earliest retry: {formatCountdown(quotaHaltNotice.retryAfterUntil, now)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => props.onResume()}
              disabled={isTransferring}
              className="rounded-full bg-[#1ED760] px-4 py-2 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D] disabled:opacity-45"
            >
              Resume Transfer
            </button>
          </div>
        </div>
      )}

      {/* Ordinary 429 Rate Limit Banner */}
      {rateLimitNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-400" />
            <span>
              Spotify rolling rate limit — waiting automatically before retry{' '}
              <strong>
                {rateLimitNotice.attempt} of {rateLimitNotice.maxRetries}
              </strong>
              …
            </span>
          </div>
          <span className="font-mono font-semibold text-amber-200">
            {formatCountdown(rateLimitNotice.retryAfterUntil, now)}
          </span>
        </div>
      )}

      {/* Reauth Required Banner */}
      {reauthNeeded && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-100">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <p className="font-semibold">Reauthorization Required ({reauthNeeded.role})</p>
              <p className="mt-0.5 text-amber-200/90">{reauthNeeded.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => props.onReconnectRole(reauthNeeded.role)}
            className="rounded-full bg-amber-400 px-4 py-1.5 text-xs font-semibold text-[#1A1304] hover:bg-amber-300"
          >
            Reconnect {reauthNeeded.role}
          </button>
        </div>
      )}

      {/* Uncertain Write Reconciliation Prompt */}
      {reconcilePrompt && (
        <div className="rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 text-xs text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="flex-1">
              <p className="text-sm font-semibold">
                Manual Reconciliation Needed — Zero Duplicates Guaranteed
              </p>
              <p className="mt-1 text-amber-200/90">{reconcilePrompt.message}</p>

              {reconcilePrompt.kind === 'ambiguous_playlist_create' &&
                reconcilePrompt.candidates && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select
                      value={selectedReconcileDest || reconcilePrompt.candidates[0]?.id || ''}
                      onChange={(e) => setSelectedReconcileDest(e.target.value)}
                      className="rounded-lg border border-amber-400/30 bg-[#15120B] px-3 py-1.5 text-xs text-amber-100"
                    >
                      {reconcilePrompt.candidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          Use “{c.name}” ({c.total} items · {c.id.slice(0, 8)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const chosen =
                          selectedReconcileDest || reconcilePrompt.candidates?.[0]?.id;
                        if (chosen) {
                          props.onResume({
                            [reconcilePrompt.sourcePlaylistId]: chosen,
                          });
                        }
                      }}
                      className="rounded-full bg-[#1ED760] px-4 py-1.5 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
                    >
                      Use Selected Playlist & Resume
                    </button>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Overall Progress Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-[#F3F7F5]">Transfer Progress</h2>
            {checkpoint && (
              <span className="rounded-full border border-[#24342F] bg-[#0D1311] px-2.5 py-0.5 font-mono text-[11px] uppercase text-[#95ACA2]">
                {checkpoint.status.replace('_', ' ')}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#8AA096]">
            {doneItems.toLocaleString()} of {totalItems.toLocaleString()} planned items confirmed (
            {overallPct}%)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isTransferring && (
            <>
              <button
                type="button"
                onClick={props.onPause}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-4 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                <Pause className="h-3.5 w-3.5" />
                Pause
              </button>
              <button
                type="button"
                onClick={props.onCancel}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/10 px-4 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/20"
              >
                <Square className="h-3 w-3" />
                Cancel
              </button>
            </>
          )}
          {canResume && (
            <button
              type="button"
              onClick={() => props.onResume()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-4 py-1.5 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Resume
            </button>
          )}
          {checkpoint?.status === 'completed' || checkpoint?.status === 'pending_verification' ? (
            <button
              type="button"
              onClick={props.onVerify}
              disabled={isVerifying}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#243B30] bg-[#0F2117] px-4 py-1.5 text-xs font-semibold text-[#84E3A5] hover:bg-[#152E21] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isVerifying ? 'animate-spin' : ''}`} />
              {isVerifying ? 'Verifying…' : 'Verify Destination'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Overall Bar */}
      <div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#18211E]">
          <div
            className="h-full rounded-full bg-[#1ED760] transition-all duration-300"
            style={{ width: `${overallPct}%` }}
          />
        </div>
        {isTransferring && (
          <p className="mt-1.5 text-[11px] text-[#7D9188]">
            Pause/Cancel stops scheduling immediately after the active write settles. Already-confirmed
            writes remain on your Destination account.
          </p>
        )}
      </div>

      {/* 5 Per-Category Progress Cards */}
      {progress && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {catList.map((cat) => {
            const p = progress[cat];
            const pct = p.total > 0 ? Math.min(100, Math.round((p.transferred / p.total) * 100)) : 100;
            return (
              <div
                key={cat}
                className="rounded-xl border border-[#1C2723] bg-[#0C110F] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#E8F1ED]">{LABELS[cat]}</span>
                  <span className="font-mono text-[11px] text-[#1ED760]">{pct}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1A2420]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      p.status === 'quota_halted'
                        ? 'bg-red-400'
                        : p.status === 'paused'
                          ? 'bg-amber-400'
                          : 'bg-[#1ED760]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-2 font-mono text-[11px] text-[#A4B7AE]">
                  {p.transferred.toLocaleString()} / {p.total.toLocaleString()}
                </p>
                {p.activeLabel && (
                  <p className="mt-0.5 truncate text-[10px] text-[#7C9188]" title={p.activeLabel}>
                    {p.activeLabel}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                  {p.alreadyExists > 0 && (
                    <span className="rounded bg-[#151E1B] px-1.5 py-0.5 text-[#869B92]">
                      {p.alreadyExists} existed
                    </span>
                  )}
                  {p.skipped > 0 && (
                    <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-200">
                      {p.skipped} skipped
                    </span>
                  )}
                  {p.failed > 0 && (
                    <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-red-200">
                      {p.failed} failed
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Post-Transfer Verification & Reconciliation Report */}
      {verificationReport && (
        <div className="rounded-xl border border-[#20382B] bg-[#0D1813] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[#1ED760]" />
              <div>
                <h3 className="text-sm font-semibold text-[#F3F7F5]">
                  Final Reconciliation Report
                </h3>
                <p className="text-[11px] text-[#8FA89B]">
                  Status:{' '}
                  <strong className="uppercase text-[#1ED760]">
                    {verificationReport.status.replace('_', ' ')}
                  </strong>
                </p>
              </div>
            </div>

            {failedItems.length > 0 && (
              <button
                type="button"
                onClick={props.onRetryFailed}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-[#171204] hover:bg-amber-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Failed Items Only ({failedItems.length})
              </button>
            )}
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E3127] text-[11px] text-[#7E978B]">
                  <th className="py-2 font-medium">Category</th>
                  <th className="py-2 text-right font-medium text-[#1ED760]">Verified Added</th>
                  <th className="py-2 text-right font-medium">Already Present</th>
                  <th className="py-2 text-right font-medium text-amber-200">Skipped</th>
                  <th className="py-2 text-right font-medium text-red-300">Failed</th>
                  <th className="py-2 text-right font-medium">Unverified</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#182920] font-mono text-[#D2E2DA]">
                {catList.map((cat) => {
                  const r = verificationReport.categories[cat];
                  return (
                    <tr key={cat}>
                      <td className="py-2 font-sans font-medium">{LABELS[cat]}</td>
                      <td className="py-2 text-right text-[#1ED760]">{r.verifiedAdded}</td>
                      <td className="py-2 text-right text-[#8EA499]">{r.alreadyPresent}</td>
                      <td className="py-2 text-right text-amber-200">{r.skipped}</td>
                      <td className="py-2 text-right text-red-300">{r.failed}</td>
                      <td className="py-2 text-right text-[#9AAEA4]">{r.unverified}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {verificationReport.notes.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-amber-200">
              {verificationReport.notes.map((n, idx) => (
                <li key={idx}>• {n}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Voluntary Post-Verification Coffee Tip Card */}
      {verificationReport && verificationReport.status === 'verified' && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-500/30 bg-gradient-to-r from-amber-500/[0.08] via-[#121715] to-[#0E1813] p-4">
          <div className="flex items-start gap-3">
            <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
              <Coffee className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#F3F7F5]">
                Verified for $0 — zero duplicates.
              </p>
              <p className="mt-0.5 text-xs text-[#9AB0A6]">
                BeatHop is 100% free with no servers or subscriptions. Saved you time? Buy{' '}
                <strong className="text-[#E9F2EE]">{SUPPORT_CONFIG.creatorName}</strong> a voluntary{' '}
                <strong className="text-amber-300">${SUPPORT_CONFIG.coffeePriceUsd} coffee</strong>{' '}
                to help cover domain costs.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={SUPPORT_CONFIG.kofiUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-2 text-xs font-bold text-[#1A1304] transition hover:bg-amber-300"
            >
              <Coffee className="h-3.5 w-3.5" />
              Buy a ${SUPPORT_CONFIG.coffeePriceUsd} Coffee on Ko-fi
              <ExternalLink className="h-3 w-3" />
            </a>
            <Link
              to="/support"
              className="rounded-full border border-[#283832] bg-[#111615] px-3.5 py-2 text-xs font-medium text-[#CFE0D8] transition hover:bg-[#19231F]"
            >
              Support Page
            </Link>
          </div>
        </div>
      )}

      {/* Activity & Sanitized Error Log Drawer */}
      <div className="rounded-xl border border-[#1C2723] bg-[#0B100E] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#7F948B]" />
            <div className="flex rounded-full border border-[#22302B] bg-[#111615] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveLogTab('activity')}
                className={`rounded-full px-3 py-1 ${
                  activeLogTab === 'activity'
                    ? 'bg-[#1D2B25] font-semibold text-[#F3F7F5]'
                    : 'text-[#899D94]'
                }`}
              >
                Activity ({logs.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveLogTab('skipped')}
                className={`rounded-full px-3 py-1 ${
                  activeLogTab === 'skipped'
                    ? 'bg-[#1D2B25] font-semibold text-[#F3F7F5]'
                    : 'text-[#899D94]'
                }`}
              >
                Skipped & Errors ({skippedItems.length + failedItems.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                downloadErrorLog(skippedItems, failedItems, 'csv', verificationReport)
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#24342F] bg-[#131A18] px-3 py-1 text-[11px] font-medium text-[#C8D8D1] hover:bg-[#1B2522]"
            >
              <Download className="h-3 w-3" />
              Error Log (.csv)
            </button>
            <button
              type="button"
              onClick={() =>
                downloadErrorLog(skippedItems, failedItems, 'json', verificationReport)
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#24342F] bg-[#131A18] px-3 py-1 text-[11px] font-medium text-[#C8D8D1] hover:bg-[#1B2522]"
            >
              <Download className="h-3 w-3" />
              Error Log (.json)
            </button>
          </div>
        </div>

        <div className="mt-3 max-h-56 overflow-y-auto font-mono text-[11px]">
          {activeLogTab === 'activity' ? (
            logs.length === 0 ? (
              <p className="text-[#6F827A]">No activity yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {[...logs].reverse().map((entry) => (
                  <li
                    key={entry.id}
                    className={
                      entry.level === 'error'
                        ? 'text-red-300'
                        : entry.level === 'warn'
                          ? 'text-amber-200'
                          : entry.level === 'success'
                            ? 'text-[#7FE2A0]'
                            : 'text-[#9EB2A9]'
                    }
                  >
                    <span className="text-[#5E726A]">
                      [{new Date(entry.timestamp).toLocaleTimeString()}]
                    </span>{' '}
                    {entry.message}
                  </li>
                ))}
              </ul>
            )
          ) : skippedItems.length + failedItems.length === 0 ? (
            <p className="text-[#6F827A]">No skipped or failed items recorded.</p>
          ) : (
            <ul className="space-y-1.5">
              {failedItems.map((f) => (
                <li key={f.id} className="text-red-300">
                  [FAILED · {f.category}] {f.containerName ? `${f.containerName}: ` : ''}
                  {f.uris.length} URI(s) — {f.reason}
                </li>
              ))}
              {skippedItems.map((s, idx) => (
                <li key={idx} className="text-amber-200">
                  [SKIPPED · {s.category}] {s.containerName ? `${s.containerName} · ` : ''}
                  {s.itemName} — {s.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
