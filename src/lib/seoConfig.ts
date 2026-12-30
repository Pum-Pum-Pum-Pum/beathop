import { useEffect } from 'react';

export const SITE_URL = (
  import.meta.env?.VITE_SITE_URL || 'https://beathop.pages.dev'
).replace(/\/+$/, '');

export const GITHUB_URL = 'https://github.com/Pum-Pum-Pum-Pum/beathop';
export const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;
export const GUIDE_PATH = '/guides/transfer-spotify-to-another-account-free';

export interface RouteSeoMeta {
  path: string;
  title: string;
  description: string;
  keywords: string;
  robots?: string;
  ogType?: 'website' | 'article';
  jsonLd?: Record<string, unknown>[];
}

const SOFTWARE_APP_SCHEMA: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'BeatHop',
  url: `${SITE_URL}/`,
  applicationCategory: 'UtilitiesApplication',
  operatingSystem: 'Any (Web Browser)',
  browserRequirements: 'Requires a modern web browser with JavaScript enabled',
  isAccessibleForFree: true,
  description:
    '100% free, browser-only Spotify library transfer tool. Copy unlimited Liked Songs, playlists, saved albums, followed artists, and podcasts between two Spotify accounts using official PKCE OAuth with dry-run diff preview, duplicate-safe resume, and verified completion.',
  image: OG_IMAGE_URL,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
  featureList: [
    'Transfer unlimited Liked Songs, playlists, saved albums, followed artists, and saved podcasts between Spotify accounts for $0',
    '100% browser-local execution with zero backend servers and strict Content Security Policy',
    'Official Spotify OAuth 2.0 Authorization Code with PKCE (RFC 7636) and read-only Source scopes',
    'Pre-transfer dry-run comparison preview with explicit playlist name-collision controls',
    'Duplicate-safe browser recovery checkpoints with automatic rate-limit and quota pause handling',
    'Post-transfer destination verification report with Retry Failed Items Only and sanitized error logs',
  ],
  sameAs: [GITHUB_URL],
};

const LANDING_FAQ_SCHEMA: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Is BeatHop really free to transfer unlimited Spotify songs and playlists?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. BeatHop is $0 forever with no 500-track cap, no subscriptions, and no paywalls. It transfers Liked Songs, playlists, saved albums, followed artists, and saved podcasts directly in your browser using your own free Spotify Developer Client ID.',
      },
    },
    {
      '@type': 'Question',
      name: 'Do I need Spotify Premium to use BeatHop?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Only one of your two accounts needs Spotify Premium. Under Spotify Personal API tier rules, create the free Developer Dashboard app while signed into whichever account has Premium (even if it is your Destination account), then add your second account under Settings > User Management. Once set up, you can copy in either direction.',
      },
    },
    {
      '@type': 'Question',
      name: 'Will BeatHop ever modify or delete anything in my source Spotify account?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'No. BeatHop requests strictly read-only permissions for your Source account and never issues write calls against it. Your original Spotify library remains completely untouched.',
      },
    },
    {
      '@type': 'Question',
      name: 'Will my Liked Songs stay in their original order?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'BeatHop reverses missing Liked Songs before writing so the oldest tracks are added first and newest last, preserving your Liked Songs order as closely as Spotify allows. Spotify Web API does not accept original historical save timestamps.',
      },
    },
    {
      '@type': 'Question',
      name: 'What happens if my internet drops or Spotify hits a rate limit mid-transfer?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'BeatHop saves automatic recovery checkpoints in browser IndexedDB before each batch, handles HTTP 429 rate limits and QUOTA_EXCEEDED pauses automatically, and verifies destination playlist positions before retrying uncertain writes so tracks and playlists are never duplicated.',
      },
    },
    {
      '@type': 'Question',
      name: 'Does BeatHop send my Spotify tokens or library to any server?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Never. BeatHop is 100% client-side with zero backend servers. Your browser communicates directly with accounts.spotify.com and api.spotify.com using PKCE, tokens live only in tab-isolated sessionStorage, and temporary recovery checkpoints auto-expire after 24 hours.',
      },
    },
  ],
};

