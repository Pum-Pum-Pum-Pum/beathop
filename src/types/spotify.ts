export type AccountRole = 'source' | 'destination';

export type TransferCategory =
  | 'likedSongs'
  | 'playlists'
  | 'savedAlbums'
  | 'followedArtists'
  | 'savedShows';

export type LibraryOnlyCategory = Exclude<TransferCategory, 'playlists'>;

export const ALL_TRANSFER_CATEGORIES: readonly TransferCategory[] = [
  'likedSongs',
  'playlists',
  'savedAlbums',
  'followedArtists',
  'savedShows',
] as const;

export const LIBRARY_ONLY_CATEGORIES: readonly LibraryOnlyCategory[] = [
  'likedSongs',
  'savedAlbums',
  'followedArtists',
  'savedShows',
] as const;

export interface SpotifyUserProfile {
  /** Immutable Spotify account identifier (prefers `account_id`, falls back to `id`). */
  accountId: string;
  id: string;
  displayName: string;
}

export interface AuthSession {
  role: AccountRole;
  clientId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  grantedScopes: string[];
  profile: SpotifyUserProfile;
  connectedAt: number;
}

export interface PendingAuthState {
  state: string;
  role: AccountRole;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  requestedScopes: string[];
  createdAt: number;
  expiresAt: number;
}

export interface CategorySelection {
  likedSongs: boolean;
  playlists: boolean;
  savedAlbums: boolean;
  followedArtists: boolean;
  savedShows: boolean;
}

export interface LibraryItem {
  uri: string;
  id: string;
  name: string;
  subtitle?: string;
  addedAt?: string;
}

export type PlaylistAccessibility =
  | 'owned'
  | 'followed_readable'
  | 'collaborative'
  | 'editorial_404'
  | 'inaccessible';

export type PlaylistConflictResolution =
  | 'create_copy'
  | 'skip'
  | 'merge_missing'
  | 'review_later';

export type PlaylistAction = 'copy' | 'follow' | 'merge_missing' | 'skip';

export type PlaylistEntry =
  | {
      kind: 'valid';
      uri: string;
      itemType: 'track' | 'episode';
      name: string;
      subtitle?: string;
    }
  | {
      kind: 'skipped';
      reason: 'local_file' | 'unavailable_or_null' | 'unsupported_uri';
      name: string;
      subtitle?: string;
    };

export interface ScannedPlaylist {
  id: string;
  uri: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  isOwnedBySource: boolean;
  isPublic: boolean;
  isCollaborative: boolean;
  snapshotId: string;
  accessibility: PlaylistAccessibility;
  declaredTotal: number;
  entries: PlaylistEntry[];
  validUris: string[];
  skippedCount: number;
}

export interface DestinationPlaylistSummary {
  id: string;
  uri: string;
  name: string;
  ownerId: string;
  isPublic: boolean;
  isCollaborative: boolean;
  snapshotId: string;
  total: number;
}

export interface SkippedItemEntry {
  category: TransferCategory;
  containerName?: string;
  itemName: string;
  reason: string;
}

export interface FailedItemEntry {
  id: string;
  category: TransferCategory;
  containerName?: string;
  sourcePlaylistId?: string;
  destinationPlaylistId?: string;
  uris: string[];
  reason: string;
  retryable: boolean;
}

export interface ScannedSourceLibrary {
  accountId: string;
  scannedAt: number;
  likedSongs: LibraryItem[];
  savedAlbums: LibraryItem[];
  followedArtists: LibraryItem[];
  savedShows: LibraryItem[];
  playlists: ScannedPlaylist[];
  unavailableCounts: Record<TransferCategory, number>;
  skippedDuringScan: SkippedItemEntry[];
}

export interface PlaylistPlanItem {
  sourcePlaylistId: string;
  sourceUri: string;
  sourceName: string;
  sourceDescription: string;
  accessibility: PlaylistAccessibility;
  isCollaborative: boolean;
  selected: boolean;
  action: PlaylistAction;
  /** Always defaults to false (private) to protect user privacy. */
  makePublic: boolean;
  conflictCandidates: DestinationPlaylistSummary[];
  conflictResolution: PlaylistConflictResolution;
  targetDestinationPlaylistId?: string;
  totalSourceItems: number;
  alreadyExistsCount: number;
  /** Ordered list of valid URIs (preserving intentional duplicates). */
  orderedValidUris: string[];
  /** URIs to write for merge_missing or full copy. */
  urisToWrite: string[];
  skippedCount: number;
}

export interface CategoryDiffSummary {
  category: TransferCategory;
  sourceCount: number;
  alreadyExistsCount: number;
  toTransferCount: number;
  unavailableCount: number;
  /** Ordered URIs ready for PUT /v1/me/library (reversed for chronological best effort). */
  missingUris: string[];
}

