import { z } from 'zod';

export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const TRACK_URI_RE = /^spotify:track:[A-Za-z0-9]{10,40}$/;
const ALBUM_URI_RE = /^spotify:album:[A-Za-z0-9]{10,40}$/;
const ARTIST_URI_RE = /^spotify:artist:[A-Za-z0-9]{10,40}$/;
const SHOW_URI_RE = /^spotify:show:[A-Za-z0-9]{10,40}$/;
const PLAYLIST_ITEM_URI_RE = /^spotify:(track|episode):[A-Za-z0-9]{10,40}$/;

export const FORBIDDEN_SECRET_KEYS = new Set([
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'clientSecret',
  'client_secret',
  'authorization',
  'Authorization',
  'token',
  'password',
]);

export const MinimalBackupPlaylistSchema = z
  .object({
    sourceId: z.string().min(1).max(64),
    name: z.string().min(1).max(200),
    description: z.string().max(1000).default(''),
    isPublic: z.boolean().default(false),
    isCollaborative: z.boolean().default(false),
    uris: z.array(z.string().regex(PLAYLIST_ITEM_URI_RE, 'Invalid playlist track or episode URI')).max(20_000),
  })
  .strict();

export const BeatHopBackupSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    exportedAt: z.string().datetime({ offset: true }).or(z.string().min(8).max(40)),
    synthetic: z.boolean().optional(),
    likedSongs: z.array(z.string().regex(TRACK_URI_RE, 'Expected spotify:track URI in likedSongs')).max(50_000).default([]),
    savedAlbums: z.array(z.string().regex(ALBUM_URI_RE, 'Expected spotify:album URI in savedAlbums')).max(20_000).default([]),
    followedArtists: z.array(z.string().regex(ARTIST_URI_RE, 'Expected spotify:artist URI in followedArtists')).max(20_000).default([]),
    savedShows: z.array(z.string().regex(SHOW_URI_RE, 'Expected spotify:show URI in savedShows')).max(10_000).default([]),
    playlists: z.array(MinimalBackupPlaylistSchema).max(2_000).default([]),
  })
  .strict();

export type ValidatedBeatHopBackup = z.infer<typeof BeatHopBackupSchema>;
