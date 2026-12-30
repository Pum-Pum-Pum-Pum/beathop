import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { CompareSection } from '../components/CompareSection';
import { BeatHopLogo, Navbar } from '../components/Navbar';
import { GITHUB_URL, GUIDE_PATH } from '../lib/seoConfig';

export function ComparePage() {
  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      <div className="border-b border-[#17201D] bg-[#090C0B] py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-4 sm:px-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
              Transparent Comparison
            </p>
            <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight sm:text-4xl">
              BeatHop ($0) vs. Paid Transfer Services
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#95A89F]">
              Moving your own Spotify library between accounts shouldn’t require a monthly
              subscription or handing your account tokens to someone else’s server.
            </p>
          </div>
          <Link
            to="/app?demo=1"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#24392F] bg-[#0F1C15] px-4 py-2 text-xs font-semibold text-[#8DE5AA] hover:bg-[#14261C]"
          >
            Try Interactive Demo
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <CompareSection showCta />

      <footer className="py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <BeatHopLogo />
          <div className="flex flex-wrap gap-5 text-xs text-[#92A69D]">
            <Link to="/" className="hover:text-[#F3F7F5]">
              Overview
            </Link>
            <Link to={GUIDE_PATH} className="hover:text-[#F3F7F5]">
              Transfer Guide
            </Link>
            <Link to="/setup" className="hover:text-[#F3F7F5]">
              Setup Guide
            </Link>
            <Link to="/support" className="hover:text-[#F3F7F5]">
              Buy Me a Coffee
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
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
