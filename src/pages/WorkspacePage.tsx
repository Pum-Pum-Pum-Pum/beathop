import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  FileJson,
  FlaskConical,
  KeyRound,
  Loader2,
  RefreshCcw,
  ScanSearch,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { AccountConnectPanel } from '../components/AccountConnectPanel';
import { ComparisonPreview } from '../components/ComparisonPreview';
import { Navbar } from '../components/Navbar';
import { TransferDashboard } from '../components/TransferDashboard';
import {
  checkGrantedScopes,
  computeDestinationScopes,
  getRedirectUri,
  SOURCE_READ_SCOPES,
  startSpotifyAuth,
} from '../lib/auth/pkce';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  buildSyntheticDemoPlan,
  runSyntheticDemoTransfer,
} from '../lib/demo/demoEngine';
import { sharedRateLimiter } from '../lib/spotify/rateLimiter';
import { SpotifyClient } from '../lib/spotify/spotifyClient';
import { validateClientId } from '../lib/storage/localPrefs';
import {
  backupDataToScannedLibrary,
  buildComparisonPlan,
} from '../lib/transfer/comparisonEngine';
import { getRequiredScopesForPlan } from '../lib/transfer/conflictResolver';
import { scanSourceLibrary } from '../lib/transfer/libraryScanner';
import { retryFailedItemsOnly, runTransfer } from '../lib/transfer/transferEngine';
import { verifyTransferResult } from '../lib/transfer/verificationEngine';
import { useAppStore } from '../store/useAppStore';
import type { AccountRole, AuthSession } from '../types/spotify';

