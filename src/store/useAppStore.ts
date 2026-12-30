import { create } from 'zustand';
import type {
  AccountRole,
  AuthSession,
  BeatHopBackupData,
  CategoryLiveProgress,
  CategorySelection,
  ComparisonPlan,
  QuotaHaltNotice,
  RateLimitNotice,
  ReconcilePrompt,
  SanitizedLogEntry,
  ScannedSourceLibrary,
  TransferCategory,
  TransferCheckpoint,
  VerificationReport,
} from '../types/spotify';
import { changeClientIdSafely } from '../lib/auth/accountManager';
import type { RecomputedBackupSummary } from '../lib/backup/backupValidator';
import {
  deleteCheckpoint,
  getLatestActiveCheckpoint,
} from '../lib/storage/indexedDb';
import {
  clearAllLocalData,
  getSavedClientId,
} from '../lib/storage/localPrefs';
import {
  clearAuthSession,
  clearSessionBackup,
  getAuthSession,
  getSavedWorkspaceMode,
  getVerifiedClientId,
  loadSessionBackup,
  saveSessionBackup,
  setAuthSession,
  setSavedWorkspaceMode,
  type PersistedWorkspaceMode,
} from '../lib/storage/sessionStorage';

export type WorkspaceMode = PersistedWorkspaceMode;

export interface AppState {
  clientId: string;
  verifiedClientId: string;
  sourceSession: AuthSession | null;
  destinationSession: AuthSession | null;
  workspaceMode: WorkspaceMode;
  demoMode: boolean;
  selection: CategorySelection;

  // Scan & Comparison state
  isScanning: boolean;
  scanStatusText: string;
  scannedSource: ScannedSourceLibrary | null;
  comparisonPlan: ComparisonPlan | null;

  // Backup/Restore fixture state (persisted across reloads/OAuth redirects in sessionStorage)
  uploadedBackup: BeatHopBackupData | null;
  uploadedBackupSummary: RecomputedBackupSummary | null;
  uploadedBackupFileName: string | null;
  uploadedBackupError: string | null;
  backupReuploadNotice: string | null;

  // Live Transfer & Verification state
  isTransferring: boolean;
  isVerifying: boolean;
  activeCheckpoint: TransferCheckpoint | null;
  liveProgress: Record<TransferCategory, CategoryLiveProgress> | null;
  rateLimitNotice: RateLimitNotice | null;
  quotaHaltNotice: QuotaHaltNotice | null;
  reconcilePrompt: ReconcilePrompt | null;
  reauthNeeded: { role: AccountRole; message: string } | null;
  verificationReport: VerificationReport | null;
  logs: SanitizedLogEntry[];
  uiError: string | null;

  // Actions
  hydrateFromStorage: () => Promise<void>;
  setClientId: (rawId: string) => void;
  refreshSessions: () => void;
  disconnectAccount: (role: AccountRole) => void;
  swapAccounts: () => void;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setDemoMode: (enabled: boolean) => void;
  toggleCategory: (category: TransferCategory) => void;
  setScanState: (isScanning: boolean, statusText?: string) => void;
  setScanAndPlan: (scanned: ScannedSourceLibrary | null, plan: ComparisonPlan | null) => void;
  setComparisonPlan: (plan: ComparisonPlan | null) => void;
  setUploadedBackup: (
    data: BeatHopBackupData | null,
    summary: RecomputedBackupSummary | null,
    error?: string | null,
    fileName?: string | null
  ) => void;
  setTransferRunning: (running: boolean) => void;
  setVerifying: (verifying: boolean) => void;
  setActiveCheckpoint: (checkpoint: TransferCheckpoint | null) => void;
  setLiveProgress: (progress: Record<TransferCategory, CategoryLiveProgress> | null) => void;
  setRateLimitNotice: (notice: RateLimitNotice | null) => void;
  setQuotaHaltNotice: (notice: QuotaHaltNotice | null) => void;
  setReconcilePrompt: (prompt: ReconcilePrompt | null) => void;
  setReauthNeeded: (info: { role: AccountRole; message: string } | null) => void;
  setVerificationReport: (report: VerificationReport | null) => void;
  appendLog: (entry: SanitizedLogEntry) => void;
  setUiError: (error: string | null) => void;
  discardActiveCheckpoint: () => Promise<void>;
  resetTransferRunUi: () => void;
  wipeAllData: () => Promise<void>;
}

const DEFAULT_SELECTION: CategorySelection = {
  likedSongs: true,
  playlists: true,
  savedAlbums: true,
  followedArtists: true,
  savedShows: true,
};