export interface ComparisonPlan {
  planHash: string;
  sourceAccountId: string;
  destinationAccountId: string;
  categories: Record<TransferCategory, CategoryDiffSummary>;
  playlists: PlaylistPlanItem[];
  estimatedRequests: number;
  estimatedSeconds: number;
  comparisonStrategy: Record<LibraryOnlyCategory, 'contains' | 'full_scan' | 'skipped'>;
  createdAt: number;
  skippedDuringScan: SkippedItemEntry[];
}

export type PendingOperation =
  | {
      kind: 'save_library';
      category: LibraryOnlyCategory;
      batchStartIndex: number;
      batchUris: string[];
      batchDigest: string;
      createdAt: number;
    }
  | {
      kind: 'create_playlist';
      sourcePlaylistId: string;
      playlistName: string;
      isPublic: boolean;
      knownDestinationIdsBefore: string[];
      createdAt: number;
    }
  | {
      kind: 'append_playlist_items';
      sourcePlaylistId: string;
      destinationPlaylistId: string;
      playlistName: string;
      expectedPosition: number;
      batchStartIndex: number;
      batchUris: string[];
      batchDigest: string;
      priorSnapshotId?: string;
      createdAt: number;
    }
  | {
      kind: 'follow_playlist';
      sourcePlaylistId: string;
      playlistUri: string;
      playlistName: string;
      createdAt: number;
    };

export type CheckpointStatus =
  | 'running'
  | 'paused'
  | 'quota_halted'
  | 'reauth_required'
  | 'reconcile_needed'
  | 'pending_verification'
  | 'completed';

export interface ReconcilePrompt {
  kind: 'ambiguous_playlist_create' | 'conflicting_playlist_append';
  sourcePlaylistId: string;
  playlistName: string;
  message: string;
  candidates?: DestinationPlaylistSummary[];
  destinationPlaylistId?: string;
  expectedPosition?: number;
}

export interface TransferCheckpoint {
  jobId: string;
  clientId: string;
  sourceAccountId: string;
  destinationAccountId: string;
  status: CheckpointStatus;
  category: TransferCategory;
  sourcePlaylistId?: string;
  destinationPlaylistId?: string;
  /** Maps BeatHop-created or user-chosen destination playlist IDs from source IDs. */
  playlistIdMap: Record<string, string>;
  /** Confirmed URI index per library category. */
  libraryCursor: Record<LibraryOnlyCategory, number>;
  /** Confirmed item index per source playlist ID. */
  playlistItemCursor: Record<string, number>;
  /** Completed source playlist IDs. */
  completedPlaylistIds: string[];
  lastConfirmedIndex: number;
  lastSnapshotId?: string;
  pendingOperation?: PendingOperation;
  reconcilePrompt?: ReconcilePrompt;
  transferPlanHash: string;
  confirmedCounts: Record<TransferCategory, number>;
  alreadyPresentCounts: Record<TransferCategory, number>;
  skippedItems: SkippedItemEntry[];
  failedItems: FailedItemEntry[];
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  retryAfterUntil?: number;
}

export interface CategoryLiveProgress {
  category: TransferCategory;
  status: 'idle' | 'pending' | 'running' | 'paused' | 'quota_halted' | 'completed' | 'skipped';
  transferred: number;
  total: number;
  alreadyExists: number;
  skipped: number;
  failed: number;
  activeLabel?: string;
}

export interface RateLimitNotice {
  retryAfterSeconds: number;
  attempt: number;
  maxRetries: number;
  retryAfterUntil: number;
}

export interface QuotaHaltNotice {
  haltedAt: number;
  retryAfterSeconds: number | null;
  retryAfterUntil: number | null;
  message: string;
}

export interface VerificationCategoryResult {
  category: TransferCategory;
  verifiedAdded: number;
  alreadyPresent: number;
  skipped: number;
  failed: number;
  unverified: number;
}

export interface VerificationReport {
  status: 'verified' | 'partial' | 'pending_verification';
  verifiedAt: number;
  categories: Record<TransferCategory, VerificationCategoryResult>;
  notes: string[];
}

export interface SanitizedLogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface MinimalBackupPlaylist {
  sourceId: string;
  name: string;
  description: string;
  isPublic: boolean;
  isCollaborative: boolean;
  uris: string[];
}

export interface BeatHopBackupData {
  schemaVersion: '1.0';
  exportedAt: string;
  synthetic?: boolean;
  likedSongs: string[];
  savedAlbums: string[];
  followedArtists: string[];
  savedShows: string[];
  playlists: MinimalBackupPlaylist[];
}