const HOWTO_TRANSFER_SCHEMA: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: 'How to Transfer Your Spotify Library Between Two Accounts for Free',
  description:
    'Copy Liked Songs, playlists, saved albums, followed artists, and saved podcasts from one Spotify account to another for $0 using BeatHop in your browser.',
  totalTime: 'PT5M',
  estimatedCost: {
    '@type': 'MonetaryAmount',
    currency: 'USD',
    value: '0',
  },
  step: [
    {
      '@type': 'HowToStep',
      position: 1,
      name: 'Create a free Spotify Developer App (60 seconds)',
      text: 'Sign into the Spotify Developer Dashboard with whichever account has Spotify Premium, create a Web API app, add BeatHop callback Redirect URI, add your second Spotify account under Settings > User Management, and paste the 32-character Client ID into BeatHop.',
    },
    {
      '@type': 'HowToStep',
      position: 2,
      name: 'Connect Source and Destination accounts in one browser tab',
      text: 'Connect your Source account with read-only permissions, then sign out of Spotify in a helper tab and connect your Destination account in the same BeatHop tab.',
    },
    {
      '@type': 'HowToStep',
      position: 3,
      name: 'Preview dry-run diff, start transfer, and verify completion',
      text: 'Click Compare Libraries (Dry Run) to see exact counts of existing, missing, and skipped items, choose how to handle any colliding playlist names, start copying, and confirm Status: VERIFIED in the Final Reconciliation Report.',
    },
  ],
};

export const ROUTE_SEO: Record<string, RouteSeoMeta> = {
  '/': {
    path: '/',
    title: 'BeatHop — Free Spotify Library & Playlist Transfer Tool (No Track Limits)',
    description:
      'Transfer unlimited Liked Songs, playlists, saved albums, followed artists & podcasts between Spotify accounts for $0 forever. 100% browser-local PKCE, dry-run diff preview, duplicate-free resume, and verified completion.',
    keywords:
      'transfer spotify library free, move spotify playlists to another account free, transfer spotify liked songs free, free alternative to tunemymusic, free alternative to soundiiz, spotify account migration, zero server spotify transfer',
    ogType: 'website',
    jsonLd: [SOFTWARE_APP_SCHEMA, LANDING_FAQ_SCHEMA, HOWTO_TRANSFER_SCHEMA],
  },
  '/compare': {
    path: '/compare',
    title: 'BeatHop ($0 Forever) vs TuneFerry, TuneMyMusic, Soundiiz & FreeYourMusic',
    description:
      'Honest side-by-side comparison of Spotify library transfer tools. Move unlimited Liked Songs and playlists between Spotify accounts for $0 with zero servers and no 500-track cap.',
    keywords:
      'free alternative to tunemymusic, free alternative to soundiiz, tuneferry alternative free, freeyourmusic free alternative, transfer over 500 spotify tracks free',
    ogType: 'website',
    jsonLd: [
      SOFTWARE_APP_SCHEMA,
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'BeatHop ($0) vs. Paid Spotify Transfer Services',
        url: `${SITE_URL}/compare`,
        description:
          'Side-by-side comparison of BeatHop ($0 forever, unlimited Spotify-to-Spotify library copy) against TuneFerry, TuneMyMusic, Soundiiz, and FreeYourMusic.',
      },
    ],
  },
  [GUIDE_PATH]: {
    path: GUIDE_PATH,
    title:
      'How to Transfer Spotify Liked Songs & Playlists to Another Account Free (No 500-Track Limit) | BeatHop',
    description:
      'Complete step-by-step guide to transferring your entire Spotify library (Liked Songs, playlists, saved albums, followed artists, podcasts) to a new Spotify account for $0 in your browser.',
    keywords:
      'how to transfer spotify liked songs to another account free, move spotify library to new account, transfer spotify playlists without 500 song limit, copy spotify account free',
    ogType: 'article',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline:
          'How to Transfer Spotify Liked Songs & Playlists to Another Account for Free (No 500-Track Limit)',
        description:
          'Move your entire Spotify library between two Spotify accounts for $0 using official PKCE OAuth, dry-run diff previews, and verified completion.',
        datePublished: '2026-12-30',
        dateModified: '2026-12-30',
        author: { '@type': 'Person', name: 'PumPumPum' },
        publisher: { '@type': 'Organization', name: 'BeatHop', url: `${SITE_URL}/` },
        image: OG_IMAGE_URL,
        mainEntityOfPage: `${SITE_URL}${GUIDE_PATH}`,
      },
      HOWTO_TRANSFER_SCHEMA,
      LANDING_FAQ_SCHEMA,
    ],
  },
  '/setup': {
    path: '/setup',
    title: '60-Second Spotify Developer App Setup Guide (Free PKCE) | BeatHop',
    description:
      'Configure your free Personal-tier Spotify Client ID and Redirect URI in 60 seconds so BeatHop transfers your Spotify library 100% in your browser with zero servers.',
    keywords:
      'spotify developer client id setup, spotify pkce redirect uri, beathop setup guide, transfer spotify personal tier',
    ogType: 'website',
    jsonLd: [HOWTO_TRANSFER_SCHEMA],
  },
  '/privacy': {
    path: '/privacy',
    title: 'Privacy, Zero-Server Security & Local Data Handling | BeatHop',
    description:
      'How BeatHop protects your Spotify account: RFC 7636 PKCE, strictly read-only Source scopes, strict Content Security Policy, zero backend storage, and one-click local data wipe.',
    keywords:
      'spotify transfer privacy, zero server spotify tool, browser local pkce spotify, open source spotify transfer',
    ogType: 'website',
  },
  '/support': {
    path: '/support',
    title: 'Support BeatHop — Buy PumPumPum a Voluntary $2 Coffee',
    description:
      'BeatHop is 100% free forever with no subscriptions or track limits. Optionally buy PumPumPum a $2 coffee on Ko-fi to help cover domain costs.',
    keywords: 'support beathop, buy beathop a coffee, free spotify transfer tool',
    ogType: 'website',
  },
  '/app': {
    path: '/app',
    title: 'Transfer Workspace & Interactive Demo | BeatHop',
    description:
      'Connect your Source and Destination Spotify accounts or launch the no-login Interactive Demo to preview dry-run diffs, live 5-category progress, and verified reconciliation.',
    keywords: 'beathop workspace, spotify transfer workspace, spotify library diff preview',
    robots: 'index, follow',
    ogType: 'website',
  },
  '/callback': {
    path: '/callback',
    title: 'Completing Spotify Sign-In | BeatHop',
    description: 'Completing browser-local Spotify PKCE sign-in.',
    keywords: 'beathop callback',
    robots: 'noindex, nofollow',
    ogType: 'website',
  },
};

