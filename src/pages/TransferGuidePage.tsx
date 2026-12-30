import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Coffee,
  Disc3,
  Heart,
  ListMusic,
  Lock,
  Mic2,
  RefreshCcw,
  ScanSearch,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { BeatHopLogo, Navbar } from '../components/Navbar';
import { GITHUB_URL } from '../lib/seoConfig';
import { useAppStore } from '../store/useAppStore';

export function TransferGuidePage() {
  const clientId = useAppStore((s) => s.clientId);
  const startHref = clientId ? '/app' : '/setup';

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-xs text-[#7D9289]">
          <Link to="/" className="hover:text-[#F3F7F5]">
            BeatHop
          </Link>
          <span className="mx-2">/</span>
          <span className="text-[#C8D8D1]">Free Spotify Transfer Guide</span>
        </nav>

        {/* Article Header */}
        <header className="mt-4 border-b border-[#1A2421] pb-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1E3A2B] bg-[#0F2117] px-3 py-1 text-xs font-semibold text-[#85E4A5]">
            Updated for Spotify Web API · $0 Forever · No 500-Track Limit
          </div>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-[#F3F7F5] sm:text-5xl lg:leading-[1.1]">
            How to Transfer Spotify Liked Songs &amp; Playlists to Another Account for Free
          </h1>

          <p className="mt-4 text-base leading-relaxed text-[#9DB0A7]">
            Switching to a new Spotify email, moving off a Family plan, or merging two Spotify
            accounts shouldn’t cost $5/month or stop at a 500-track paywall. Here is how to copy
            your entire Spotify library — <strong>Liked Songs, playlists, saved albums, followed
            artists, and podcasts</strong> — for <strong>$0</strong>, directly in your browser with
            zero backend servers.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={startHref}
              className="inline-flex items-center gap-2 rounded-full bg-[#1ED760] px-6 py-3 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D]"
            >
              {clientId ? 'Open Transfer Workspace' : 'Start Free Transfer Setup'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/app?demo=1"
              className="inline-flex items-center gap-2 rounded-full border border-[#24392F] bg-[#0F1C15] px-5 py-3 text-sm font-medium text-[#8DE5AA] hover:bg-[#14261C]"
            >
              Try Interactive Demo (No Login)
            </Link>
            <Link
              to="/compare"
              className="inline-flex items-center gap-2 rounded-full border border-[#24312C] bg-[#111615] px-5 py-3 text-sm font-medium text-[#D6E2DC] hover:bg-[#171E1C]"
            >
              Compare $0 vs. Paid Tools
            </Link>
          </div>
        </header>

        {/* Section 1: What Transfers */}
        <article className="mt-10 space-y-10 text-sm leading-relaxed text-[#B2C4BC]">
          <section>
            <h2 className="text-2xl font-bold tracking-tight text-[#F3F7F5]">
              1. What gets copied between Spotify accounts?
            </h2>
            <p className="mt-2.5">
              Unlike free tiers on TuneMyMusic (capped at 500 tracks), Soundiiz (capped at 200
              tracks per playlist), or TuneFerry (limited to 1 free playlist),{' '}
              <strong className="text-[#F3F7F5]">BeatHop transfers all five Spotify library categories with no track limit</strong>:
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: Heart,
                  title: 'Liked Songs (Unlimited)',
                  desc: 'Written oldest-first in 40-URI batches so your Liked Songs order stays as close to original as Spotify’s API permits.',
                },
                {
                  icon: ListMusic,
                  title: 'Playlists (Tracks + Episodes)',
                  desc: 'Copied Private by default, preserving podcast episodes inside playlists and intentional duplicate tracks in 100-item batches.',
                },
                {
                  icon: Disc3,
                  title: 'Saved Albums',
                  desc: 'Copies only albums missing from your Destination account without altering existing saves.',
                },
                {
                  icon: UserCheck,
                  title: 'Followed Artists',
                  desc: 'Syncs every artist you follow via Spotify’s unified library endpoints.',
                },
                {
                  icon: Mic2,
                  title: 'Saved Podcasts & Shows',
                  desc: 'Transfers your subscribed podcast shows cleanly to your new account.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Source Stays Untouched',
                  desc: 'BeatHop requests strictly read-only scopes for your Source account — nothing is ever edited or deleted.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="rounded-2xl border border-[#1D2724] bg-[#111615] p-4"
                  >
                    <Icon className="h-4 w-4 text-[#1ED760]" />
                    <h3 className="mt-2.5 text-sm font-semibold text-[#F3F7F5]">{card.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#92A69D]">{card.desc}</p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section 2: Step-by-Step */}
          <section>
            <h2 className="text-2xl font-bold tracking-tight text-[#F3F7F5]">
              2. Step-by-step: Move your Spotify library in ~5 minutes
            </h2>
            <p className="mt-2.5">
              BeatHop runs 100% inside your browser using Spotify’s official OAuth 2.0 PKCE flow.
              Because each user brings their own free Spotify Developer Client ID, BeatHop needs
              zero backend servers, stores zero user tokens, and stays $0 forever.
            </p>

            <ol className="mt-5 space-y-4">
              <li className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
                <p className="font-mono text-xs font-semibold text-[#1ED760]">STEP 1 · ~60 SECONDS</p>
                <h3 className="mt-1 text-base font-semibold text-[#F3F7F5]">
                  Create a free Spotify Developer App on your Premium account
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AAEA4]">
                  Open{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#1ED760] underline hover:text-[#2BE46D]"
                  >
                    developer.spotify.com/dashboard
                  </a>{' '}
                  while signed into whichever of your two Spotify accounts has{' '}
                  <strong className="text-[#F3F7F5]">Spotify Premium</strong> (even if it will be
                  your Destination account). Create an app with <em>Web API</em> checked, add{' '}
                  <code className="rounded bg-[#0C110F] px-1.5 py-0.5 font-mono text-[#1ED760]">
                    https://beathop.pages.dev/callback
                  </code>{' '}
                  as the Redirect URI, and add your second account’s name and email under{' '}
                  <strong className="text-[#F3F7F5]">Settings → User Management</strong>. Copy the
                  32-character Client ID into BeatHop’s{' '}
                  <Link to="/setup" className="text-[#1ED760] underline">
                    Setup Guide
                  </Link>
                  .
                </p>
              </li>

              <li className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
                <p className="font-mono text-xs font-semibold text-[#1ED760]">STEP 2 · ~30 SECONDS</p>
                <h3 className="mt-1 text-base font-semibold text-[#F3F7F5]">
                  Connect Source (read-only) &amp; Destination in the same browser tab
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AAEA4]">
                  In the{' '}
                  <Link to="/app" className="text-[#1ED760] underline">
                    Transfer Workspace
                  </Link>
                  , click <strong>Connect Source</strong> to authorize read-only access to your old
                  library. Next, use the built-in Spotify sign-out helper link in a separate tab,
                  then click <strong>Connect Destination</strong> in the same BeatHop tab. BeatHop
                  checks immutable Spotify account IDs so you can never accidentally copy onto the
                  same account.
                </p>
              </li>

              <li className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
                <p className="font-mono text-xs font-semibold text-[#1ED760]">STEP 3 · PREVIEW FIRST</p>
                <h3 className="mt-1 text-base font-semibold text-[#F3F7F5]">
                  Run Compare Libraries (Dry Run) before any write
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AAEA4]">
                  Click <strong>Compare Libraries (Dry Run)</strong>. BeatHop checks what already
                  exists in your Destination account and displays exact counts (Source, Already
                  Exists, To Transfer, Unavailable) plus an API request estimate. If two playlists
                  share a name, BeatHop never guesses — you pick Skip, Create Separate Copy, or
                  Merge Missing Tracks.
                </p>
              </li>

              <li className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
                <p className="font-mono text-xs font-semibold text-[#1ED760]">STEP 4 · COPY &amp; VERIFY</p>
                <h3 className="mt-1 text-base font-semibold text-[#F3F7F5]">
                  Transfer with safe resume &amp; inspect the Verified Report
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AAEA4]">
                  Click <strong>Confirm &amp; Start Transfer</strong>. BeatHop saves automatic
                  recovery checkpoints in your browser before every batch, handles Spotify rate
                  limits gracefully, and reconciles uncertain playlist writes so songs are never
                  duplicated. When complete, BeatHop re-checks your Destination library and
                  displays <strong>Status: VERIFIED</strong>.
                </p>
              </li>
            </ol>
          </section>

          {/* Section 3: Honest Technical Details */}
          <section className="rounded-2xl border border-[#1E2B26] bg-[#0F1614] p-6">
            <h2 className="text-xl font-bold tracking-tight text-[#F3F7F5]">
              3. Honest technical details &amp; Spotify API limits to know upfront
            </h2>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#9EB2A9]">
              <li className="flex items-start gap-2.5">
                <ScanSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
                <span>
                  <strong className="text-[#F3F7F5]">Liked Songs order vs. original dates:</strong>{' '}
                  BeatHop reverses missing tracks before saving so your newest songs land at the
                  top, preserving order as closely as Spotify allows. Spotify’s Web API does not
                  accept custom historical <code className="font-mono">added_at</code> timestamps.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
                <span>
                  <strong className="text-[#F3F7F5]">Private playlists by default:</strong> Newly
                  copied playlists are created Private (<code className="font-mono">public: false</code>)
                  to protect your privacy unless you explicitly toggle them Public in the preview.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <RefreshCcw className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
                <span>
                  <strong className="text-[#F3F7F5]">Local files &amp; Spotify editorial playlists:</strong>{' '}
                  Local audio files on your hard drive cannot be added via Spotify’s API, so they
                  are skipped and listed in your downloadable CSV/JSON error log. Spotify-owned
                  editorial playlists return 404 for item reads, so BeatHop offers Follow where
                  available instead of creating empty clones.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
                <span>
                  <strong className="text-[#F3F7F5]">Spotify-to-Spotify specialist:</strong> If you
                  need to move music across <em>different</em> streaming platforms (like Apple Music
                  or YouTube Music), multi-platform tools like TuneMyMusic or Soundiiz cover those.
                  For Spotify-to-Spotify account transfers, BeatHop gives you the complete move for
                  $0 with zero server storage.
                </span>
              </li>
            </ul>
          </section>

          {/* Bottom CTA */}
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1F3A2B] bg-[#0F2017] p-6">
            <div>
              <h2 className="text-lg font-bold text-[#F3F7F5]">
                Ready to move your Spotify library for $0?
              </h2>
              <p className="mt-1 text-xs text-[#9AB5A6]">
                100% open-source, browser-local, and verified end-to-end.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                to={startHref}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-5 py-2.5 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
              >
                {clientId ? 'Open Workspace' : 'Start Guided Setup'}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/support"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                <Coffee className="h-3.5 w-3.5" />
                Buy Me a $2 Coffee
              </Link>
            </div>
          </section>
        </article>
      </main>

      <footer className="border-t border-[#17201D] py-10">
        <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <BeatHopLogo />
          <div className="flex flex-wrap items-center gap-5 text-xs text-[#92A69D]">
            <Link to="/compare" className="hover:text-[#F3F7F5]">
              Compare ($0)
            </Link>
            <Link to="/setup" className="hover:text-[#F3F7F5]">
              Setup Guide
            </Link>
            <Link to="/privacy" className="hover:text-[#F3F7F5]">
              Privacy
            </Link>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#F3F7F5]"
            >
              Open Source (GitHub)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
