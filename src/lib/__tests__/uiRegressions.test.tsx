import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from '../../entry-server';
import { AccountConnectPanel } from '../../components/AccountConnectPanel';
import { CompareSection } from '../../components/CompareSection';
import { SetupPage } from '../../pages/SetupPage';
import { SupportPage } from '../../pages/SupportPage';
import { GUIDE_PATH } from '../seoConfig';
import { useAppStore } from '../../store/useAppStore';
import { createSyntheticBackupFixture, validateBackupJsonText } from '../backup/backupValidator';
import { copyTextToClipboard } from '../clipboard';
import { buildSyntheticDemoPlan, runSyntheticDemoTransfer } from '../demo/demoEngine';
import { clearAllLocalData } from '../storage/localPrefs';
import {
  getSavedWorkspaceMode,
  loadSessionBackup,
  saveSessionBackup,
  setAuthSession,
} from '../storage/sessionStorage';

const VALID_CLIENT_ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('Sanity Bug Fixes & UX Regressions (BUG-01, BUG-02, Badges, Clipboard, Demo)', () => {
  beforeEach(async () => {
    await clearAllLocalData();
    await useAppStore.getState().wipeAllData();
  });

  it('BUG-01: preserves Restore mode and validated backup across page reloads / OAuth redirects', async () => {
    const store = useAppStore.getState();
    store.setWorkspaceMode('restore');

    const fixture = createSyntheticBackupFixture();
    const validated = validateBackupJsonText(JSON.stringify(fixture));
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    store.setUploadedBackup(validated.data, validated.summary, null, 'my-library.json');

    // Confirm persisted in sessionStorage
    expect(getSavedWorkspaceMode()).toBe('restore');
    const persisted = loadSessionBackup();
    expect(persisted.data?.likedSongs).toHaveLength(3);
    expect(persisted.fileName).toBe('my-library.json');

    // Simulate full page reload by clearing in-memory Zustand fields then re-hydrating
    useAppStore.setState({
      workspaceMode: 'transfer',
      uploadedBackup: null,
      uploadedBackupSummary: null,
      uploadedBackupFileName: null,
    });

    await useAppStore.getState().hydrateFromStorage();

    const hydrated = useAppStore.getState();
    expect(hydrated.workspaceMode).toBe('restore');
    expect(hydrated.uploadedBackup?.likedSongs).toHaveLength(3);
    expect(hydrated.uploadedBackupSummary?.playlists).toBe(1);
    expect(hydrated.uploadedBackupFileName).toBe('my-library.json');
  });

  it('BUG-01 fallback: handles sessionStorage quota error gracefully with re-upload notice', () => {
    const fixture = createSyntheticBackupFixture();
    const validated = validateBackupJsonText(JSON.stringify(fixture));
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    const originalSetItem = Storage.prototype.setItem;
    let firstCall = true;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (key === 'beathop_restore_backup_session' && firstCall) {
        firstCall = false;
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      }
      return originalSetItem.call(this, key, value);
    });

    const saveRes = saveSessionBackup(validated.data, validated.summary, 'huge-backup.json');
    spy.mockRestore();

    expect(saveRes.persistedInline).toBe(false);
    const reloaded = loadSessionBackup();
    expect(reloaded.data).toBeNull();
    expect(reloaded.reuploadNotice).toMatch(/huge-backup\.json/i);
  });

  it('BUG-02: skipping Setup Steps 1 & 2 and saving a valid Client ID shows 1 of 3 complete (not 3 of 3) and distinguishes format-saved vs Spotify-verified', () => {
    const { unmount } = render(
      <MemoryRouter>
        <SetupPage />
      </MemoryRouter>
    );

    expect(screen.getByText('0 of 3 complete')).toBeInTheDocument();

    // Open Step 3 directly, skipping Steps 1 & 2
    fireEvent.click(screen.getByText('Paste your Spotify Client ID'));
    const input = screen.getByPlaceholderText(/Paste your 32-character Client ID/i);
    fireEvent.change(input, { target: { value: VALID_CLIENT_ID } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Continue/i }));

    unmount();

    // Re-open SetupPage: MUST report "1 of 3 complete", NOT "3 of 3 complete"!
    const { unmount: unmount2 } = render(
      <MemoryRouter>
        <SetupPage />
      </MemoryRouter>
    );
    expect(screen.getByText('1 of 3 complete')).toBeInTheDocument();
    expect(screen.getByText(/Format saved/i)).toBeInTheDocument();
    unmount2();

    // Now simulate successful Spotify OAuth profile verification under that exact Client ID
    setAuthSession({
      role: 'source',
      clientId: VALID_CLIENT_ID,
      accessToken: 'tok-ok',
      expiresAt: Date.now() + 3_600_000,
      grantedScopes: ['user-library-read'],
      profile: { accountId: 'acct-1', id: 'acct-1', displayName: 'Tester' },
      connectedAt: Date.now(),
    });
    useAppStore.getState().refreshSessions();

    render(
      <MemoryRouter>
        <SetupPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Verified with Spotify')).toBeInTheDocument();
  });

  it('shows Backup validated badge ONLY after a valid backup is loaded', () => {
    useAppStore.getState().setWorkspaceMode('restore');

    render(
      <MemoryRouter>
        <AccountConnectPanel
          clientId={VALID_CLIENT_ID}
          selection={{
            likedSongs: true,
            playlists: true,
            savedAlbums: true,
            followedArtists: true,
            savedShows: true,
          }}
        />
      </MemoryRouter>
    );

    // Before loading any backup: must NOT display "Backup validated"
    expect(screen.queryByText('Backup validated')).not.toBeInTheDocument();
    expect(screen.getByText('JSON file (max 10 MB)')).toBeInTheDocument();

    // Click "Load Sample Backup" -> now "Backup validated" appears
    fireEvent.click(screen.getByRole('button', { name: /Load Sample Backup/i }));
    expect(screen.getByText('Backup validated')).toBeInTheDocument();
  });

  it('surfaces explicit error feedback when clipboard copy fails', async () => {
    const origClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) },
      configurable: true,
    });
    document.execCommand = vi.fn().mockReturnValue(false);

    const directRes = await copyTextToClipboard('http://127.0.0.1:5173/callback');
    expect(directRes.ok).toBe(false);
    expect(directRes.error).toMatch(/copy it manually/i);

    render(
      <MemoryRouter>
        <SetupPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /^Copy$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/copy it manually/i);
    });

    Object.defineProperty(navigator, 'clipboard', {
      value: origClipboard,
      configurable: true,
    });
  });

  it('runs Interactive Demo Mode end-to-end with synthetic conflict & reconciliation report without network calls', async () => {
    const selection = {
      likedSongs: true,
      playlists: true,
      savedAlbums: true,
      followedArtists: true,
      savedShows: true,
    };
    const plan = await buildSyntheticDemoPlan(selection);
    expect(plan.categories.likedSongs.toTransferCount).toBe(102);
    expect(plan.playlists.some((p) => p.conflictCandidates.length === 2)).toBe(true);
    expect(plan.playlists.some((p) => p.accessibility === 'editorial_404')).toBe(true);

    const logs: string[] = [];
    const { checkpoint, report } = await runSyntheticDemoTransfer({
      plan,
      selection,
      stepDelayMs: 0,
      onProgress: () => {},
      onCheckpoint: () => {},
      onLog: (entry) => logs.push(entry.message),
    });

    expect(checkpoint.status).toBe('completed');
    expect(report.status).toBe('verified');
    expect(report.categories.likedSongs.verifiedAdded).toBe(102);
    expect(report.categories.playlists.verifiedAdded).toBe(4);
    expect(logs.length).toBeGreaterThan(2);
  });

  it('swaps Source and Destination accounts cleanly in sessionStorage and Zustand store', () => {
    setAuthSession({
      role: 'source',
      clientId: VALID_CLIENT_ID,
      accessToken: 'tok-A',
      expiresAt: Date.now() + 3_600_000,
      grantedScopes: ['user-library-read'],
      profile: { accountId: 'acct-A', id: 'acct-A', displayName: 'Account A' },
      connectedAt: Date.now(),
    });
    setAuthSession({
      role: 'destination',
      clientId: VALID_CLIENT_ID,
      accessToken: 'tok-B',
      expiresAt: Date.now() + 3_600_000,
      grantedScopes: ['user-library-read', 'user-library-modify'],
      profile: { accountId: 'acct-B', id: 'acct-B', displayName: 'Account B' },
      connectedAt: Date.now(),
    });
    useAppStore.getState().refreshSessions();

    useAppStore.getState().swapAccounts();

    const state = useAppStore.getState();
    expect(state.sourceSession?.profile.accountId).toBe('acct-B');
    expect(state.sourceSession?.role).toBe('source');
    expect(state.destinationSession?.profile.accountId).toBe('acct-A');
    expect(state.destinationSession?.role).toBe('destination');
  });

  it('renders CompareSection with BeatHop at $0 forever alongside competitor columns', () => {
    render(
      <MemoryRouter>
        <CompareSection showCta />
      </MemoryRouter>
    );

    expect(screen.getByText('Why not the others?')).toBeInTheDocument();
    expect(screen.getByText('$0 forever')).toBeInTheDocument();
    expect(screen.getByText('Unlimited (full library)')).toBeInTheDocument();
    expect(screen.getByText('TuneFerry')).toBeInTheDocument();
    expect(screen.getByText('TuneMyMusic')).toBeInTheDocument();
    expect(screen.getByText('Soundiiz')).toBeInTheDocument();
    expect(screen.getByText('FreeYourMusic')).toBeInTheDocument();
  });

  it('renders SupportPage wired to ko-fi.com/pumpumpum with $2 default coffee and interactive tier picker', () => {
    render(
      <MemoryRouter>
        <SupportPage />
      </MemoryRouter>
    );

    const kofiLink = screen.getByRole('link', { name: /Support \$2 on Ko-fi \(1 Coffee\)/i });
    expect(kofiLink).toHaveAttribute('href', 'https://ko-fi.com/pumpumpum');
    expect(screen.getByText('https://ko-fi.com/pumpumpum')).toBeInTheDocument();
    expect(screen.getByText('GrabPay')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /3 Coffees/i }));
    expect(
      screen.getByRole('link', { name: /Support \$6 on Ko-fi \(3 Coffees\)/i })
    ).toHaveAttribute('href', 'https://ko-fi.com/pumpumpum');
  });

  it('pre-renders static HTML and structured JSON-LD metadata for search engines and AI crawlers', () => {
    const home = renderRoute('/');
    expect(home.html).toContain('100% Free');
    expect(home.html).toContain('Why not the others?');
    expect(home.head).toContain('<link rel="canonical" href="https://beathop.pages.dev/" />');
    expect(home.head).toContain('https://beathop.pages.dev/og-image.png');
    expect(home.head).toContain('"@type":"WebApplication"');
    expect(home.head).toContain('"@type":"FAQPage"');

    const guide = renderRoute(GUIDE_PATH);
    expect(guide.html).toContain('How to Transfer Spotify Liked Songs');
    expect(guide.head).toContain(`href="https://beathop.pages.dev${GUIDE_PATH}"`);
    expect(guide.head).toContain('"@type":"Article"');
    expect(guide.head).toContain('"@type":"HowTo"');

    const callback = renderRoute('/callback');
    expect(callback.head).toContain('content="noindex, nofollow"');
  });
});
