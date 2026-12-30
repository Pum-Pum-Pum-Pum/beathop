import { useRef } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ExternalLink,
  FileJson,
  Info,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AccountRole, AuthSession, CategorySelection } from '../types/spotify';
import {
  checkGrantedScopes,
  computeDestinationScopes,
  SOURCE_READ_SCOPES,
  startSpotifyAuth,
} from '../lib/auth/pkce';
import {
  createSyntheticBackupFixture,
  validateBackupJsonText,
  type RecomputedBackupSummary,
} from '../lib/backup/backupValidator';
import { DEMO_DESTINATION_SESSION, DEMO_SOURCE_SESSION } from '../lib/demo/demoEngine';
import { useAppStore } from '../store/useAppStore';

interface AccountConnectPanelProps {
  clientId: string;
  selection: CategorySelection;
  requiredDestinationScopes?: string[];
}

function truncateAccountId(id: string): string {
  if (id.length <= 18) return id;
  return `${id.slice(0, 8)}…${id.slice(-6)}`;
}

export function AccountConnectPanel({
  clientId,
  selection,
  requiredDestinationScopes,
}: AccountConnectPanelProps) {
  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const demoMode = useAppStore((s) => s.demoMode);
  const sourceSession = useAppStore((s) => s.sourceSession);
  const destinationSession = useAppStore((s) => s.destinationSession);
  const disconnectAccount = useAppStore((s) => s.disconnectAccount);
  const swapAccounts = useAppStore((s) => s.swapAccounts);
  const uploadedBackup = useAppStore((s) => s.uploadedBackup);
  const uploadedBackupSummary = useAppStore((s) => s.uploadedBackupSummary);
  const uploadedBackupFileName = useAppStore((s) => s.uploadedBackupFileName);
  const uploadedBackupError = useAppStore((s) => s.uploadedBackupError);
  const backupReuploadNotice = useAppStore((s) => s.backupReuploadNotice);
  const setUploadedBackup = useAppStore((s) => s.setUploadedBackup);
  const setUiError = useAppStore((s) => s.setUiError);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const displayedSource = demoMode ? DEMO_SOURCE_SESSION : sourceSession;
  const displayedDest = demoMode ? DEMO_DESTINATION_SESSION : destinationSession;

  const sameAccount =
    !demoMode &&
    workspaceMode === 'transfer' &&
    Boolean(
      sourceSession?.profile.accountId &&
        destinationSession?.profile.accountId &&
        sourceSession.profile.accountId === destinationSession.profile.accountId
    );

  const destScopesNeeded =
    requiredDestinationScopes ??
    computeDestinationScopes({
      selection,
      needsPublicPlaylistWrite: selection.playlists,
    });

  const destScopeCheck =
    !demoMode && destinationSession
      ? checkGrantedScopes(destinationSession.grantedScopes, destScopesNeeded)
      : null;

  const handleConnect = async (role: AccountRole) => {
    if (demoMode) return;
    if (!clientId) {
      setUiError('Save your Spotify Client ID before connecting an account.');
      return;
    }
    setUiError(null);
    const scopes =
      role === 'source' ? [...SOURCE_READ_SCOPES] : destScopesNeeded;
    try {
      await startSpotifyAuth({ clientId, role, scopes });
    } catch (err) {
      setUiError(
        err instanceof Error ? err.message : 'Unable to start Spotify sign-in.'
      );
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const result = validateBackupJsonText(text);
      if (!result.ok) {
        setUploadedBackup(null, null, result.error, null);
        return;
      }
      setUploadedBackup(result.data, result.summary, null, file.name);
    } catch {
      setUploadedBackup(null, null, 'Could not read the selected JSON file.', null);
    }
  };

  const handleLoadSyntheticFixture = () => {
    const fixture = createSyntheticBackupFixture();
    const res = validateBackupJsonText(JSON.stringify(fixture));
    if (res.ok) {
      setUploadedBackup(res.data, res.summary, null, 'synthetic-sample.json');
    }
  };

  return (
    <section className="space-y-4">
      {sameAccount && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <p className="font-semibold text-red-100">
                Same Spotify account detected on both sides
              </p>
              <p className="mt-0.5 text-red-200/85">
                Both Source and Destination resolved to Account ID{' '}
                <code className="font-mono">{truncateAccountId(sourceSession!.profile.accountId)}</code>.
                Sign out of Spotify in another tab first, then reconnect Destination in{' '}
                <strong>this same BeatHop tab</strong>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href="https://accounts.spotify.com/logout"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-[#1B1212] px-3 py-1.5 text-xs font-medium text-red-100 hover:bg-[#261818]"
            >
              Sign out of Spotify
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => handleConnect('destination')}
              className="rounded-full bg-red-400 px-3.5 py-1.5 text-xs font-semibold text-[#1A0909] hover:bg-red-300"
            >
              Reconnect Destination
            </button>
          </div>
        </div>
      )}

      {!demoMode && workspaceMode === 'transfer' && (sourceSession || destinationSession) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1C2824] bg-[#0D1311] px-4 py-2.5 text-xs text-[#9BB0A6]">
          <span>
            Direction:{' '}
            <strong className="text-[#EFF5F2]">
              {sourceSession
                ? `${sourceSession.profile.displayName} (${truncateAccountId(sourceSession.profile.accountId)})`
                : 'Not connected'}
            </strong>{' '}
            →{' '}
            <strong className="text-[#1ED760]">
              {destinationSession
                ? `${destinationSession.profile.displayName} (${truncateAccountId(destinationSession.profile.accountId)})`
                : 'Not connected'}
            </strong>
          </span>
          <button
            type="button"
            onClick={swapAccounts}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#253B30] bg-[#102118] px-3.5 py-1 text-xs font-semibold text-[#84E3A5] transition hover:bg-[#162D21]"
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Swap Source ↔ Destination
          </button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {/* Left Card: Source Account OR Backup Uploader */}
        {workspaceMode === 'transfer' || demoMode ? (
          <AccountCard
            stepLabel="STEP 1 · SOURCE"
            title="Source Spotify Account"
            subtitle="Read-only permissions — your original library is never modified."
            session={displayedSource}
            isDemo={demoMode}
            badge={
              <span className="inline-flex items-center gap-1 rounded-full border border-[#1E3B2B] bg-[#0F2117] px-2.5 py-0.5 text-[11px] font-medium text-[#7FE2A0]">
                <Lock className="h-3 w-3" />
                Read-only
              </span>
            }
            disabled={!clientId && !demoMode}
            onConnect={() => handleConnect('source')}
            onDisconnect={() => disconnectAccount('source')}
          />
        ) : (
          <BackupSourceCard
            uploaded={Boolean(uploadedBackup)}
            isSynthetic={Boolean(uploadedBackup?.synthetic)}
            fileName={uploadedBackupFileName}
            summary={uploadedBackupSummary}
            error={uploadedBackupError}
            reuploadNotice={backupReuploadNotice}
            fileInputRef={fileInputRef}
            onSelectFile={handleFileChange}
            onLoadSynthetic={handleLoadSyntheticFixture}
            onClear={() => setUploadedBackup(null, null, null, null)}
          />
        )}

        {/* Right Card: Destination Account */}
        <AccountCard
          stepLabel="STEP 2 · DESTINATION"
          title="Destination Spotify Account"
          subtitle="Receives missing items & private playlists. Keep sign-in in this same tab."
          session={displayedDest}
          isDemo={demoMode}
          badge={
            <span className="inline-flex items-center gap-1 rounded-full border border-[#24343D] bg-[#10181D] px-2.5 py-0.5 text-[11px] font-medium text-[#8ACCF3]">
              <ArrowRightLeft className="h-3 w-3" />
              Additive writes
            </span>
          }
          disabled={!clientId && !demoMode}
          extraNotice={
            !displayedDest ? (
              <div className="mt-3 rounded-xl border border-[#26322D] bg-[#0C110F] p-3 text-[11px] leading-relaxed text-[#94A89F]">
                <p>
                  <strong className="text-[#E5EFEA]">Same-tab switching tip:</strong>{' '}
                  Do not use an Incognito window (sign-in state is isolated per browser
                  window). Because Spotify’s consent screen may stay signed into your
                  first account,{' '}
                  <a
                    href="https://accounts.spotify.com/logout"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[#38BDF8] underline underline-offset-2"
                  >
                    sign out of Spotify first
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>{' '}
                  in a helper tab, then click <strong>Connect Destination</strong> here.
                </p>
              </div>
            ) : destScopeCheck && !destScopeCheck.ok ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                <span>
                  Current selection needs additional Spotify permission(s):{' '}
                  <code className="font-mono">{destScopeCheck.missing.join(', ')}</code>
                </span>
                <button
                  type="button"
                  onClick={() => handleConnect('destination')}
                  className="rounded-full bg-amber-400 px-3 py-1 text-[11px] font-semibold text-[#171204] hover:bg-amber-300"
                >
                  Grant Scopes
                </button>
              </div>
            ) : null
          }
          onConnect={() => handleConnect('destination')}
          onDisconnect={() => disconnectAccount('destination')}
        />
      </div>
    </section>
  );
}

