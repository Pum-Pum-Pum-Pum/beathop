# BeatHop — 100% Free, Zero-Server Spotify Library Transfer Tool

[![Live on Cloudflare Pages](https://img.shields.io/badge/Live-beathop.pages.dev-1ED760?style=flat-square&logo=cloudflarepages&logoColor=white)](https://beathop.pages.dev)
[![Price: $0 Forever](https://img.shields.io/badge/Price-%240%20Forever-1ED760?style=flat-square)](https://beathop.pages.dev/compare)
[![100% Client-Side PKCE](https://img.shields.io/badge/Auth-OAuth%202.0%20PKCE%20(Zero%20Backend)-0F2117?style=flat-square)](https://beathop.pages.dev/privacy)
[![Buy Me a Coffee](https://img.shields.io/badge/Support-Buy%20Me%20a%20%242%20Coffee-FF5E5B?style=flat-square&logo=ko-fi&logoColor=white)](https://ko-fi.com/pumpumpum)

**BeatHop** is a 100% free, browser-only React + TypeScript web app that copies your entire Spotify library between two Spotify accounts — **Liked Songs, playlists (including podcast episodes and intentional duplicate tracks), saved albums, followed artists, and saved shows** — with **no 500-track limit, no subscriptions, and zero backend servers**.

👉 **Live App:** [https://beathop.pages.dev](https://beathop.pages.dev)
👉 **Try Interactive Demo (No Login):** [https://beathop.pages.dev/app?demo=1](https://beathop.pages.dev/app?demo=1)
👉 **Compare ($0 vs. Paid Tools):** [https://beathop.pages.dev/compare](https://beathop.pages.dev/compare)
👉 **Step-by-Step Transfer Guide:** [https://beathop.pages.dev/guides/transfer-spotify-to-another-account-free](https://beathop.pages.dev/guides/transfer-spotify-to-another-account-free)

---

## Why BeatHop?

| Feature | **BeatHop** | TuneFerry | TuneMyMusic | Soundiiz | FreeYourMusic |
|---|---|---|---|---|---|
| **Price** | **$0 forever** | $4.99 once | ~$4.99/mo or $24/yr | $5/mo or $39/yr | Paid Pro plans |
| **Free tier limit** | **Unlimited (full library)** | 1 full playlist | 500 tracks | 200 per playlist | Capped song limit |
| **Full library transfer** | **All 5 categories** | Paid | Paid plan only | Paid plan only | Paid plan only |
| **Dry-run diff & safe resume** | **Built-in · zero duplicates** | Basic progress | Cloud queue | Cloud queue | App queue |
| **Your data** | **100% in your browser** | Stays on device | Their servers | Their servers | Desktop / mobile app |

*(Multi-platform tools like TuneMyMusic, Soundiiz, and FreeYourMusic also support moving across different streaming platforms; BeatHop is purpose-built for 100% free Spotify-to-Spotify library transfers.)*

---

## Three Core Reliability Guarantees

1. **Preview Before Transfer (Dry-Run Diff):**
   Scans your Source account (strictly read-only) and compares against Destination before sending any write. Shows exact counts of *Source*, *Already Exists*, *To Transfer*, and *Unavailable*, with explicit controls whenever playlist names collide.
2. **Duplicate-Safe Resume & Rate-Limit Resilience:**
   Saves automatic recovery checkpoints in browser IndexedDB (24h auto-expiry) with single-tab write locks. Respects Spotify HTTP 429 `Retry-After` windows, halts safely on `QUOTA_EXCEEDED`, and verifies destination playlist positions before retrying uncertain network writes so tracks and playlists are never duplicated.
3. **Verified Completion Report:**
   Re-checks Destination membership and ordered playlist items after writes finish, displaying `Status: VERIFIED`, *Retry Failed Items Only*, and sanitized CSV/JSON error logs (scrubbed of tokens and protected against spreadsheet formula injection).

---

## Privacy & Security Architecture

- **Zero Backend Servers:** Your browser speaks directly to `accounts.spotify.com` and `api.spotify.com` over HTTPS.
- **RFC 7636 OAuth 2.0 PKCE (SHA-256):** No Client Secret required; tokens stay in tab-isolated `sessionStorage` and vanish when the tab closes.
- **Read-Only Source Scopes:** Your original Spotify library is never modified or deleted.
- **Strict Content Security Policy (CSP) & Self-Hosted Fonts:** Zero third-party analytics, trackers, or cookies.
- **Private Playlists by Default:** Newly created playlists default to `public: false` unless explicitly changed.

---

## Quick Start (Hosted or Local)

### Use Hosted Version (Recommended — $0)
1. Open **[beathop.pages.dev/setup](https://beathop.pages.dev/setup)**.
2. Create a free Personal-tier Spotify Developer app on whichever of your two accounts has Spotify Premium (takes ~60 seconds), add `https://beathop.pages.dev/callback` as the Redirect URI, and add your second account under *Settings → User Management*.
3. Paste your 32-character Client ID, connect both accounts in the same tab, preview the dry-run diff, and transfer!

### Run Locally
```bash
npm install
npm run dev
# Open http://127.0.0.1:5173 (Spotify requires 127.0.0.1, not localhost)
```

### Run Tests & Production Build
```bash
npm run typecheck
npm test -- --run
npm run build
```

---

## Support BeatHop

BeatHop is **100% free forever** with zero paywalls. If it saved you time or a subscription fee, you can optionally support domain renewal with a voluntary **$2 coffee**:

☕ **[ko-fi.com/pumpumpum](https://ko-fi.com/pumpumpum)**

---

*Independent personal-use open-source project. Not affiliated with or endorsed by Spotify AB.*
