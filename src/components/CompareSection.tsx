import { Link } from 'react-router-dom';
import { ArrowRight, Check, Coffee, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

interface CompareRow {
  feature: string;
  beathop: string;
  tuneferry: string;
  tunemymusic: string;
  soundiiz: string;
  freeyourmusic: string;
}

const COMPARE_ROWS: CompareRow[] = [
  {
    feature: 'Price',
    beathop: '$0 forever',
    tuneferry: '$4.99 once',
    tunemymusic: '~$4.99/mo or $24/yr',
    soundiiz: '$5/mo or $39/yr',
    freeyourmusic: 'Paid Pro plans',
  },
  {
    feature: 'Free tier limit',
    beathop: 'Unlimited (full library)',
    tuneferry: '1 full playlist',
    tunemymusic: '500 tracks',
    soundiiz: '200 per playlist',
    freeyourmusic: 'Capped song limit',
  },
  {
    feature: 'Subscription',
    beathop: 'Never',
    tuneferry: 'Never',
    tunemymusic: 'Required for full library',
    soundiiz: 'Required (or 7-day pass)',
    freeyourmusic: 'Subscription or lifetime',
  },
  {
    feature: 'Full library transfer',
    beathop: 'Yes (all 5 categories)',
    tuneferry: 'Yes (paid)',
    tunemymusic: 'Paid plan only',
    soundiiz: 'Paid plan only',
    freeyourmusic: 'Paid plan only',
  },
  {
    feature: 'Dry-run diff & safe resume',
    beathop: 'Built-in · zero duplicates',
    tuneferry: 'Basic progress',
    tunemymusic: 'Cloud queue',
    soundiiz: 'Cloud queue',
    freeyourmusic: 'App queue',
  },
  {
    feature: 'Your data',
    beathop: '100% in your browser',
    tuneferry: 'Stays on your device',
    tunemymusic: 'Their servers',
    soundiiz: 'Their servers',
    freeyourmusic: 'Their desktop / mobile app',
  },
];

export function CompareSection({ showCta = true }: { showCta?: boolean }) {
  const clientId = useAppStore((s) => s.clientId);
  const startHref = clientId ? '/app' : '/setup';

  return (
    <section id="compare" className="border-b border-[#17201D] bg-[#0B110F] py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
            Compare
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-[#F3F7F5] sm:text-4xl">
            Why not the others?
          </h2>
          <p className="mt-2 text-sm text-[#95A89F] sm:text-base">
            Honest side-by-side. No paywalls, no track caps, no fine print.
          </p>
        </div>

        {/* Desktop & Scrollable Responsive Table */}
        <div className="mt-10 overflow-x-auto pb-2">
          <div className="min-w-[720px] overflow-hidden rounded-2xl border border-[#1E2B26] bg-[#0F1614]">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1D2A25]">
                  <th className="w-[20%] px-5 py-5 text-xs font-semibold uppercase tracking-wider text-[#7D9289]">
                    Feature
                  </th>
                  <th className="w-[22%] bg-[#13291D] px-5 py-5 align-top border-x border-[#1ED760]/35">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-extrabold tracking-tight text-[#F3F7F5]">
                        Beat<span className="text-[#1ED760]">Hop</span>
                      </span>
                      <span className="rounded-full bg-[#1ED760] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#06120B]">
                        FREE
                      </span>
                    </div>
                  </th>
                  <th className="w-[14.5%] px-4 py-5 text-sm font-semibold text-[#C6D5CE]">
                    TuneFerry
                  </th>
                  <th className="w-[14.5%] px-4 py-5 text-sm font-semibold text-[#C6D5CE]">
                    TuneMyMusic
                  </th>
                  <th className="w-[14.5%] px-4 py-5 text-sm font-semibold text-[#C6D5CE]">
                    Soundiiz
                  </th>
                  <th className="w-[14.5%] px-4 py-5 text-sm font-semibold text-[#C6D5CE]">
                    FreeYourMusic
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2420]">
                {COMPARE_ROWS.map((row, idx) => (
                  <tr key={row.feature} className="transition hover:bg-[#131B18]/60">
                    <td className="px-5 py-4 text-xs font-semibold text-[#9CB0A7] sm:text-sm">
                      {row.feature}
                    </td>
                    <td
                      className={`border-x border-[#1ED760]/35 bg-[#13291D]/90 px-5 py-4 font-semibold text-[#EFFAF3] ${
                        idx === 0 ? 'text-base sm:text-lg text-[#1ED760]' : 'text-xs sm:text-sm'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {idx > 0 && <Check className="h-3.5 w-3.5 shrink-0 text-[#1ED760]" />}
                        {row.beathop}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs text-[#9AAEA4] sm:text-sm">
                      {row.tuneferry}
                    </td>
                    <td className="px-4 py-4 text-xs text-[#9AAEA4] sm:text-sm">
                      {row.tunemymusic}
                    </td>
                    <td className="px-4 py-4 text-xs text-[#9AAEA4] sm:text-sm">
                      {row.soundiiz}
                    </td>
                    <td className="px-4 py-4 text-xs text-[#9AAEA4] sm:text-sm">
                      {row.freeyourmusic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <p className="mt-4 text-[11px] leading-relaxed text-[#71857C]">
          * Competitor pricing and limits reflect publicly listed plans as of December 2026 and
          may vary by billing cycle, currency, or promotions. Multi-platform tools (TuneMyMusic,
          Soundiiz, FreeYourMusic) also support transferring across different streaming services,
          while BeatHop is purpose-built for 100% free Spotify-to-Spotify library copies.
        </p>

        {showCta && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1E3128] bg-[#101815] p-5">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1ED760]" />
              <div>
                <p className="text-sm font-semibold text-[#F3F7F5]">
                  Ready to move your Spotify library for $0?
                </p>
                <p className="mt-0.5 text-xs text-[#8FA39A]">
                  Zero servers, zero subscriptions, and verified reconciliation on every transfer.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                to={startHref}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-5 py-2.5 text-xs font-semibold text-[#06120B] transition hover:bg-[#2BE46D]"
              >
                {clientId ? 'Open Workspace' : 'Start Free Setup'}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/support"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
              >
                <Coffee className="h-3.5 w-3.5" />
                Buy Me a $2 Coffee
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