function AccountCard(props: {
  stepLabel: string;
  title: string;
  subtitle: string;
  session: AuthSession | null;
  isDemo?: boolean;
  badge: React.ReactNode;
  disabled: boolean;
  extraNotice?: React.ReactNode;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const { session, isDemo } = props;
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7D9289]">
            {props.stepLabel}
          </span>
          {props.badge}
        </div>
        <h2 className="mt-2 text-base font-semibold text-[#F3F7F5]">{props.title}</h2>
        <p className="mt-1 text-xs text-[#91A59C]">{props.subtitle}</p>

        {session ? (
          <div className="mt-4 rounded-xl border border-[#1F3429] bg-[#0D1813] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#1ED760]" />
                  <p className="truncate text-sm font-semibold text-[#F3F7F5]">
                    {session.profile.displayName}
                  </p>
                </div>
                <p className="mt-1 font-mono text-[11px] text-[#839B8F]">
                  Account ID: {truncateAccountId(session.profile.accountId)}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#15281E] px-2.5 py-0.5 text-[11px] font-medium text-[#7FE2A0]">
                {isDemo ? 'Demo account' : `${session.grantedScopes.length} permissions`}
              </span>
            </div>
          </div>
        ) : null}

        {props.extraNotice}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {isDemo ? (
          <span className="text-[11px] text-[#839B8F]">
            Simulated account active — no real Spotify login needed
          </span>
        ) : session ? (
          <>
            <button
              type="button"
              onClick={props.onConnect}
              disabled={props.disabled}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#283832] bg-[#161E1C] px-3.5 py-1.5 text-xs font-medium text-[#D6E3DD] transition hover:bg-[#1E2A26] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Switch Account
            </button>
            <button
              type="button"
              onClick={props.onDisconnect}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#2C2424] bg-[#171212] px-3.5 py-1.5 text-xs font-medium text-[#D6B4B4] transition hover:bg-[#221919]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Disconnect
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={props.onConnect}
            disabled={props.disabled}
            className="inline-flex items-center gap-2 rounded-full bg-[#1ED760] px-4 py-2 text-xs font-semibold text-[#06120B] transition hover:bg-[#2BE46D] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ShieldCheck className="h-4 w-4" />
            Connect {props.title.split(' ')[0]}
          </button>
        )}
      </div>
    </div>
  );
}

