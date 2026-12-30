import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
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
import { CompareSection } from '../components/CompareSection';
import { BeatHopLogo, Navbar } from '../components/Navbar';
import { GITHUB_URL, GUIDE_PATH } from '../lib/seoConfig';
import { useAppStore } from '../store/useAppStore';

const PREVIEW_ROWS = [
  { label: 'Liked Songs', source: '1,420', exists: '310', toCopy: '1,106', unavailable: '4' },
  { label: 'Playlists', source: '28', exists: '5', toCopy: '21', unavailable: '2' },
  { label: 'Saved Albums', source: '145', exists: '40', toCopy: '105', unavailable: '0' },
  { label: 'Followed Artists', source: '96', exists: '22', toCopy: '74', unavailable: '0' },
  { label: 'Podcasts & Shows', source: '14', exists: '3', toCopy: '11', unavailable: '0' },
];

const FAQ_ITEMS = [
  {
    q: 'Do I need Spotify Premium to use BeatHop?',
    a: 'Only one of your two accounts needs Spotify Premium. Under Spotify’s Personal API tier, you must create the Developer Dashboard app while signed into whichever account has Premium (even if it is your Destination account), then add your other Free or second account under Settings → User Management. Once set up, you can copy in either direction.',
  },
  {
    q: 'Will BeatHop ever modify or delete anything in my source account?',
    a: 'No. BeatHop requests strictly read-only permissions for your Source account and never issues write calls against it. Your original library stays completely untouched.',
  },
  {
    q: 'Will my Liked Songs stay in their exact original order?',
    a: 'BeatHop reverses missing Liked Songs before writing so the oldest tracks are added first and the newest last — preserving your Liked Songs order as closely as Spotify allows. Spotify’s Web API does not accept original save timestamps, so exact historical dates and library sorting can differ.',
  },
  {
    q: 'What happens if my internet drops or Spotify hits a quota limit mid-transfer?',
    a: 'BeatHop automatically saves a browser recovery point before sending each batch to Spotify. If your connection drops during a playlist write, BeatHop checks destination positions before retrying so tracks and playlists are never duplicated. If Spotify reports a quota limit, BeatHop pauses automatically and lets you resume safely later.',
  },
  {
    q: 'Are copied playlists created as Public or Private?',
    a: 'Private by default (`public: false`). You can explicitly flip individual playlists to Public in the pre-transfer preview if you want them public.',
  },
  {
    q: 'What about local files, podcast episodes in playlists, or Spotify editorial playlists?',
    a: 'Podcast episodes inside playlists are preserved in exact order alongside tracks (including intentional duplicate tracks). Local files cannot be added via Spotify’s API, so they are skipped and listed in a downloadable sanitized error log. Spotify-owned editorial playlists return 404 for item reads — BeatHop never creates empty clones and offers Follow where available instead.',
  },
  {
    q: 'Does BeatHop send my Spotify tokens or library to any server?',
    a: 'Never. BeatHop is 100% client-side with zero backend. Your browser talks directly to accounts.spotify.com and api.spotify.com using PKCE. Tokens live only in sessionStorage for the current tab, temporary IndexedDB recovery checkpoints auto-expire after 24 hours, and you can wipe everything in one click.',
  },
];