export function getSeoForPath(pathname: string): RouteSeoMeta {
  const clean = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  return ROUTE_SEO[clean] ?? ROUTE_SEO['/'];
}

function escapeAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Generates static HTML head tags (title, meta, canonical, Open Graph, Twitter Card, JSON-LD)
 * for build-time pre-rendering so search engines and AI crawlers read rich metadata immediately.
 */
export function buildStaticHeadTags(pathname: string): string {
  const seo = getSeoForPath(pathname);
  const canonicalUrl = seo.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${seo.path}`;
  const robots = seo.robots ?? 'index, follow';
  const ogType = seo.ogType ?? 'website';

  const lines = [
    `<title>${escapeHtml(seo.title)}</title>`,
    `<meta name="description" content="${escapeAttr(seo.description)}" />`,
    `<meta name="keywords" content="${escapeAttr(seo.keywords)}" />`,
    `<meta name="robots" content="${escapeAttr(robots)}" />`,
    `<meta name="theme-color" content="#090C0B" />`,
    `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="BeatHop" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeAttr(seo.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(seo.description)}" />`,
    `<meta property="og:image" content="${escapeAttr(OG_IMAGE_URL)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="BeatHop — 100% Free Spotify Library Transfer Tool with Zero Servers and Verified Completion" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(seo.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(OG_IMAGE_URL)}" />`,
  ];

  if (seo.jsonLd && seo.jsonLd.length > 0) {
    for (const schema of seo.jsonLd) {
      // Escape '<' inside JSON-LD so closing script tags can never break HTML parsing
      const safeJson = JSON.stringify(schema).replace(/</g, '\\u003c');
      lines.push(`<script type="application/ld+json">${safeJson}</script>`);
    }
  }

  return lines.join('\n    ');
}

function upsertMeta(attrName: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attrName}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Keeps document title, description, canonical link, and Open Graph tags accurate
 * during client-side React Router navigation.
 */
export function useRouteSeo(pathname: string): void {
  useEffect(() => {
    const seo = getSeoForPath(pathname);
    const canonicalUrl = seo.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${seo.path}`;

    document.title = seo.title;
    upsertMeta('name', 'description', seo.description);
    upsertMeta('name', 'robots', seo.robots ?? 'index, follow');
    upsertMeta('property', 'og:title', seo.title);
    upsertMeta('property', 'og:description', seo.description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('name', 'twitter:title', seo.title);
    upsertMeta('name', 'twitter:description', seo.description);

    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', canonicalUrl);
  }, [pathname]);
}
