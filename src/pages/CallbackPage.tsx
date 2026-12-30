import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Settings } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { consumeSpotifyCallback, OAuthCallbackError } from '../lib/auth/pkce';
import { getSavedClientId } from '../lib/storage/localPrefs';
import { useAppStore } from '../store/useAppStore';

export function CallbackPage() {
  const navigate = useNavigate();
  const refreshSessions = useAppStore((s) => s.refreshSessions);
  const processedRef = useRef(false);

  const [errorState, setErrorState] = useState<{
    title: string;
    message: string;
    spotifyDetail?: string;
    showSetupLink?: boolean;
  } | null>(null);

  useEffect(() => {
    // Prevent React StrictMode double-execution from consuming the single-use code twice
    if (processedRef.current) return;
    processedRef.current = true;

    const search = window.location.search;
    const currentClientId = getSavedClientId();

    void (async () => {
      try {
        await consumeSpotifyCallback({
          search,
          currentClientId,
        });
        refreshSessions();
        navigate('/app', { replace: true });
      } catch (err) {
        if (err instanceof OAuthCallbackError) {
          const titleMap: Record<OAuthCallbackError['code'], string> = {
            access_denied: 'Spotify authorization cancelled',
            missing_params: 'Incomplete callback URL',
            state_mismatch: 'Session verification failed',
            state_expired: 'Sign-in link expired',
            client_id_mismatch: 'Client ID changed during sign-in',
            redirect_uri_mismatch: 'Redirect URI mismatch',
            token_exchange_failed: 'Could not exchange PKCE token',
            premium_owner_required: 'Spotify Premium required on app owner account',
            allowlist_rejected: 'Account rejected by Spotify (403 Forbidden)',
            missing_scope: 'Required permissions were not granted',
            invalid_profile: 'Could not verify Spotify account profile',
          };
          setErrorState({
            title: titleMap[err.code],
            message: err.message,
            spotifyDetail: err.spotifyDetail,
            showSetupLink:
              err.code === 'premium_owner_required' ||
              err.code === 'allowlist_rejected' ||
              err.code === 'token_exchange_failed' ||
              err.code === 'redirect_uri_mismatch',
          });
        } else {
          setErrorState({
            title: 'Unexpected sign-in error',
            message:
              err instanceof Error
                ? err.message
                : 'An unexpected error occurred while completing Spotify sign-in.',
          });
        }
      }
    })();
  }, [navigate, refreshSessions]);

  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />
      <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
        {!errorState ? (
          <div className="w-full rounded-2xl border border-[#1E2A26] bg-[#111615] p-8">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#1ED760]" />
            <h1 className="mt-4 text-lg font-semibold">
              Verifying Spotify connection…
            </h1>
            <p className="mt-2 text-xs text-[#91A59C]">
              Exchanging your single-use PKCE code and checking account identity via{' '}
              <code className="font-mono">GET /v1/me</code>.
            </p>
          </div>
        ) : (
          <div className="w-full rounded-2xl border border-red-500/35 bg-[#151212] p-7 text-left">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div>
                <h1 className="text-base font-semibold text-red-200">
                  {errorState.title}
                </h1>
                <p className="mt-2 text-xs leading-relaxed text-[#CCB4B4]">
                  {errorState.message}
                </p>
                {errorState.spotifyDetail && (
                  <div className="mt-3 rounded-xl border border-red-500/25 bg-[#0F0B0B] px-3 py-2 font-mono text-[11px] text-red-200/90">
                    Spotify message: {errorState.spotifyDetail}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                to="/app"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1ED760] px-4 py-2 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Return to Workspace
              </Link>
              {errorState.showSetupLink && (
                <Link
                  to="/setup"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#293530] bg-[#171E1C] px-4 py-2 text-xs font-medium text-[#D8E3DE] hover:bg-[#1E2825]"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Review Setup Guide
                </Link>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