export function LandingPage() {
  const clientId = useAppStore((s) => s.clientId);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const ctaTarget = clientId ? '/app' : '/setup';

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#17201D]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-[#1ED760]/[0.07] blur-3xl"
        />

        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#1E3328] bg-[#0E1A14] px-3.5 py-1.5 text-xs font-semibold text-[#8DE5AA]">
              <span className="h-2 w-2 rounded-full bg-[#1ED760]" />
              100% Free Forever · Zero Servers · Official Spotify PKCE API
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-[#F3F7F5] sm:text-5xl lg:leading-[1.08]">
              Copy your Spotify library with{' '}
              <span className="text-[#1ED760]">preview, safe resume,</span> and
              verified proof.
            </h1>

            <p className="mt-5 text-base leading-relaxed text-[#9DB0A7] sm:text-lg">
              Copy selected Liked Songs, playlists, saved albums, followed artists
              and saved shows between your Spotify accounts. Review what will be
              copied before you start. Your source stays unchanged. Some items may
              be unavailable, and original save dates and library sorting can
              differ.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to={ctaTarget}
                className="inline-flex items-center gap-2 rounded-full bg-[#1ED760] px-6 py-3 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D] active:scale-[0.98]"
              >
                {clientId ? 'Open Workspace' : 'Start Guided Setup'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/app?demo=1"
                className="inline-flex items-center gap-2 rounded-full border border-[#24392F] bg-[#0F1C15] px-5 py-3 text-sm font-medium text-[#8DE5AA] transition hover:border-[#2F4E3F] hover:bg-[#14261C]"
              >
                Try Interactive Demo
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-full border border-[#24312C] bg-[#111615] px-5 py-3 text-sm font-medium text-[#D6E2DC] transition hover:border-[#32453E] hover:bg-[#171E1C]"
              >
                How it works
              </a>
            </div>

            <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#889B92]">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[#1ED760]" />
                Read-only source permissions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1ED760]" />
                Private playlists by default
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#1ED760]" />
                Zero backend servers
              </span>
            </div>
          </div>

          {/* Right: Clean Dry-Run Preview Card */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#1F2B27] bg-[#111615] p-5 shadow-2xl shadow-black/40 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2724] pb-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-[#7F948B]">
                    Pre-Transfer Dry Run
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#F3F7F5]">
                    Review changes before any write
                  </p>
                </div>
                <span className="rounded-full border border-[#1F3A2B] bg-[#0F2117] px-3 py-1 text-xs font-medium text-[#7FE2A0]">
                  Additive · Zero Duplicates
                </span>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#1D2724] text-[11px] uppercase tracking-wider text-[#7E9289]">
                      <th className="py-2 pr-3 font-medium whitespace-nowrap">Category</th>
                      <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Source</th>
                      <th className="px-2 py-2 text-right font-medium whitespace-nowrap">Exists</th>
                      <th className="px-2 py-2 text-right font-medium whitespace-nowrap text-[#1ED760]">To copy</th>
                      <th className="py-2 pl-2 text-right font-medium whitespace-nowrap">Skipped</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A2320]">
                    {PREVIEW_ROWS.map((row) => (
                      <tr key={row.label} className="text-[#D4E0DA]">
                        <td className="py-2.5 pr-3 font-medium whitespace-nowrap">{row.label}</td>
                        <td className="px-2 py-2.5 text-right font-mono text-[#9BB0A6] whitespace-nowrap">
                          {row.source}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[#7C9188] whitespace-nowrap">
                          {row.exists}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1ED760] whitespace-nowrap">
                          +{row.toCopy}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-[#D9A74A] whitespace-nowrap">
                          {row.unavailable}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1B2622] bg-[#0C110F] px-3.5 py-2.5 text-xs text-[#94A89F]">
                <span>Est. ~52 Spotify requests · Auto-resume protection active</span>
                <span className="font-mono text-[#1ED760]">Ready to verify</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Big & Bold Free + Zero-Storage Security Banner */}
      <section className="border-b border-[#17201D] bg-[#0D1411] py-14 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="rounded-3xl border border-[#1F3A2B] bg-gradient-to-br from-[#0F2017] via-[#111715] to-[#0C1210] p-7 sm:p-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#1ED760]/35 bg-[#1ED760]/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#1ED760]">
              Zero Cost · Zero Storage · Zero Trackers
            </div>

            <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-[#F3F7F5] sm:text-4xl">
              100% Free.{' '}
              <span className="text-[#1ED760]">
                Stop paying subscriptions elsewhere just to move your own music.
              </span>
            </h2>

            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-[#B2C4BC] sm:text-base">
              BeatHop is completely free and <strong className="text-[#F3F7F5]">100% safe because nothing is stored on any server</strong>.
              Your browser communicates directly with Spotify using{' '}
              <strong className="text-[#E6F2EC]">RFC 7636 OAuth 2.0 PKCE (SHA-256)</strong>,{' '}
              <strong className="text-[#E6F2EC]">ephemeral tab-isolated session tokens</strong>,{' '}
              <strong className="text-[#E6F2EC]">strict Content Security Policy (CSP) lock-down</strong>,{' '}
              <strong className="text-[#E6F2EC]">least-privilege read-only source scopes</strong>, and{' '}
              <strong className="text-[#E6F2EC]">idempotent write reconciliation</strong>. Close your tab and your session vanishes automatically.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: '$0 Forever', sub: 'No subscriptions, no track caps, no paywalls' },
                { label: 'Zero Backend Storage', sub: 'Direct browser-to-Spotify HTTPS only' },
                { label: 'OAuth 2.0 PKCE · S256', sub: 'No Client Secret, ephemeral tab tokens' },
                { label: 'Strict CSP & Self-Hosted', sub: 'Zero third-party trackers or cookies' },
              ].map((pill) => (
                <div
                  key={pill.label}
                  className="rounded-2xl border border-[#1E3127] bg-[#0B110F]/80 px-4 py-3.5"
                >
                  <p className="font-mono text-xs font-bold text-[#1ED760]">{pill.label}</p>
                  <p className="mt-1 text-xs text-[#91A59C]">{pill.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Three Core Guarantees */}
      <section id="guarantees" className="border-b border-[#17201D] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
              Built for reliability
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Three guarantees for large Spotify libraries
            </h2>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <div className="rounded-2xl border border-[#1E2825] bg-[#111615] p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#223B2D] bg-[#0F2017] text-[#1ED760]">
                <ScanSearch className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[#F3F7F5]">
                Preview before transfer
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#94A79E]">
                BeatHop compares source against destination first using Spotify’s
                membership check endpoint or single-pass scan. Only missing items
                are queued, and colliding playlist names always ask for your
                explicit decision.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1E2825] bg-[#111615] p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#223B2D] bg-[#0F2017] text-[#1ED760]">
                <RefreshCcw className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[#F3F7F5]">
                Safe, duplicate-free resume
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#94A79E]">
                Progress is saved automatically in your browser before every batch,
                with single-tab write protection. If a connection drops during a
                playlist write, BeatHop checks destination tracks before retrying —
                preventing double-added songs.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1E2825] bg-[#111615] p-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#223B2D] bg-[#0F2017] text-[#1ED760]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[#F3F7F5]">
                Verified completion report
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#94A79E]">
                Once writes finish, BeatHop verifies destination membership and
                ordered playlist items, separating verified additions, already
                present items, skips, failures (with Retry Failed Only), and
                unverified items.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* What Copies Section */}
      <section id="what-moves" className="border-b border-[#17201D] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
              Library coverage
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Everything you choose, copied cleanly
            </h2>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                icon: Heart,
                title: 'Liked Songs',
                desc: 'Preserves your Liked Songs order as closely as Spotify allows by writing oldest first in 40-URI batches.',
              },
              {
                icon: ListMusic,
                title: 'Playlists',
                desc: 'Created private by default. Preserves tracks, episodes & intentional duplicates in 100-item batches.',
              },
              {
                icon: Disc3,
                title: 'Saved Albums',
                desc: 'Transfers only albums missing from your destination account, reversing order as best effort.',
              },
              {
                icon: UserCheck,
                title: 'Followed Artists',
                desc: 'Cursor-paginated artist scan synced cleanly through Spotify’s unified library endpoint.',
              },
              {
                icon: Mic2,
                title: 'Podcasts & Shows',
                desc: 'Moves saved podcast shows and preserves podcast episodes inside transferred playlists.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[#1D2724] bg-[#111615] p-5"
                >
                  <Icon className="h-5 w-5 text-[#1ED760]" />
                  <h3 className="mt-3.5 text-base font-semibold text-[#F3F7F5]">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#92A69D]">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Compare vs Other Tools ($0 Forever) */}
      <CompareSection showCta />

      {/* Quick Visual Demo & Screenshot Showcase */}
      <section id="demo" className="border-b border-[#17201D] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
                Quick Demo
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                See the live dashboard & verified report before you sign in
              </h2>
              <p className="mt-2 text-sm text-[#94A79E]">
                Try the interactive synthetic walkthrough right in your browser — inspect the
                dry-run comparison table, playlist name-collision controls, live category progress
                bars, and final verification report with zero login required.
              </p>
            </div>
            <Link
              to="/app?demo=1"
              className="inline-flex items-center gap-2 rounded-full bg-[#1ED760] px-5 py-2.5 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D]"
            >
              Launch Interactive Demo
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 overflow-hidden rounded-2xl border border-[#1F2D28] bg-[#0D1210] shadow-2xl shadow-black/50">
            <div className="flex items-center justify-between border-b border-[#1A2421] bg-[#111715] px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#2E3C37]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#2E3C37]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#2E3C37]" />
              </div>
              <span className="font-mono text-[11px] text-[#7D9289]">
                BeatHop Workspace · Interactive Demo Preview
              </span>
              <span className="rounded-full border border-[#1E3B2B] bg-[#0F2117] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#7FE2A0]">
                SYNTHETIC DEMO
              </span>
            </div>
            <img
              src="/screenshots/demo-dashboard.png"
              alt="BeatHop live transfer progress cards, final reconciliation report showing Status VERIFIED across all five Spotify library categories, and downloadable error logs"
              loading="lazy"
              className="block w-full object-cover"
            />
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#1D2724] bg-[#111615] p-4">
              <p className="font-mono text-xs font-semibold text-[#1ED760]">1. Dry-Run Diff</p>
              <p className="mt-1 text-xs text-[#92A69D]">
                See exact counts of existing, new, and skipped items plus explicit conflict choices
                before writing anything.
              </p>
            </div>
            <div className="rounded-2xl border border-[#1D2724] bg-[#111615] p-4">
              <p className="font-mono text-xs font-semibold text-[#1ED760]">2. Live 5-Category Bars</p>
              <p className="mt-1 text-xs text-[#92A69D]">
                Track Liked Songs, Playlists, Albums, Artists, and Shows independently with Pause,
                Resume, and quota protection.
              </p>
            </div>
            <div className="rounded-2xl border border-[#1D2724] bg-[#111615] p-4">
              <p className="font-mono text-xs font-semibold text-[#1ED760]">3. Verified Report & Logs</p>
              <p className="mt-1 text-xs text-[#92A69D]">
                Confirm every copied track and playlist order, retry failed items only, or export
                sanitized CSV/JSON logs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-b border-[#17201D] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
              Simple 3-step flow
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              From zero to verified transfer in minutes
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                time: '~2 minutes',
                title: 'One-time Spotify App Setup',
                body: 'Create a free Personal-tier Spotify app on your Premium account, copy BeatHop’s exact 127.0.0.1 or HTTPS callback URI, add your second account in User Management, and paste the 32-character Client ID.',
              },
              {
                step: '02',
                time: '~30 seconds',
                title: 'Connect Both Accounts in One Tab',
                body: 'Authorize your Source account with read-only permissions, then switch Spotify accounts and authorize your Destination account in the same tab. BeatHop verifies immutable account IDs so you can’t target the same account twice.',
              },
              {
                step: '03',
                time: 'Depends on library',
                title: 'Preview Diff, Copy & Verify',
                body: 'Inspect the exact dry-run counts, pick how to handle colliding playlist names, start copying with live category progress bars, pause or resume anytime, and inspect the post-transfer verification report.',
              },
            ].map((s) => (
              <div
                key={s.step}
                className="relative rounded-2xl border border-[#1E2825] bg-[#111615] p-6"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#1ED760]">
                    STEP {s.step}
                  </span>
                  <span className="rounded-full bg-[#18211E] px-2.5 py-0.5 text-[11px] text-[#98ABA2]">
                    {s.time}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-semibold text-[#F3F7F5]">
                  {s.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#92A69D]">{s.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex justify-center">
            <Link
              to={ctaTarget}
              className="inline-flex items-center gap-2 rounded-full bg-[#1ED760] px-7 py-3.5 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D]"
            >
              {clientId ? 'Continue to Workspace' : 'Start Guided Setup'}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="border-b border-[#17201D] py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
              Questions
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Clear answers, zero hype
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#92A69D]">
              BeatHop is designed around Spotify’s published Web API rules and
              strict client-side privacy.
            </p>
          </div>

          <div className="divide-y divide-[#1C2623] border-y border-[#1C2623] lg:col-span-8">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-medium text-[#EFF5F2] transition hover:text-[#1ED760] sm:text-base"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#899D94] transition-transform ${
                        isOpen ? 'rotate-180 text-[#1ED760]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 pr-8 text-sm leading-relaxed text-[#96A9A0]">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <BeatHopLogo />
            <p className="mt-2 text-xs text-[#798D84]">
              Personal-use, 100% browser-local Spotify library copy tool. Not
              affiliated with or endorsed by Spotify AB.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs text-[#92A69D]">
            <Link to="/compare" className="hover:text-[#F3F7F5]">
              Compare ($0)
            </Link>
            <Link to={GUIDE_PATH} className="hover:text-[#F3F7F5]">
              Transfer Guide
            </Link>
            <Link to="/setup" className="hover:text-[#F3F7F5]">
              Setup Guide
            </Link>
            <Link to="/app" className="hover:text-[#F3F7F5]">
              Workspace
            </Link>
            <Link to="/privacy" className="hover:text-[#F3F7F5]">
              Privacy &amp; Local Data
            </Link>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#F3F7F5]"
            >
              Open Source (GitHub)
            </a>
            <Link
              to="/support"
              className="inline-flex items-center gap-1 font-medium text-amber-300 hover:text-amber-200"
            >
              <Coffee className="h-3.5 w-3.5" />
              Buy Me a Coffee
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