const initialBackup = loadSessionBackup();

export const useAppStore = create<AppState>((set, get) => ({
  clientId: getSavedClientId(),
  verifiedClientId: getVerifiedClientId(),
  sourceSession: getAuthSession('source'),
  destinationSession: getAuthSession('destination'),
  workspaceMode: getSavedWorkspaceMode(),
  demoMode: false,
  selection: { ...DEFAULT_SELECTION },

  isScanning: false,
  scanStatusText: '',
  scannedSource: null,
  comparisonPlan: null,

  uploadedBackup: initialBackup.data,
  uploadedBackupSummary: initialBackup.summary,
  uploadedBackupFileName: initialBackup.fileName,
  uploadedBackupError: null,
  backupReuploadNotice: initialBackup.reuploadNotice,

  isTransferring: false,
  isVerifying: false,
  activeCheckpoint: null,
  liveProgress: null,
  rateLimitNotice: null,
  quotaHaltNotice: null,
  reconcilePrompt: null,
  reauthNeeded: null,
  verificationReport: null,
  logs: [],
  uiError: null,

  hydrateFromStorage: async () => {
    const clientId = getSavedClientId();
    const verifiedClientId = getVerifiedClientId();
    const sourceSession = getAuthSession('source');
    const destinationSession = getAuthSession('destination');
    const workspaceMode = getSavedWorkspaceMode();
    const restoredBackup = loadSessionBackup();
    const activeCheckpoint = await getLatestActiveCheckpoint(clientId || undefined);
    set({
      clientId,
      verifiedClientId,
      sourceSession,
      destinationSession,
      workspaceMode,
      uploadedBackup: restoredBackup.data,
      uploadedBackupSummary: restoredBackup.summary,
      uploadedBackupFileName: restoredBackup.fileName,
      backupReuploadNotice: restoredBackup.reuploadNotice,
      activeCheckpoint,
      reconcilePrompt: activeCheckpoint?.reconcilePrompt ?? null,
    });
  },

  setClientId: (rawId: string) => {
    const normalized = changeClientIdSafely(rawId);
    set({
      clientId: normalized,
      verifiedClientId: '',
      sourceSession: null,
      destinationSession: null,
      scannedSource: null,
      comparisonPlan: null,
      verificationReport: null,
      uiError: null,
    });
  },

  refreshSessions: () => {
    const sourceSession = getAuthSession('source');
    const destinationSession = getAuthSession('destination');
    const verifiedClientId = getVerifiedClientId();
    const currentReauth = get().reauthNeeded;
    const clearedReauth =
      currentReauth &&
      ((currentReauth.role === 'source' && sourceSession) ||
        (currentReauth.role === 'destination' && destinationSession))
        ? null
        : currentReauth;
    set({
      sourceSession,
      destinationSession,
      verifiedClientId,
      reauthNeeded: clearedReauth,
    });
  },

  disconnectAccount: (role: AccountRole) => {
    clearAuthSession(role);
    set((state) => ({
      sourceSession: role === 'source' ? null : state.sourceSession,
      destinationSession: role === 'destination' ? null : state.destinationSession,
      scannedSource: role === 'source' ? null : state.scannedSource,
      comparisonPlan: null,
      verificationReport: null,
    }));
  },

  swapAccounts: () => {
    const { sourceSession, destinationSession } = get();
    if (!sourceSession && !destinationSession) return;

    const nextSource: AuthSession | null = destinationSession
      ? { ...destinationSession, role: 'source' }
      : null;
    const nextDest: AuthSession | null = sourceSession
      ? { ...sourceSession, role: 'destination' }
      : null;

    if (nextSource) {
      setAuthSession(nextSource);
    } else {
      clearAuthSession('source');
    }

    if (nextDest) {
      setAuthSession(nextDest);
    } else {
      clearAuthSession('destination');
    }

    set({
      sourceSession: nextSource,
      destinationSession: nextDest,
      scannedSource: null,
      comparisonPlan: null,
      verificationReport: null,
      uiError: null,
    });
  },

  setWorkspaceMode: (mode: WorkspaceMode) => {
    setSavedWorkspaceMode(mode);
    set({
      workspaceMode: mode,
      demoMode: false,
      comparisonPlan: null,
      verificationReport: null,
      uiError: null,
    });
  },

  setDemoMode: (enabled: boolean) => {
    set({
      demoMode: enabled,
      scannedSource: null,
      comparisonPlan: null,
      liveProgress: null,
      verificationReport: null,
      quotaHaltNotice: null,
      rateLimitNotice: null,
      reconcilePrompt: null,
      reauthNeeded: null,
      logs: [],
      uiError: null,
    });
  },

  toggleCategory: (category: TransferCategory) => {
    set((state) => {
      const nextVal = !state.selection[category];
      const nextSelection = {
        ...state.selection,
        [category]: nextVal,
      };
      // Keep the existing comparisonPlan intact when unchecking (or toggling already-scanned categories).
      // Only clear if the user turns ON a category that wasn't scanned at all in the current plan.
      const existingPlan = state.comparisonPlan;
      let nextPlan = existingPlan;
      if (existingPlan && nextVal) {
        const wasSkipped =
          category !== 'playlists'
            ? existingPlan.comparisonStrategy[category] === 'skipped' &&
              existingPlan.categories[category].sourceCount === 0
            : existingPlan.playlists.length === 0 &&
              existingPlan.categories.playlists.sourceCount === 0;
        if (wasSkipped) {
          nextPlan = null;
        }
      }
      return {
        selection: nextSelection,
        comparisonPlan: nextPlan,
      };
    });
  },

  setScanState: (isScanning: boolean, statusText = '') =>
    set({ isScanning, scanStatusText: statusText }),

  setScanAndPlan: (scannedSource, comparisonPlan) =>
    set({ scannedSource, comparisonPlan, verificationReport: null, uiError: null }),

  setComparisonPlan: (comparisonPlan) => set({ comparisonPlan }),

  setUploadedBackup: (
    uploadedBackup,
    uploadedBackupSummary,
    uploadedBackupError = null,
    fileName = null
  ) => {
    if (uploadedBackup && uploadedBackupSummary) {
      saveSessionBackup(
        uploadedBackup,
        uploadedBackupSummary,
        fileName ?? (uploadedBackup.synthetic ? 'synthetic-fixture.json' : 'backup.json')
      );
    } else if (!uploadedBackupError) {
      clearSessionBackup();
    }
    set({
      uploadedBackup,
      uploadedBackupSummary,
      uploadedBackupFileName:
        uploadedBackup && uploadedBackupSummary
          ? (fileName ?? (uploadedBackup.synthetic ? 'synthetic-fixture.json' : 'backup.json'))
          : null,
      uploadedBackupError,
      backupReuploadNotice: null,
      comparisonPlan: null,
    });
  },

  setTransferRunning: (isTransferring) => set({ isTransferring }),
  setVerifying: (isVerifying) => set({ isVerifying }),
  setActiveCheckpoint: (activeCheckpoint) => set({ activeCheckpoint }),
  setLiveProgress: (liveProgress) => set({ liveProgress }),
  setRateLimitNotice: (rateLimitNotice) => set({ rateLimitNotice }),
  setQuotaHaltNotice: (quotaHaltNotice) => set({ quotaHaltNotice }),
  setReconcilePrompt: (reconcilePrompt) => set({ reconcilePrompt }),
  setReauthNeeded: (reauthNeeded) => set({ reauthNeeded }),
  setVerificationReport: (verificationReport) => set({ verificationReport }),

  appendLog: (entry) =>
    set((state) => ({
      logs: [...state.logs.slice(-249), entry],
    })),

  setUiError: (uiError) => set({ uiError }),

  discardActiveCheckpoint: async () => {
    const cp = get().activeCheckpoint;
    if (cp) {
      await deleteCheckpoint(cp.jobId);
    }
    set({
      activeCheckpoint: null,
      reconcilePrompt: null,
      quotaHaltNotice: null,
      liveProgress: null,
    });
  },

  resetTransferRunUi: () =>
    set({
      liveProgress: null,
      rateLimitNotice: null,
      quotaHaltNotice: null,
      reconcilePrompt: null,
      reauthNeeded: null,
      verificationReport: null,
      logs: [],
      uiError: null,
    }),

  wipeAllData: async () => {
    await clearAllLocalData();
    set({
      clientId: '',
      verifiedClientId: '',
      sourceSession: null,
      destinationSession: null,
      workspaceMode: 'transfer',
      demoMode: false,
      scannedSource: null,
      comparisonPlan: null,
      uploadedBackup: null,
      uploadedBackupSummary: null,
      uploadedBackupFileName: null,
      uploadedBackupError: null,
      backupReuploadNotice: null,
      activeCheckpoint: null,
      liveProgress: null,
      rateLimitNotice: null,
      quotaHaltNotice: null,
      reconcilePrompt: null,
      reauthNeeded: null,
      verificationReport: null,
      logs: [],
      uiError: null,
    });
  },
}));
