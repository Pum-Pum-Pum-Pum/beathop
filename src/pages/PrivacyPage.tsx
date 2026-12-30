import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Code2,
  Database,
  ExternalLink,
  Lock,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { GITHUB_URL } from '../lib/seoConfig';
import { useAppStore } from '../store/useAppStore';

export function PrivacyPage() {
  const wipeAllData = useAppStore((s) => s.wipeAllData);
  const [cleared, setCleared] = useState(false);

  const handleWipe = async () => {
    await wipeAllData();
    setCleared(true);
  };

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
          Privacy &amp; Data Handling
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">
          Zero servers. Minimal local storage. Full control.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#96A9A0]">
          BeatHop runs 100% inside your web browser with a strict Content Security
          Policy restricting API traffic exclusively to{' '}
          <code className="font-mono text-[#D5E3DC]">accounts.spotify.com</code>{' '}
          and <code className="font-mono text-[#D5E3DC]">api.spotify.com</code>.
          All fonts are self-hosted with zero third-party analytics or trackers.
        </p>

        <div className="mt-8 space-y-4">
          <section className="rounded-2xl border border-[#1D2724] bg-[#111615] p-5">
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-[#1ED760]" />
              <h2 className="text-base font-semibold">OAuth Tokens (sessionStorage)</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#95A89F]">
              Source (read-only) and Destination PKCE access/refresh tokens live
              only in this tab’s <code className="font-mono">sessionStorage</code>.
              They vanish automatically when you close the tab, click Disconnect,
              or change your Client ID. Tokens are never logged, exported, or
              stored in IndexedDB.
            </p>
          </section>

          <section className="rounded-2xl border border-[#1D2724] bg-[#111615] p-5">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-[#1ED760]" />
              <h2 className="text-base font-semibold">
                Temporary Recovery Checkpoints (IndexedDB · 24h TTL)
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#95A89F]">
              During an active transfer, BeatHop stores minimal operational
              checkpoints (job ID, account IDs, playlist ID mapping, and cursor
              offsets) in browser IndexedDB so interrupted transfers can resume
              without creating duplicates. Checkpoints automatically expire after
              24 hours and exclude OAuth tokens, artwork, and unnecessary metadata.
            </p>
          </section>

          <section className="rounded-2xl border border-[#1D2724] bg-[#111615] p-5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#1ED760]" />
              <h2 className="text-base font-semibold">
                Data Export Compliance Note
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#95A89F]">
              To respect Spotify Developer Terms regarding persistent content
              copies, real-data JSON export is disabled by default (
              <code className="font-mono">VITE_ENABLE_DATA_EXPORT=false</code>).
              Synthetic fixture validation and sanitized error logs (scrubbed of
              tokens and protected against spreadsheet CSV formulas) remain
              available for safe testing and troubleshooting.
            </p>
          </section>

          <section className="rounded-2xl border border-[#1D2724] bg-[#111615] p-5">
            <div className="flex items-center gap-2.5">
              <Code2 className="h-4 w-4 text-[#1ED760]" />
              <h2 className="text-base font-semibold">
                100% Open-Source &amp; Verifiable Code
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#95A89F]">
              Don’t take privacy promises on faith — BeatHop’s complete source code,
              Content Security Policy, and PKCE implementation are public and auditable
              on GitHub.
            </p>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#253B30] bg-[#0F2017] px-3.5 py-1.5 text-xs font-semibold text-[#85E4A5] transition hover:bg-[#142B1F]"
            >
              Inspect Source Code on GitHub
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </section>
        </div>

        {/* Clear All Local Data Control */}
        <div className="mt-8 rounded-2xl border border-[#2A2222] bg-[#141010] p-6">
          <h2 className="text-base font-semibold text-[#F6E9E9]">
            Clear All Local Data
          </h2>
          <p className="mt-1.5 text-xs text-[#B69F9F]">
            Immediately wipes all Spotify sessions, saved Client ID, setup progress,
            and IndexedDB recovery checkpoints from this browser.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleWipe}
              className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All Local Data
            </button>
            <Link
              to="/app"
              className="rounded-full border border-[#24312C] bg-[#111615] px-4 py-2 text-xs font-medium text-[#D1DDD7] hover:bg-[#171E1C]"
            >
              Back to Workspace
            </Link>
          </div>

          {cleared && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#1E3B2B] bg-[#0F2117] px-3.5 py-2 text-xs text-[#89E5A8]">
              <CheckCircle2 className="h-4 w-4 text-[#1ED760]" />
              All local sessions, preferences, and checkpoints have been wiped.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
