import type {
  AuthSession,
  CategoryLiveProgress,
  CategorySelection,
  ComparisonPlan,
  SanitizedLogEntry,
  TransferCategory,
  TransferCheckpoint,
  VerificationReport,
} from '../../types/spotify';
import { SOURCE_READ_SCOPES } from '../auth/pkce';
import { sleepAbortable } from '../spotify/rateLimiter';
import { computePlanHash, estimatePlanWorkload, summarizePlaylistCategory } from '../transfer/comparisonEngine';

export const DEMO_SOURCE_SESSION: AuthSession = {
  role: 'source',
  clientId: 'demo0000000000000000000000000000',
  accessToken: 'demo-source-no-api-call',
  expiresAt: Date.now() + 86_400_000,
  grantedScopes: [...SOURCE_READ_SCOPES],
  profile: {
    accountId: 'demo_source_acct_01',
    id: 'demo_source_acct_01',
    displayName: 'Alex — Old Account (Demo)',
  },
  connectedAt: Date.now(),
};

export const DEMO_DESTINATION_SESSION: AuthSession = {
  role: 'destination',
  clientId: 'demo0000000000000000000000000000',
  accessToken: 'demo-dest-no-api-call',
  expiresAt: Date.now() + 86_400_000,
  grantedScopes: [
    ...SOURCE_READ_SCOPES,
    'user-library-modify',
    'user-follow-modify',
    'playlist-modify-private',
    'playlist-modify-public',
  ],
  profile: {
    accountId: 'demo_dest_acct_02',
    id: 'demo_dest_acct_02',
    displayName: 'Alex — New Account (Demo)',
  },
  connectedAt: Date.now(),
};

function makeSyntheticUris(prefix: 'track' | 'album' | 'artist' | 'show', count: number, offset = 1): string[] {
  return Array.from({ length: count }, (_, i) =>
    `spotify:${prefix}:${String(offset + i).padStart(22, '0')}`
  );
}

