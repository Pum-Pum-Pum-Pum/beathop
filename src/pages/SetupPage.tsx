import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  HelpCircle,
  Info,
  KeyRound,
  ShieldAlert,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import {
  getLoopbackUrlForCurrentLocation,
  getRedirectUri,
  isLocalhostOrigin,
} from '../lib/auth/pkce';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  EXAMPLE_CLIENT_ID,
  getSetupCompletedSteps,
  saveSetupCompletedSteps,
  validateClientId,
} from '../lib/storage/localPrefs';
import { useAppStore } from '../store/useAppStore';

export function SetupPage() {
  const navigate = useNavigate();
  const savedClientId = useAppStore((s) => s.clientId);
  const verifiedClientId = useAppStore((s) => s.verifiedClientId);
  const setClientId = useAppStore((s) => s.setClientId);

  // Track Steps 1, 2, and 3 independently — saving a Client ID only completes Step 3!
  const [completedSteps, setCompletedSteps] = useState<number[]>(() => {
    const stored = getSetupCompletedSteps();
    if (savedClientId && !stored.includes(3)) {
      return [...stored, 3];
    }
    return stored;
  });

  const [activeStep, setActiveStep] = useState<number>(() => {
    const done = getSetupCompletedSteps();
    if (!done.includes(1)) return 1;
    if (!done.includes(2)) return 2;
    return 3;
  });

  const [clientIdInput, setClientIdInput] = useState(savedClientId);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showClientIdHint, setShowClientIdHint] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const redirectUri = getRedirectUri();
  const onLocalhost = isLocalhostOrigin();
  const isVerifiedWithSpotify = Boolean(savedClientId && verifiedClientId === savedClientId);

  const markStepDone = (step: number, nextStep?: number) => {
    const updated = Array.from(new Set([...completedSteps, step]));
    setCompletedSteps(updated);
    saveSetupCompletedSteps(updated);
    if (nextStep) setActiveStep(nextStep);
  };

  const handleCopyRedirectUri = async () => {
    setCopyError(null);
    const result = await copyTextToClipboard(redirectUri);
    if (result.ok) {
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } else {
      setCopiedUri(false);
      setCopyError(result.error ?? 'Could not copy automatically.');
    }
  };

  const handleSaveClientId = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateClientId(clientIdInput);
    if (!check.valid) {
      setValidationError(check.error ?? 'Invalid Client ID.');
      if (check.isExampleId) {
        setShowClientIdHint(true);
      }
      return;
    }
    setValidationError(null);
    setClientId(check.normalized);
    // Only mark Step 3 done — Steps 1 and 2 remain tracked independently
    markStepDone(3);
    navigate('/app');
  };

  const doneCount = [1, 2, 3].filter((n) => completedSteps.includes(n)).length;

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        {/* Localhost -> 127.0.0.1 safety guard */}
        {onLocalhost && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold text-amber-100">
                  Spotify rejects <code className="font-mono">localhost</code> redirect URIs
                </p>
                <p className="mt-0.5 text-xs text-amber-200/85">
                  Switch to <code className="font-mono">127.0.0.1</code> so the
                  callback URL matches Spotify’s loopback requirement.
                </p>
              </div>
            </div>
            <a
              href={getLoopbackUrlForCurrentLocation()}
              className="rounded-full bg-amber-400 px-4 py-1.5 text-xs font-semibold text-[#161205] hover:bg-amber-300"
            >
              Open on 127.0.0.1
            </a>
          </div>
        )}

        {/* Header & Progress Bar */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1ED760]">
              One-Time Setup
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight">
              Connect your Spotify Developer App
            </h1>
            <p className="mt-2 text-sm text-[#95A89F]">
              Because BeatHop runs completely in your browser with no servers, it
              connects directly to Spotify using your own Personal Client ID.
            </p>
          </div>
          <div className="text-right">
            <span className="font-mono text-xs font-semibold text-[#1ED760]">
              {doneCount} of 3 complete
            </span>
          </div>
        </div>

        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#171E1C]">
          <div
            className="h-full rounded-full bg-[#1ED760] transition-all duration-300"
            style={{ width: `${doneCount === 0 ? 4 : (doneCount / 3) * 100}%` }}
          />
        </div>

        {/* Pre-flight Expectations */}
        <div className="mt-6 grid gap-3 rounded-2xl border border-[#1C2623] bg-[#101514] p-4 sm:grid-cols-3">
          <div className="flex items-start gap-2.5 text-xs text-[#9DB0A7]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
            <span>
              Create the app while signed into{' '}
              <strong className="text-[#E6EFEA]">whichever account has Spotify Premium</strong>{' '}
              (even if it’s your Destination) — you can still copy in either direction.
            </span>
          </div>
          <div className="flex items-start gap-2.5 text-xs text-[#9DB0A7]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
            <span>
              The app owner is authorized automatically — only add the{' '}
              <strong className="text-[#E6EFEA]">second account</strong> in User Management.
            </span>
          </div>
          <div className="flex items-start gap-2.5 text-xs text-[#9DB0A7]">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#1ED760]" />
            <span>
              No Client Secret needed. Your Client ID stays strictly on this device.
            </span>
          </div>
        </div>

        {/* 3-Step Collapsible Accordion */}
        <div className="mt-6 space-y-3">
          {/* Step 1 */}
          <div className="overflow-hidden rounded-2xl border border-[#1F2A26] bg-[#111615]">
            <button
              type="button"
              onClick={() => setActiveStep(activeStep === 1 ? 0 : 1)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#151C1A]"
            >
              <div className="flex items-center gap-3.5">
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    completedSteps.includes(1)
                      ? 'bg-[#1ED760] text-[#06120B]'
                      : 'border border-[#2A3833] bg-[#171E1C] text-[#D2DFD9]'
                  }`}
                >
                  {completedSteps.includes(1) ? <Check className="h-4 w-4" /> : '1'}
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[#F3F7F5] sm:text-base">
                    Create a free Spotify App & add the Redirect URI
                  </h2>
                  <p className="text-xs text-[#899D94]">
                    Takes about 60 seconds in the Spotify Developer Dashboard
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-[#899D94] transition-transform ${
                  activeStep === 1 ? 'rotate-180 text-[#1ED760]' : ''
                }`}
              />
            </button>

            {activeStep === 1 && (
              <div className="border-t border-[#1C2623] px-5 py-5 text-sm text-[#B4C4BC]">
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    <strong className="text-amber-50">Important: Use your Premium account here.</strong>{' '}
                    If only one of your two Spotify accounts has Premium, sign into the Developer
                    Dashboard with that <strong>Premium</strong> account — even if it will be your
                    Destination account. Creating the app on a Free account causes Spotify to reject
                    sign-in with 403 Forbidden. You can still transfer in either direction afterward.
                  </span>
                </div>

                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-[#253B30] bg-[#0F2017] px-4 py-2 text-xs font-semibold text-[#7CE4A0] transition hover:bg-[#142B1F]"
                >
                  Open Spotify Developer Dashboard
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                <p className="mt-4 text-xs leading-relaxed text-[#94A79E]">
                  While signed in with your <strong className="text-[#E6EFEA]">Premium</strong>{' '}
                  account, click <strong className="text-[#E6EFEA]">Create app</strong> and fill
                  in these exact fields:
                </p>

                <div className="mt-4 divide-y divide-[#1D2724] rounded-xl border border-[#1E2825] bg-[#0C110F] text-xs">
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-3">
                    <span className="text-[#889B92]">App name & description</span>
                    <span className="font-medium text-[#E9F2EE]">BeatHop (anything you like)</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-3">
                    <span className="text-[#889B92]">Website</span>
                    <span className="font-medium text-[#E9F2EE]">Leave empty</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 px-4 py-3">
                    <span className="text-[#889B92]">Which API/SDKs are you planning to use?</span>
                    <span className="font-medium text-[#1ED760]">Check “Web API”</span>
                  </div>
                  <div className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#889B92]">Exact Redirect URI (required)</span>
                      <span className="text-[11px] text-[#7D9289]">Click Add, then Save</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#24362E] bg-[#111917] px-3 py-2">
                      <code className="select-all break-all font-mono text-xs text-[#1ED760]">
                        {redirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyRedirectUri}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-3 py-1 text-xs font-semibold text-[#06120B] transition hover:bg-[#2BE46D]"
                      >
                        {copiedUri ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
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
                </div>

                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => markStepDone(1, 2)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1C2A24] px-4 py-2 text-xs font-semibold text-[#E8F2EE] transition hover:bg-[#243830]"
                  >
                    I’ve created the app
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 2 */}
          <div className="overflow-hidden rounded-2xl border border-[#1F2A26] bg-[#111615]">
            <button
              type="button"
              onClick={() => setActiveStep(activeStep === 2 ? 0 : 2)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#151C1A]"
            >
              <div className="flex items-center gap-3.5">
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    completedSteps.includes(2)
                      ? 'bg-[#1ED760] text-[#06120B]'
                      : 'border border-[#2A3833] bg-[#171E1C] text-[#D2DFD9]'
                  }`}
                >
                  {completedSteps.includes(2) ? <Check className="h-4 w-4" /> : '2'}
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-[#F3F7F5] sm:text-base">
                    Authorize your second Spotify account
                  </h2>
                  <p className="text-xs text-[#899D94]">
                    In Spotify Developer Dashboard → your app → Settings → User Management tab
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-[#899D94] transition-transform ${
                  activeStep === 2 ? 'rotate-180 text-[#1ED760]' : ''
                }`}
              />
            </button>

            {activeStep === 2 && (
              <div className="border-t border-[#1C2623] px-5 py-5 text-sm text-[#B4C4BC]">
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-[#253B30] bg-[#0F2017] px-4 py-2 text-xs font-semibold text-[#7CE4A0] transition hover:bg-[#142B1F]"
                >
                  Open Spotify Developer Dashboard
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                <p className="mt-4 text-xs leading-relaxed text-[#9DB0A7]">
                  In the <strong className="text-[#F3F7F5]">Spotify Developer Dashboard</strong>{' '}
                  (<code className="font-mono text-[#D0E0D8]">developer.spotify.com/dashboard</code> —{' '}
                  <em>not</em> the regular Spotify music player), click your{' '}
                  <strong className="text-[#F3F7F5]">BeatHop</strong> app → click{' '}
                  <strong className="text-[#F3F7F5]">Settings</strong> → open the{' '}
                  <strong className="text-[#F3F7F5]">User Management</strong> tab (next to{' '}
                  <em>Basic Information</em>).
                </p>

                <p className="mt-2.5 text-xs leading-relaxed text-[#9DB0A7]">
                  The Premium account that owns this app is{' '}
                  <strong className="text-[#1ED760]">already authorized automatically</strong>.
                  Click <strong className="text-[#F3F7F5]">Add user</strong> and enter the{' '}
                  <strong className="text-[#F3F7F5]">Full Name</strong> and exact{' '}
                  <strong className="text-[#F3F7F5]">Spotify email address</strong> of your other
                  account (for example, your Free/non-Premium account — Personal apps support up to
                  5 additional users).
                </p>

                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#22303B] bg-[#0D141A] p-3.5 text-xs text-[#9CC5DF]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
                  <span>
                    Spotify’s login screen can still appear even if an account isn’t
                    allowlisted yet — BeatHop automatically tests each profile right after
                    sign-in and alerts you clearly if an account still needs to be added in
                    User Management.
                  </span>
                </div>

                <div className="mt-5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => markStepDone(2, 3)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1C2A24] px-4 py-2 text-xs font-semibold text-[#E8F2EE] transition hover:bg-[#243830]"
                  >
                    Second account added
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 3 */}
          <div className="overflow-hidden rounded-2xl border border-[#1F2A26] bg-[#111615]">
            <button
              type="button"
              onClick={() => setActiveStep(activeStep === 3 ? 0 : 3)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#151C1A]"
            >
              <div className="flex items-center gap-3.5">
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    completedSteps.includes(3)
                      ? 'bg-[#1ED760] text-[#06120B]'
                      : 'border border-[#2A3833] bg-[#171E1C] text-[#D2DFD9]'
                  }`}
                >
                  {completedSteps.includes(3) ? <Check className="h-4 w-4" /> : '3'}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[#F3F7F5] sm:text-base">
                      Paste your Spotify Client ID
                    </h2>
                    {savedClientId && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                          isVerifiedWithSpotify
                            ? 'border-[#1E3B2B] bg-[#0F2117] text-[#83E3A4]'
                            : 'border-[#25363E] bg-[#101A20] text-[#8ACCF3]'
                        }`}
                      >
                        {isVerifiedWithSpotify
                          ? 'Verified with Spotify'
                          : 'Format saved · Verify by connecting an account'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#899D94]">
                    Stored locally in your browser — never sent to any BeatHop server
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 text-[#899D94] transition-transform ${
                  activeStep === 3 ? 'rotate-180 text-[#1ED760]' : ''
                }`}
              />
            </button>

            {activeStep === 3 && (
              <form
                onSubmit={handleSaveClientId}
                className="border-t border-[#1C2623] px-5 py-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="spotify-client-id"
                    className="text-xs font-medium text-[#C8D6CF]"
                  >
                    Spotify Client ID (Settings → Basic Information)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowClientIdHint((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-[#38BDF8] hover:underline"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    What does it look like?
                  </button>
                </div>

                {showClientIdHint && (
                  <div className="mt-3 rounded-xl border border-[#22322D] bg-[#0C1210] p-3.5 text-xs">
                    <p className="font-medium text-[#E5F0EB]">
                      Inside Spotify Developer Dashboard → Basic Information:
                    </p>
                    <div className="mt-2.5 space-y-2 font-mono">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#1E3B2B] bg-[#0E1E16] px-3 py-2">
                        <span className="text-[#88A295]">Client ID</span>
                        <span className="text-[#1ED760]">{EXAMPLE_CLIENT_ID} ← Copy this one</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#332222] bg-[#191111] px-3 py-2">
                        <span className="text-[#9E8888]">Client secret</span>
                        <span className="text-red-300">
                          Not this one — leave it hidden!
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                  <input
                    id="spotify-client-id"
                    type="text"
                    value={clientIdInput}
                    onChange={(e) => {
                      setClientIdInput(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="Paste your 32-character Client ID here"
                    autoComplete="off"
                    spellCheck={false}
                    className="flex-1 rounded-xl border border-[#25322E] bg-[#0C110F] px-4 py-3 font-mono text-sm text-[#F3F7F5] placeholder-[#5F736B] focus:border-[#1ED760] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1ED760] px-5 py-3 text-sm font-semibold text-[#06120B] transition hover:bg-[#2BE46D]"
                  >
                    Save & Continue
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {validationError && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-200">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{validationError}</span>
                  </div>
                )}

                {savedClientId && savedClientId !== clientIdInput.trim().toLowerCase() && (
                  <p className="mt-2.5 text-xs text-amber-300">
                    Note: Changing your saved Client ID will sign out both connected
                    Spotify accounts so sessions stay bound to the right app.
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