function BackupSourceCard(props: {
  uploaded: boolean;
  isSynthetic: boolean;
  fileName: string | null;
  summary: RecomputedBackupSummary | null;
  error: string | null;
  reuploadNotice: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectFile: (file: File | null) => void;
  onLoadSynthetic: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7D9289]">
            STEP 1 · BACKUP JSON
          </span>
          {/* Only display green Validated badge AFTER a backup actually passes validation */}
          {props.uploaded && props.summary ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#1E3B2B] bg-[#0F2117] px-2.5 py-0.5 text-[11px] font-medium text-[#7FE2A0]">
              <CheckCircle2 className="h-3 w-3 text-[#1ED760]" />
              Backup validated
            </span>
          ) : props.error ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-200">
              Invalid file
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#24322D] bg-[#131917] px-2.5 py-0.5 text-[11px] font-medium text-[#9BB0A6]">
              <FileJson className="h-3 w-3" />
              JSON file (max 10 MB)
            </span>
          )}
        </div>
        <h2 className="mt-2 text-base font-semibold text-[#F3F7F5]">
          Restore from Backup File
        </h2>
        <p className="mt-1 text-xs text-[#91A59C]">
          Verifies file format, rejects oversized files, secrets, or mismatched links,
          and recounts every item before comparing with your Destination account.
        </p>

        <input
          ref={props.fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => props.onSelectFile(e.target.files?.[0] ?? null)}
        />

        {props.reuploadNotice && !props.uploaded && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{props.reuploadNotice}</span>
          </div>
        )}

        {props.uploaded && props.summary ? (
          <div className="mt-4 rounded-xl border border-[#1F3429] bg-[#0D1813] p-3.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#7FE2A0]">
                <CheckCircle2 className="h-4 w-4 text-[#1ED760]" />
                {props.isSynthetic
                  ? 'Sample Backup Loaded'
                  : props.fileName ?? 'Backup Ready'}
              </span>
              <button
                type="button"
                onClick={props.onClear}
                className="text-[11px] text-[#9EB0A8] underline hover:text-white"
              >
                Clear
              </button>
            </div>
            <p className="mt-1 text-[11px] text-[#83A192]">
              Saved for this browser tab — stays loaded if you sign in to Destination.
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-[11px] text-[#C8D8D1]">
              <div>Tracks: {props.summary.likedSongs}</div>
              <div>Playlists: {props.summary.playlists}</div>
              <div>Albums: {props.summary.savedAlbums}</div>
              <div>Artists: {props.summary.followedArtists}</div>
              <div>Shows: {props.summary.savedShows}</div>
              <div>Pl. Items: {props.summary.playlistItems}</div>
            </div>
          </div>
        ) : (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              props.onSelectFile(e.dataTransfer.files?.[0] ?? null);
            }}
            className="mt-4 rounded-xl border border-dashed border-[#293A34] bg-[#0C110F] p-4 text-center"
          >
            <Upload className="mx-auto h-5 w-5 text-[#7F948B]" />
            <p className="mt-1.5 text-xs text-[#9BB0A6]">
              Drop a <code className="font-mono">.json</code> backup file here (max 10 MB)
            </p>
          </div>
        )}

        {props.error && (
          <div className="mt-3 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
            {props.error}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => props.fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-4 py-2 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
        >
          <Upload className="h-3.5 w-3.5" />
          Choose JSON File
        </button>
        <button
          type="button"
          onClick={props.onLoadSynthetic}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#263630] bg-[#161E1C] px-3.5 py-2 text-xs font-medium text-[#CBE0D6] hover:bg-[#1E2A26]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#38BDF8]" />
          Load Sample Backup
        </button>
      </div>
    </div>
  );
}
