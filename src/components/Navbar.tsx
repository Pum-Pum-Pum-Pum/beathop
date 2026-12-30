import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Coffee, Menu, ShieldCheck, X } from 'lucide-react';
import { GUIDE_PATH } from '../lib/seoConfig';
import { useAppStore } from '../store/useAppStore';

export function BeatHopLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          width="64"
          height="64"
          rx="16"
          fill="#0F1714"
          stroke="#1ED760"
          strokeWidth="3"
        />
        <path
          d="M18 39c0-7.732 6.268-14 14-14 4.8 0 9.03 2.416 11.55 6.1"
          stroke="#1ED760"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M39 25l5.5 6.5-8 1.5"
          stroke="#1ED760"
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="20" cy="42" r="5" fill="#1ED760" />
        <circle cx="44" cy="42" r="5" fill="#F3F7F5" />
      </svg>
      {!compact && (
        <span className="text-[17px] font-bold tracking-tight text-[#F3F7F5]">
          Beat<span className="text-[#1ED760]">Hop</span>
        </span>
      )}
    </span>
  );
}

export function Navbar() {
  const { pathname } = useLocation();
  const clientId = useAppStore((s) => s.clientId);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isLanding = pathname === '/';
  const primaryHref = clientId ? '/app' : '/setup';
  const primaryLabel = clientId ? 'Open Workspace' : 'Start Setup';

  return (
    <header className="sticky top-0 z-40 border-b border-[#1A2421] bg-[#090C0B]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1ED760] rounded-lg"
        >
          <BeatHopLogo />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 rounded-full border border-[#1E2825] bg-[#111615] px-2 py-1 md:flex">
          {isLanding ? (
            <>
              <a
                href="#guarantees"
                className="rounded-full px-3.5 py-1.5 text-sm text-[#A3B3AC] transition hover:bg-[#19221F] hover:text-[#F3F7F5]"
              >
                Guarantees
              </a>
              <a
                href="#compare"
                className="rounded-full px-3.5 py-1.5 text-sm text-[#A3B3AC] transition hover:bg-[#19221F] hover:text-[#F3F7F5]"
              >
                Compare
              </a>
              <a
                href="#how-it-works"
                className="rounded-full px-3.5 py-1.5 text-sm text-[#A3B3AC] transition hover:bg-[#19221F] hover:text-[#F3F7F5]"
              >
                How it works
              </a>
              <a
                href="#faq"
                className="rounded-full px-3.5 py-1.5 text-sm text-[#A3B3AC] transition hover:bg-[#19221F] hover:text-[#F3F7F5]"
              >
                FAQ
              </a>
              <Link
                to="/privacy"
                className="rounded-full px-3.5 py-1.5 text-sm text-[#A3B3AC] transition hover:bg-[#19221F] hover:text-[#F3F7F5]"
              >
                Privacy
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/"
                className="rounded-full px-3.5 py-1.5 text-sm text-[#A3B3AC] transition hover:bg-[#19221F] hover:text-[#F3F7F5]"
              >
                Overview
              </Link>
              <Link
                to="/compare"
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${
                  pathname === '/compare'
                    ? 'bg-[#1A2622] font-medium text-[#F3F7F5]'
                    : 'text-[#A3B3AC] hover:bg-[#19221F] hover:text-[#F3F7F5]'
                }`}
              >
                Compare
              </Link>
              <Link
                to="/setup"
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${
                  pathname === '/setup'
                    ? 'bg-[#1A2622] font-medium text-[#F3F7F5]'
                    : 'text-[#A3B3AC] hover:bg-[#19221F] hover:text-[#F3F7F5]'
                }`}
              >
                Setup Guide
              </Link>
              <Link
                to="/app"
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${
                  pathname === '/app'
                    ? 'bg-[#1A2622] font-medium text-[#F3F7F5]'
                    : 'text-[#A3B3AC] hover:bg-[#19221F] hover:text-[#F3F7F5]'
                }`}
              >
                Workspace
              </Link>
              <Link
                to="/privacy"
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${
                  pathname === '/privacy'
                    ? 'bg-[#1A2622] font-medium text-[#F3F7F5]'
                    : 'text-[#A3B3AC] hover:bg-[#19221F] hover:text-[#F3F7F5]'
                }`}
              >
                Privacy
              </Link>
            </>
          )}
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5">
          <span className="hidden items-center gap-1.5 rounded-full border border-[#1E2B26] bg-[#0F1714] px-3 py-1 text-xs font-medium text-[#8EC9A4] xl:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-[#1ED760]" />
            100% In-Browser
          </span>
          <Link
            to="/support"
            className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition sm:inline-flex ${
              pathname === '/support'
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200 hover:border-amber-400/50 hover:bg-amber-500/20'
            }`}
          >
            <Coffee className="h-3.5 w-3.5 text-amber-400" />
            Buy a Coffee
          </Link>
          <Link
            to={primaryHref}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-4 py-2 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D] active:scale-[0.98]"
          >
            {primaryLabel}
            <ArrowRight className="h-4 w-4" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#222D29] bg-[#111615] text-[#C6D3CD] md:hidden"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="border-t border-[#1A2421] bg-[#0D1211] px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-[#D6E0DC] hover:bg-[#171E1C]"
            >
              Overview
            </Link>
            <Link
              to="/compare"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-[#D6E0DC] hover:bg-[#171E1C]"
            >
              Compare ($0 vs Others)
            </Link>
            <Link
              to={GUIDE_PATH}
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-[#D6E0DC] hover:bg-[#171E1C]"
            >
              Free Transfer Guide
            </Link>
            <Link
              to="/setup"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-[#D6E0DC] hover:bg-[#171E1C]"
            >
              Setup Guide
            </Link>
            <Link
              to="/app"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-[#D6E0DC] hover:bg-[#171E1C]"
            >
              Workspace
            </Link>
            <Link
              to="/privacy"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-[#D6E0DC] hover:bg-[#171E1C]"
            >
              Privacy & Data
            </Link>
            <Link
              to="/support"
              onClick={() => setMobileOpen(false)}
              className="mt-1 inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-200 hover:bg-amber-500/20"
            >
              <Coffee className="h-4 w-4 text-amber-400" />
              Buy Me a $2 Coffee
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