export async function buildSyntheticDemoPlan(
  selection: CategorySelection
): Promise<ComparisonPlan> {
  const likedMissing = selection.likedSongs ? makeSyntheticUris('track', 102, 100) : [];
  const albumMissing = selection.savedAlbums ? makeSyntheticUris('album', 14, 200) : [];
  const artistMissing = selection.followedArtists ? makeSyntheticUris('artist', 24, 300) : [];
  const showMissing = selection.savedShows ? makeSyntheticUris('show', 5, 400) : [];

  const focusUris = makeSyntheticUris('track', 42, 1000);
  const workoutUris = makeSyntheticUris('track', 25, 2000);
  const roadtripUris = makeSyntheticUris('track', 18, 3000);

  const playlists: ComparisonPlan['playlists'] = selection.playlists
    ? [
        {
          sourcePlaylistId: 'demo-pl-focus',
          sourceUri: 'spotify:playlist:demoplfocus00000000001',
          sourceName: 'Late Night Focus (Demo)',
          sourceDescription: 'Synthetic demo playlist with 1 skipped local MP3.',
          accessibility: 'owned',
          isCollaborative: false,
          selected: true,
          action: 'copy',
          makePublic: false,
          conflictCandidates: [],
          conflictResolution: 'create_copy',
          totalSourceItems: 42,
          alreadyExistsCount: 0,
          orderedValidUris: focusUris,
          urisToWrite: focusUris,
          skippedCount: 1,
        },
        {
          sourcePlaylistId: 'demo-pl-workout',
          sourceUri: 'spotify:playlist:demoplworkout000000002',
          sourceName: 'Workout Hits (Demo)',
          sourceDescription: 'Demonstrates safe name-collision handling.',
          accessibility: 'owned',
          isCollaborative: false,
          selected: true,
          action: 'copy',
          makePublic: false,
          conflictCandidates: [
            {
              id: 'dest-existing-wk-1',
              uri: 'spotify:playlist:destexistingwk00000001',
              name: 'Workout Hits (Demo)',
              ownerId: 'demo_dest_acct_02',
              isPublic: false,
              isCollaborative: false,
              snapshotId: 'demo-snap-1',
              total: 12,
            },
            {
              id: 'dest-existing-wk-2',
              uri: 'spotify:playlist:destexistingwk00000002',
              name: 'Workout Hits (Demo)',
              ownerId: 'demo_dest_acct_02',
              isPublic: false,
              isCollaborative: false,
              snapshotId: 'demo-snap-2',
              total: 8,
            },
          ],
          conflictResolution: 'create_copy',
          totalSourceItems: 25,
          alreadyExistsCount: 0,
          orderedValidUris: workoutUris,
          urisToWrite: workoutUris,
          skippedCount: 0,
        },
        {
          sourcePlaylistId: 'demo-pl-collab',
          sourceUri: 'spotify:playlist:demoplcollab0000000003',
          sourceName: 'Roadtrip Collab (Demo)',
          sourceDescription: 'Synthetic collaborative playlist copied independently.',
          accessibility: 'collaborative',
          isCollaborative: true,
          selected: true,
          action: 'copy',
          makePublic: false,
          conflictCandidates: [],
          conflictResolution: 'create_copy',
          totalSourceItems: 18,
          alreadyExistsCount: 0,
          orderedValidUris: roadtripUris,
          urisToWrite: roadtripUris,
          skippedCount: 0,
        },
        {
          sourcePlaylistId: 'demo-pl-editorial',
          sourceUri: 'spotify:playlist:demopledit000000000004',
          sourceName: 'Today’s Top Mix (Editorial Demo)',
          sourceDescription: 'Synthetic Spotify editorial playlist.',
          accessibility: 'editorial_404',
          isCollaborative: false,
          selected: true,
          action: 'follow',
          makePublic: false,
          conflictCandidates: [],
          conflictResolution: 'create_copy',
          totalSourceItems: 0,
          alreadyExistsCount: 0,
          orderedValidUris: [],
          urisToWrite: [],
          skippedCount: 0,
        },
      ]
    : [];

  const categories: ComparisonPlan['categories'] = {
    likedSongs: {
      category: 'likedSongs',
      sourceCount: selection.likedSongs ? 128 : 0,
      alreadyExistsCount: selection.likedSongs ? 24 : 0,
      toTransferCount: likedMissing.length,
      unavailableCount: selection.likedSongs ? 2 : 0,
      missingUris: likedMissing,
    },
    playlists: summarizePlaylistCategory(playlists, selection.playlists ? 1 : 0),
    savedAlbums: {
      category: 'savedAlbums',
      sourceCount: selection.savedAlbums ? 18 : 0,
      alreadyExistsCount: selection.savedAlbums ? 4 : 0,
      toTransferCount: albumMissing.length,
      unavailableCount: 0,
      missingUris: albumMissing,
    },
    followedArtists: {
      category: 'followedArtists',
      sourceCount: selection.followedArtists ? 32 : 0,
      alreadyExistsCount: selection.followedArtists ? 8 : 0,
      toTransferCount: artistMissing.length,
      unavailableCount: 0,
      missingUris: artistMissing,
    },
    savedShows: {
      category: 'savedShows',
      sourceCount: selection.savedShows ? 6 : 0,
      alreadyExistsCount: selection.savedShows ? 1 : 0,
      toTransferCount: showMissing.length,
      unavailableCount: 0,
      missingUris: showMissing,
    },
  };

  const { estimatedRequests, estimatedSeconds } = estimatePlanWorkload(categories, playlists);
  const planHash = await computePlanHash(
    DEMO_SOURCE_SESSION.profile.accountId,
    DEMO_DESTINATION_SESSION.profile.accountId,
    categories,
    playlists
  );

  return {
    planHash,
    sourceAccountId: DEMO_SOURCE_SESSION.profile.accountId,
    destinationAccountId: DEMO_DESTINATION_SESSION.profile.accountId,
    categories,
    playlists,
    estimatedRequests,
    estimatedSeconds,
    comparisonStrategy: {
      likedSongs: selection.likedSongs ? 'contains' : 'skipped',
      savedAlbums: selection.savedAlbums ? 'contains' : 'skipped',
      followedArtists: selection.followedArtists ? 'contains' : 'skipped',
      savedShows: selection.savedShows ? 'contains' : 'skipped',
    },
    createdAt: Date.now(),
    skippedDuringScan: [
      ...(selection.likedSongs
        ? [
            {
              category: 'likedSongs' as const,
              itemName: 'Demo Local Song.mp3',
              reason: 'Local file cannot be transferred via Spotify Web API',
            },
            {
              category: 'likedSongs' as const,
              itemName: 'Unavailable Region Track (Demo)',
              reason: 'Track unavailable or removed on Spotify',
            },
          ]
        : []),
      ...(selection.playlists
        ? [
            {
              category: 'playlists' as const,
              containerName: 'Late Night Focus (Demo)',
              itemName: 'Voice Memo Beat.wav',
              reason: 'Local file cannot be added via Spotify Web API',
            },
          ]
        : []),
    ],
  };
}