export function WorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const clientId = useAppStore((s) => s.clientId);
  const verifiedClientId = useAppStore((s) => s.verifiedClientId);
  const setClientId = useAppStore((s) => s.setClientId);
  const sourceSession = useAppStore((s) => s.sourceSession);
  const destinationSession = useAppStore((s) => s.destinationSession);
  const workspaceMode = useAppStore((s) => s.workspaceMode);
  const setWorkspaceMode = useAppStore((s) => s.setWorkspaceMode);
  const demoMode = useAppStore((s) => s.demoMode);
  const setDemoMode = useAppStore((s) => s.setDemoMode);
  const selection = useAppStore((s) => s.selection);
  const toggleCategory = useAppStore((s) => s.toggleCategory);

  const isScanning = useAppStore((s) => s.isScanning);
  const scanStatusText = useAppStore((s) => s.scanStatusText);
  const scannedSource = useAppStore((s) => s.scannedSource);
  const comparisonPlan = useAppStore((s) => s.comparisonPlan);
  const uploadedBackup = useAppStore((s) => s.uploadedBackup);

  const isTransferring = useAppStore((s) => s.isTransferring);
  const isVerifying = useAppStore((s) => s.isVerifying);
  const activeCheckpoint = useAppStore((s) => s.activeCheckpoint);
  const liveProgress = useAppStore((s) => s.liveProgress);
  const rateLimitNotice = useAppStore((s) => s.rateLimitNotice);
  const quotaHaltNotice = useAppStore((s) => s.quotaHaltNotice);
  const reconcilePrompt = useAppStore((s) => s.reconcilePrompt);
  const reauthNeeded = useAppStore((s) => s.reauthNeeded);
  const verificationReport = useAppStore((s) => s.verificationReport);
  const logs = useAppStore((s) => s.logs);
  const uiError = useAppStore((s) => s.uiError);

  const hydrateFromStorage = useAppStore((s) => s.hydrateFromStorage);
  const setScanState = useAppStore((s) => s.setScanState);
  const setScanAndPlan = useAppStore((s) => s.setScanAndPlan);
  const setComparisonPlan = useAppStore((s) => s.setComparisonPlan);
  const setTransferRunning = useAppStore((s) => s.setTransferRunning);
  const setVerifying = useAppStore((s) => s.setVerifying);
  const setActiveCheckpoint = useAppStore((s) => s.setActiveCheckpoint);
  const setLiveProgress = useAppStore((s) => s.setLiveProgress);
  const setRateLimitNotice = useAppStore((s) => s.setRateLimitNotice);
  const setQuotaHaltNotice = useAppStore((s) => s.setQuotaHaltNotice);
  const setReconcilePrompt = useAppStore((s) => s.setReconcilePrompt);
  const setReauthNeeded = useAppStore((s) => s.setReauthNeeded);
  const setVerificationReport = useAppStore((s) => s.setVerificationReport);
  const appendLog = useAppStore((s) => s.appendLog);
  const setUiError = useAppStore((s) => s.setUiError);
  const discardActiveCheckpoint = useAppStore((s) => s.discardActiveCheckpoint);
  const resetTransferRunUi = useAppStore((s) => s.resetTransferRunUi);
  const wipeAllData = useAppStore((s) => s.wipeAllData);

  const [configOpen, setConfigOpen] = useState(!clientId);
  const [clientIdDraft, setClientIdDraft] = useState(clientId);
  const [clientIdError, setClientIdError] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const dashboardRef = useRef<HTMLDivElement | null>(null);
  const client = useMemo(() => new SpotifyClient(), []);
  const redirectUri = getRedirectUri();
  const isClientIdVerified = Boolean(clientId && verifiedClientId === clientId);

  useEffect(() => {
    void hydrateFromStorage();
    return sharedRateLimiter.subscribe((notice) => {
      setRateLimitNotice(notice);
    });
  }, [hydrateFromStorage, setRateLimitNotice]);

  // Support launching directly into interactive demo via /app?demo=1
  useEffect(() => {
    if (searchParams.get('demo') === '1' && !demoMode) {
      setDemoMode(true);
      setConfigOpen(false);
    }
  }, [searchParams, demoMode, setDemoMode]);

  useEffect(() => {
    setClientIdDraft(clientId);
    if (!clientId && !demoMode) setConfigOpen(true);
  }, [clientId, demoMode]);

  const handleSaveQuickClientId = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateClientId(clientIdDraft);
    if (!res.valid) {
      setClientIdError(res.error ?? 'Invalid Client ID.');
      return;
    }
    setClientIdError(null);
    setClientId(res.normalized);
    setConfigOpen(false);
  };

  const handleCopyRedirectUri = async () => {
    setCopyError(null);
    const result = await copyTextToClipboard(redirectUri);
    if (result.ok) {
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } else {
      setCopiedUri(false);
      setCopyError(result.error ?? 'Could not copy automatically.');
    }
  };

  const handleEnterDemo = () => {
    setDemoMode(true);
    setConfigOpen(false);
  };

  const handleExitDemo = () => {
    abortRef.current?.abort();
    setDemoMode(false);
    if (searchParams.get('demo')) {
      searchParams.delete('demo');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const sameAccount =
    !demoMode &&
    workspaceMode === 'transfer' &&
    Boolean(
      sourceSession?.profile.accountId &&
        destinationSession?.profile.accountId &&
        sourceSession.profile.accountId === destinationSession.profile.accountId
    );

  const canScan = demoMode
    ? !isScanning && !isTransferring
    : Boolean(clientId) &&
      Boolean(destinationSession) &&
      !sameAccount &&
      !isScanning &&
      !isTransferring &&
      (workspaceMode === 'transfer' ? Boolean(sourceSession) : Boolean(uploadedBackup));

  const requiredDestScopes = useMemo(() => {
    if (comparisonPlan) {
      return getRequiredScopesForPlan(comparisonPlan, selection);
    }
    return computeDestinationScopes({
      selection,
      needsPublicPlaylistWrite: selection.playlists,
    });
  }, [comparisonPlan, selection]);

  const missingDestWriteScopes = useMemo(() => {
    if (demoMode || !destinationSession) return [];
    return checkGrantedScopes(destinationSession.grantedScopes, requiredDestScopes).missing;
  }, [demoMode, destinationSession, requiredDestScopes]);

  const handleScanAndCompare = async () => {
    setUiError(null);

    if (demoMode) {
      setScanState(true, 'Building synthetic demo comparison…');
      try {
        const demoPlan = await buildSyntheticDemoPlan(selection);
        setScanAndPlan(null, demoPlan);
      } finally {
        setScanState(false, '');
      }
      return;
    }

    if (!destinationSession) return;
    setScanState(true, 'Starting library scan…');

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let scanned = scannedSource;
      if (workspaceMode === 'transfer') {
        if (!sourceSession) return;
        scanned = await scanSourceLibrary(client, sourceSession.profile, selection, {
          signal: controller.signal,
          onProgress: (upd) => {
            setScanState(
              true,
              `${upd.detail ?? upd.stage} (${upd.loaded}/${upd.total || '?'})`
            );
          },
        });
      } else {
        if (!uploadedBackup) return;
        scanned = backupDataToScannedLibrary(uploadedBackup, 'backup_fixture');
      }

      setScanState(true, 'Comparing against Destination account…');
      const plan = await buildComparisonPlan(
        client,
        scanned,
        destinationSession.profile,
        selection,
        { signal: controller.signal }
      );
      setScanAndPlan(scanned, plan);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setUiError(
          err instanceof Error
            ? err.message
            : 'Library scan or comparison failed.'
        );
      }
    } finally {
      setScanState(false, '');
    }
  };

  const executeTransfer = async (
    resumeCheckpoint = false,
    resolvedDestMap?: Record<string, string>
  ) => {
    if (!comparisonPlan) return;
    setUiError(null);
    setQuotaHaltNotice(null);
    setReconcilePrompt(null);
    setReauthNeeded(null);
    if (!resumeCheckpoint) {
      resetTransferRunUi();
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setTransferRunning(true);
    setTimeout(() => {
      dashboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);

    if (demoMode) {
      try {
        const { report } = await runSyntheticDemoTransfer({
          plan: comparisonPlan,
          selection,
          signal: controller.signal,
          onProgress: setLiveProgress,
          onCheckpoint: setActiveCheckpoint,
          onLog: appendLog,
        });
        setVerificationReport(report);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setUiError(err instanceof Error ? err.message : 'Demo simulation stopped.');
        }
      } finally {
        setTransferRunning(false);
      }
      return;
    }

    if (!destinationSession) {
      setTransferRunning(false);
      return;
    }

    const effectiveSourceSession: AuthSession =
      workspaceMode === 'transfer' && sourceSession
        ? sourceSession
        : {
            role: 'source',
            clientId,
            accessToken: 'synthetic-backup-source',
            expiresAt: Date.now() + 3_600_000,
            grantedScopes: [...SOURCE_READ_SCOPES],
            profile: {
              accountId: 'backup_fixture',
              id: 'backup_fixture',
              displayName: 'Backup Fixture',
            },
            connectedAt: Date.now(),
          };

    try {
      const result = await runTransfer({
        client,
        clientId,
        sourceSession: effectiveSourceSession,
        destinationSession,
        selection,
        plan: comparisonPlan,
        existingCheckpoint: resumeCheckpoint ? activeCheckpoint : null,
        resolvedDestinationPlaylistMap: resolvedDestMap,
        signal: controller.signal,
        callbacks: {
          onProgress: setLiveProgress,
          onCheckpoint: setActiveCheckpoint,
          onLog: appendLog,
          onQuotaHalt: setQuotaHaltNotice,
          onReauthRequired: (role, message) => setReauthNeeded({ role, message }),
          onReconcileNeeded: setReconcilePrompt,
        },
      });

      if (result.completed) {
        await runVerification(result.checkpoint);
      }
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      setTransferRunning(false);
    }
  };

  const runVerification = async (cp = activeCheckpoint) => {
    if (demoMode || !comparisonPlan || !cp) return;
    setVerifying(true);
    try {
      const { report, checkpoint: updatedCp } = await verifyTransferResult(
        client,
        comparisonPlan,
        cp,
        selection
      );
      setActiveCheckpoint(updatedCp);
      setVerificationReport(report);
    } catch (err) {
      setUiError(
        err instanceof Error ? err.message : 'Verification could not complete.'
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleRetryFailed = async () => {
    if (demoMode || !activeCheckpoint) return;
    setTransferRunning(true);
    try {
      const updated = await retryFailedItemsOnly(client, activeCheckpoint);
      setActiveCheckpoint(updated);
      await runVerification(updated);
    } catch (err) {
      setUiError(err instanceof Error ? err.message : 'Retry failed items error.');
    } finally {
      setTransferRunning(false);
    }
  };

  const handlePauseOrCancel = () => {
    abortRef.current?.abort();
  };

  const handleReconnectRole = async (role: AccountRole) => {
    if (!clientId) return;
    const scopes =
      role === 'source' ? [...SOURCE_READ_SCOPES] : requiredDestScopes;
    await startSpotifyAuth({ clientId, role, scopes });
  };

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        {/* Top Mode & Demo Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Transfer Workspace</h1>
            <p className="mt-1 text-xs text-[#8FA39A]">
              Connect accounts, review a dry-run diff preview, and copy with automatic browser recovery saves.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-full border border-[#22302B] bg-[#111615] p-1 text-xs">
              <button
                type="button"
                onClick={() => setWorkspaceMode('transfer')}
                className={`rounded-full px-3.5 py-1.5 transition ${
                  !demoMode && workspaceMode === 'transfer'
                    ? 'bg-[#1ED760] font-semibold text-[#06120B]'
                    : 'text-[#9BB0A6] hover:text-[#F3F7F5]'
                }`}
              >
                Account Transfer
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceMode('restore')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                  !demoMode && workspaceMode === 'restore'
                    ? 'bg-[#1ED760] font-semibold text-[#06120B]'
                    : 'text-[#9BB0A6] hover:text-[#F3F7F5]'
                }`}
              >
                <FileJson className="h-3.5 w-3.5" />
                Restore from Backup
              </button>
            </div>

            {!demoMode ? (
              <button
                type="button"
                onClick={handleEnterDemo}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#243B34] bg-[#0F1B17] px-3.5 py-2 text-xs font-medium text-[#8BE6AA] transition hover:bg-[#152821]"
              >
                <FlaskConical className="h-3.5 w-3.5 text-[#1ED760]" />
                Try Demo
              </button>
            ) : (
              <button
                type="button"
                onClick={handleExitDemo}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
              >
                <X className="h-3.5 w-3.5" />
                Exit Demo
              </button>
            )}
          </div>
        </div>

        {/* Interactive Demo Banner */}
        {demoMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-500/35 bg-sky-500/10 p-4 text-xs text-sky-100">
            <div className="flex items-start gap-2.5">
              <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              <div>
                <p className="font-semibold text-sky-50">
                  Interactive Demo Mode — Synthetic Accounts Only
                </p>
                <p className="mt-0.5 text-sky-200/85">
                  Click <strong>Compare Libraries (Dry Run)</strong> below to explore the full preview
                  table, playlist name-collision resolver, live transfer progress bars, and final
                  reconciliation report without signing in to Spotify.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExitDemo}
              className="rounded-full border border-sky-300/40 bg-[#0C1821] px-3.5 py-1.5 text-xs font-medium text-sky-100 hover:bg-[#132431]"
            >
              Exit Demo
            </button>
          </div>
        )}

        {/* Collapsible Client ID & Redirect URI Bar (hidden in Demo Mode) */}
        {!demoMode && (
          <div className="overflow-hidden rounded-2xl border border-[#1E2A26] bg-[#111615]">
            <button
              type="button"
              onClick={() => setConfigOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#151C1A]"
            >
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <KeyRound className="h-4 w-4 text-[#1ED760]" />
                <span className="font-semibold text-[#ECF3F0]">Spotify Client ID</span>
                {clientId ? (
                  <>
                    <code className="rounded bg-[#0C1210] px-2 py-0.5 font-mono text-[#7FE2A0]">
                      {clientId.slice(0, 8)}…{clientId.slice(-6)}
                    </code>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        isClientIdVerified
                          ? 'border-[#1E3B2B] bg-[#0F2117] text-[#83E3A4]'
                          : 'border-[#25363E] bg-[#101A20] text-[#8ACCF3]'
                      }`}
                    >
                      {isClientIdVerified ? 'Verified with Spotify' : 'Format saved · Unverified'}
                    </span>
                  </>
                ) : (
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-200">
                    Required before connecting
                  </span>
                )}
              </div>
              <ChevronDown
                className={`h-4 w-4 text-[#879C93] transition-transform ${
                  configOpen ? 'rotate-180 text-[#1ED760]' : ''
                }`}
              />
            </button>

            {configOpen && (
              <div className="border-t border-[#1C2623] px-5 py-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#21302A] bg-[#0B100E] px-3.5 py-2.5">
                  <div>
                    <span className="text-[#80958C]">Exact Redirect URI for Spotify Dashboard: </span>
                    <code className="select-all break-all font-mono text-[#1ED760]">
                      {redirectUri}
                    </code>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyRedirectUri}
                      className="inline-flex items-center gap-1 rounded-full border border-[#273832] bg-[#141D1A] px-2.5 py-1 text-[11px] text-[#DCE8E2] hover:bg-[#1B2723]"
                    >
                      {copiedUri ? <Check className="h-3 w-3 text-[#1ED760]" /> : <Copy className="h-3 w-3" />}
                      {copiedUri ? 'Copied' : 'Copy'}
                    </button>
                    <Link
                      to="/setup"
                      className="inline-flex items-center gap-1 rounded-full border border-[#273832] bg-[#141D1A] px-2.5 py-1 text-[11px] text-[#8ACCF3] hover:bg-[#1B2723]"
                    >
                      <Settings className="h-3 w-3" />
                      Full Guide
                    </Link>
                  </div>
                </div>
                {copyError && (
                  <p role="alert" className="mt-2 text-amber-300">
                    {copyError}
                  </p>
                )}

                <form onSubmit={handleSaveQuickClientId} className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={clientIdDraft}
                    onChange={(e) => {
                      setClientIdDraft(e.target.value);
                      setClientIdError(null);
                    }}
                    placeholder="Paste your 32-character Spotify Client ID"
                    className="flex-1 rounded-xl border border-[#25332E] bg-[#0B100E] px-3.5 py-2 font-mono text-xs text-[#F3F7F5] placeholder-[#60736B] focus:border-[#1ED760] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#1ED760] px-4 py-2 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
                  >
                    Save Client ID
                  </button>
                </form>
                {clientIdError && <p className="mt-2 text-red-300">{clientIdError}</p>}
              </div>
            )}
          </div>
        )}

        {/* Saved Recovery Point Banner */}
        {!demoMode &&
          activeCheckpoint &&
          !isTransferring &&
          activeCheckpoint.status !== 'completed' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#213B30] bg-[#0E1B15] p-4 text-xs">
              <div className="flex items-start gap-2.5">
                <RefreshCcw className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
                <div>
                  <p className="font-semibold text-[#E8F5EE]">
                    Saved Resume Point Found ({activeCheckpoint.status.replace('_', ' ')})
                  </p>
                  <p className="mt-0.5 text-[#90AB9D]">
                    Last updated {new Date(activeCheckpoint.updatedAt).toLocaleTimeString()} · Job{' '}
                    <code className="font-mono">{activeCheckpoint.jobId.slice(0, 8)}</code>. Re-run
                    comparison first if your source library changed, then click Resume.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {comparisonPlan && (
                  <button
                    type="button"
                    onClick={() => void executeTransfer(true)}
                    className="rounded-full bg-[#1ED760] px-4 py-1.5 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
                  >
                    Resume Transfer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void discardActiveCheckpoint()}
                  className="rounded-full border border-[#2E3D37] bg-[#141D1A] px-3 py-1.5 text-xs text-[#C6D5CE] hover:bg-[#1D2824]"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

        {/* Global Error Alert */}
        {uiError && (
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{uiError}</span>
            </div>
            <button
              type="button"
              onClick={() => setUiError(null)}
              className="text-red-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Step 1 & 2: Account Connection */}
        <AccountConnectPanel
          clientId={clientId}
          selection={selection}
          requiredDestinationScopes={requiredDestScopes}
        />

        {/* Step 3: Trigger Dry-Run Library Comparison */}
        {!comparisonPlan && (
          <section className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7D9289]">
                  STEP 3 · PRE-TRANSFER COMPARISON
                </span>
                <h2 className="mt-1 text-base font-semibold text-[#F3F7F5]">
                  Scan & Preview Changes Before Writing
                </h2>
                <p className="mt-1 text-xs text-[#8FA39A]">
                  BeatHop inspects your selected categories, checks what already exists in
                  Destination, and shows exact transfer counts with zero modifications.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleScanAndCompare()}
                disabled={!canScan}
                className="inline-flex items-center gap-2 rounded-full bg-[#1ED760] px-5 py-2.5 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Scanning…
                  </>
                ) : (
                  <>
                    <ScanSearch className="h-4 w-4" />
                    Compare Libraries (Dry Run)
                  </>
                )}
              </button>
            </div>

            {isScanning && scanStatusText && (
              <p className="mt-3 font-mono text-xs text-[#8CE5A9]">{scanStatusText}</p>
            )}
          </section>
        )}

        {/* Dry-Run Preview & Conflict Resolver */}
        {comparisonPlan && (
          <ComparisonPreview
            plan={comparisonPlan}
            scannedSource={scannedSource}
            selection={selection}
            disabled={isTransferring || isScanning || sameAccount}
            missingWriteScopes={missingDestWriteScopes}
            inlineError={uiError}
            onToggleCategory={toggleCategory}
            onUpdatePlan={setComparisonPlan}
            onRecompare={() => void handleScanAndCompare()}
            onGrantWriteScopes={() => void handleReconnectRole('destination')}
            onStartTransfer={() => void executeTransfer(false)}
          />
        )}

        {/* Live Transfer Progress & Verification Dashboard */}
        <div ref={dashboardRef}>
          <TransferDashboard
          isTransferring={isTransferring}
          isVerifying={isVerifying}
          checkpoint={activeCheckpoint}
          progress={liveProgress}
          rateLimitNotice={rateLimitNotice}
          quotaHaltNotice={quotaHaltNotice}
          reconcilePrompt={reconcilePrompt}
          reauthNeeded={reauthNeeded}
          verificationReport={verificationReport}
          logs={logs}
          onPause={handlePauseOrCancel}
          onResume={(resolvedMap) => void executeTransfer(true, resolvedMap)}
          onCancel={handlePauseOrCancel}
          onVerify={() => void runVerification()}
          onRetryFailed={() => void handleRetryFailed()}
          onReconnectRole={(role) => void handleReconnectRole(role)}
          />
        </div>

        {/* Workspace Privacy Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#18221F] pt-5 text-xs text-[#7D9188]">
          <span>
            Sign-in tokens stay only in this browser tab. Temporary recovery saves expire
            automatically after 24 hours.
          </span>
          <button
            type="button"
            onClick={() => void wipeAllData()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#2B2222] bg-[#141010] px-3.5 py-1.5 text-xs text-[#D6AEAE] hover:bg-[#1E1616]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Local Data
          </button>
        </div>
      </main>
    </div>
  );
}
