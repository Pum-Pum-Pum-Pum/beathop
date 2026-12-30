import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Coffee,
  Copy,
  CreditCard,
  ExternalLink,
  Heart,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { BeatHopLogo, Navbar } from '../components/Navbar';
import { copyTextToClipboard } from '../lib/clipboard';
import { COFFEE_TIERS, SUPPORT_CONFIG } from '../lib/supportConfig';

export function SupportPage() {
  const [selectedCount, setSelectedCount] = useState<number>(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const selectedTier =
    COFFEE_TIERS.find((t) => t.count === selectedCount) ?? COFFEE_TIERS[0];

  const handleCopyKofiUrl = async () => {
    setCopyError(null);
    const res = await copyTextToClipboard(SUPPORT_CONFIG.kofiUrl);
    if (res.ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopyError(res.error ?? 'Select and copy the Ko-fi link manually.');
    }
  };

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        {/* Hero Header */}
        <div className="text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-1.5 text-xs font-semibold text-amber-200">
            <Coffee className="h-3.5 w-3.5 text-amber-400" />
            100% Free Tool · Voluntary Tips Only
          </div>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
            Buy <span className="text-[#1ED760]">{SUPPORT_CONFIG.creatorName}</span> a{' '}
            <span className="text-amber-300">${SUPPORT_CONFIG.coffeePriceUsd} coffee</span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#9DB0A7] sm:text-base">
            BeatHop is completely free — no subscriptions, no track limits, no paywalls,
            and zero server storage. If BeatHop saved you time moving your Spotify
            library, a voluntary <strong className="text-[#F3F7F5]">$2 coffee</strong>{' '}
            helps cover domain costs and future updates.
          </p>
        </div>

        {/* Main Ko-fi Checkout Card */}
        <div className="mt-10 grid gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#22352C] bg-[#111615] p-6 shadow-2xl shadow-black/40 sm:p-8 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2724] pb-4">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#1ED760]">
                  Secure Checkout via Ko-fi + Stripe
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#F3F7F5]">
                  Choose how many coffees
                </h2>
              </div>
              <span className="rounded-full border border-[#1E3B2B] bg-[#0F2117] px-3 py-1 font-mono text-xs font-semibold text-[#83E3A4]">
                ${SUPPORT_CONFIG.coffeePriceUsd} each
              </span>
            </div>

            {/* Coffee Tier Picker */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              {COFFEE_TIERS.map((tier) => {
                const active = tier.count === selectedCount;
                return (
                  <button
                    key={tier.count}
                    type="button"
                    onClick={() => setSelectedCount(tier.count)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-[#1ED760] bg-[#112419] ring-1 ring-[#1ED760]/40'
                        : 'border-[#1E2A26] bg-[#0C110F] hover:border-[#2C3E38] hover:bg-[#131B18]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F3F7F5]">
                        {tier.label}
                      </span>
                      <span
                        className={`font-mono text-sm font-bold ${
                          active ? 'text-[#1ED760]' : 'text-[#A8BBB2]'
                        }`}
                      >
                        ${tier.amountUsd}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#869B92]">
                      {tier.note}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Primary Ko-fi Action Button */}
            <a
              href={SUPPORT_CONFIG.kofiUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#1ED760] px-6 py-3.5 text-sm font-bold text-[#06120B] transition hover:bg-[#2BE46D] active:scale-[0.99]"
            >
              <Coffee className="h-4 w-4" />
              Support ${selectedTier.amountUsd} on Ko-fi ({selectedTier.label})
              <ExternalLink className="h-4 w-4" />
            </a>

            <p className="mt-3 text-center text-[11px] text-[#7D9289]">
              Opens <code className="font-mono text-[#B7C9C0]">ko-fi.com/{SUPPORT_CONFIG.kofiHandle}</code>{' '}
              in a new tab — Stripe handles payment securely. No Ko-fi account required to tip.
            </p>

            {/* Accepted Payment Methods */}
            <div className="mt-6 border-t border-[#1D2724] pt-5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#9DB0A7]">
                <CreditCard className="h-3.5 w-3.5 text-[#1ED760]" />
                Accepted payment methods (via Stripe on Ko-fi)
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {SUPPORT_CONFIG.paymentMethods.map((method) => (
                  <span
                    key={method}
                    className="rounded-full border border-[#22302B] bg-[#0C110F] px-3 py-1 text-[11px] font-medium text-[#C8D8D1]"
                  >
                    {method}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Direct Link & Transparency */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#7D9289]">
                Direct Ko-fi Page
              </p>
              <p className="mt-2 text-sm font-semibold text-[#F3F7F5]">
                {SUPPORT_CONFIG.creatorName}
              </p>
              <p className="mt-1 text-xs italic leading-relaxed text-[#95A89F]">
                “{SUPPORT_CONFIG.tagline}”
              </p>

              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-[#23322D] bg-[#0B100E] px-3 py-2">
                <code className="select-all truncate font-mono text-xs text-[#1ED760]">
                  {SUPPORT_CONFIG.kofiUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyKofiUrl}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#283933] bg-[#151F1C] px-2.5 py-1 text-[11px] font-medium text-[#DCE8E2] hover:bg-[#1D2A26]"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3 w-3 text-[#1ED760]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              {copyError && (
                <p role="alert" className="mt-2 text-xs text-amber-300">
                  {copyError}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[#1E2A26] bg-[#111615] p-5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#F3F7F5]">
                <Heart className="h-4 w-4 text-[#1ED760]" />
                100% Voluntary · Zero Paywall Pledge
              </div>
              <ul className="mt-3 space-y-2.5 text-[#95A89F]">
                <li className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1ED760]" />
                  <span>Every BeatHop feature works identically for $0 whether you tip or not.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1ED760]" />
                  <span>
                    Zero embedded payment trackers on BeatHop — clicking Support opens Ko-fi
                    directly, keeping BeatHop’s strict privacy CSP intact.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1ED760]" />
                  <span>
                    BeatHop never sees or touches your card details; all tips process directly via
                    Ko-fi and Stripe.
                  </span>
                </li>
              </ul>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#24322D] bg-[#111615] px-4 py-2 text-xs font-medium text-[#D6E2DC] hover:bg-[#171E1C]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Workspace
              </Link>
              <Link
                to="/compare"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#24322D] bg-[#111615] px-4 py-2 text-xs font-medium text-[#D6E2DC] hover:bg-[#171E1C]"
              >
                Compare ($0 vs Others)
              </Link>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-[#17201D] py-8">
        <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <BeatHopLogo />
          <p className="text-xs text-[#798D84]">
            Independent personal-use tool. Not affiliated with or endorsed by Spotify AB.
          </p>
        </div>
      </footer>
    </div>
  );
}