function demoLog(level: SanitizedLogEntry['level'], message: string): SanitizedLogEntry {
  return {
    id: `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    level,
    message,
  };
}

/**
 * Runs a completely synthetic in-memory transfer simulation (no network requests, no IndexedDB writes).
 */
export async function runSyntheticDemoTransfer(params: {
  plan: ComparisonPlan;
  selection: CategorySelection;
  stepDelayMs?: number;
  signal?: AbortSignal;
  onProgress: (progress: Record<TransferCategory, CategoryLiveProgress>) => void;
  onCheckpoint: (cp: TransferCheckpoint) => void;
  onLog: (entry: SanitizedLogEntry) => void;
}): Promise<{ checkpoint: TransferCheckpoint; report: VerificationReport }> {
  const { plan, selection, signal, onProgress, onCheckpoint, onLog } = params;
  const delay = params.stepDelayMs ?? 180;

  const cats: TransferCategory[] = [
    'likedSongs',
    'savedAlbums',
    'followedArtists',
    'savedShows',
    'playlists',
  ];

  const progress = {} as Record<TransferCategory, CategoryLiveProgress>;
  for (const cat of cats) {
    progress[cat] = {
      category: cat,
      status: selection[cat] && plan.categories[cat].toTransferCount > 0 ? 'pending' : 'completed',
      transferred: 0,
      total: selection[cat] ? plan.categories[cat].toTransferCount : 0,
      alreadyExists: selection[cat] ? plan.categories[cat].alreadyExistsCount : 0,
      skipped: plan.skippedDuringScan.filter((s) => s.category === cat).length,
      failed: 0,
    };
  }

  const checkpoint: TransferCheckpoint = {
    jobId: `demo-job-${Date.now()}`,
    clientId: DEMO_SOURCE_SESSION.clientId,
    sourceAccountId: plan.sourceAccountId,
    destinationAccountId: plan.destinationAccountId,
    status: 'running',
    category: 'likedSongs',
    playlistIdMap: {},
    libraryCursor: { likedSongs: 0, savedAlbums: 0, followedArtists: 0, savedShows: 0 },
    playlistItemCursor: {},
    completedPlaylistIds: [],
    lastConfirmedIndex: 0,
    transferPlanHash: plan.planHash,
    confirmedCounts: {
      likedSongs: 0,
      playlists: 0,
      savedAlbums: 0,
      followedArtists: 0,
      savedShows: 0,
    },
    alreadyPresentCounts: {
      likedSongs: plan.categories.likedSongs.alreadyExistsCount,
      playlists: plan.categories.playlists.alreadyExistsCount,
      savedAlbums: plan.categories.savedAlbums.alreadyExistsCount,
      followedArtists: plan.categories.followedArtists.alreadyExistsCount,
      savedShows: plan.categories.savedShows.alreadyExistsCount,
    },
    skippedItems: [...plan.skippedDuringScan],
    failedItems: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    expiresAt: Date.now() + 3_600_000,
  };

  onLog(demoLog('info', '[Demo] Started simulated transfer — no real Spotify accounts are modified.'));
  onProgress({ ...progress });
  onCheckpoint({ ...checkpoint });

  for (const cat of cats) {
    if (!selection[cat]) continue;
    const target = plan.categories[cat].toTransferCount;
    if (target === 0) continue;

    progress[cat] = { ...progress[cat], status: 'running', activeLabel: `Copying ${cat}…` };
    onProgress({ ...progress });

    const steps = cat === 'playlists' ? Math.max(1, target) : 3;
    for (let s = 1; s <= steps; s += 1) {
      await sleepAbortable(delay, signal);
      const count = s === steps ? target : Math.round((target * s) / steps);
      progress[cat] = {
        ...progress[cat],
        transferred: count,
        activeLabel:
          cat === 'playlists'
            ? `Playlist ${s} of ${steps}`
            : `${count} / ${target}`,
      };
      checkpoint.confirmedCounts[cat] = count;
      onProgress({ ...progress });
      onCheckpoint({ ...checkpoint });
    }

    progress[cat] = { ...progress[cat], status: 'completed', activeLabel: undefined };
    onProgress({ ...progress });
    onLog(demoLog('success', `[Demo] Copied ${target} ${cat} item(s).`));
  }

  checkpoint.status = 'completed';
  checkpoint.updatedAt = Date.now();
  onCheckpoint({ ...checkpoint });
  onLog(demoLog('success', '[Demo] Transfer finished and verified against synthetic destination.'));

  const report: VerificationReport = {
    status: 'verified',
    verifiedAt: Date.now(),
    categories: {
      likedSongs: {
        category: 'likedSongs',
        verifiedAdded: checkpoint.confirmedCounts.likedSongs,
        alreadyPresent: checkpoint.alreadyPresentCounts.likedSongs,
        skipped: checkpoint.skippedItems.filter((s) => s.category === 'likedSongs').length,
        failed: 0,
        unverified: 0,
      },
      playlists: {
        category: 'playlists',
        verifiedAdded: checkpoint.confirmedCounts.playlists,
        alreadyPresent: checkpoint.alreadyPresentCounts.playlists,
        skipped: checkpoint.skippedItems.filter((s) => s.category === 'playlists').length,
        failed: 0,
        unverified: 0,
      },
      savedAlbums: {
        category: 'savedAlbums',
        verifiedAdded: checkpoint.confirmedCounts.savedAlbums,
        alreadyPresent: checkpoint.alreadyPresentCounts.savedAlbums,
        skipped: 0,
        failed: 0,
        unverified: 0,
      },
      followedArtists: {
        category: 'followedArtists',
        verifiedAdded: checkpoint.confirmedCounts.followedArtists,
        alreadyPresent: checkpoint.alreadyPresentCounts.followedArtists,
        skipped: 0,
        failed: 0,
        unverified: 0,
      },
      savedShows: {
        category: 'savedShows',
        verifiedAdded: checkpoint.confirmedCounts.savedShows,
        alreadyPresent: checkpoint.alreadyPresentCounts.savedShows,
        skipped: 0,
        failed: 0,
        unverified: 0,
      },
    },
    notes: ['Interactive demo run complete — exit Demo Mode to connect your real Spotify accounts.'],
  };

  return { checkpoint, report };
}
