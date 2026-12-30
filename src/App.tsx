import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { GUIDE_PATH, useRouteSeo } from './lib/seoConfig';
import { CallbackPage } from './pages/CallbackPage';
import { ComparePage } from './pages/ComparePage';
import { LandingPage } from './pages/LandingPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { SetupPage } from './pages/SetupPage';
import { SupportPage } from './pages/SupportPage';
import { TransferGuidePage } from './pages/TransferGuidePage';
import { WorkspacePage } from './pages/WorkspacePage';

function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#090C0B] text-[#F3F7F5]">
      <Navbar />
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="font-mono text-xs text-[#1ED760]">404</p>
        <h1 className="mt-2 text-2xl font-bold">Page not found</h1>
        <p className="mt-2 text-sm text-[#8FA39A]">
          Return to BeatHop’s home page or open the transfer workspace directly.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/"
            className="rounded-full bg-[#1ED760] px-5 py-2 text-xs font-semibold text-[#06120B] hover:bg-[#2BE46D]"
          >
            Go Home
          </Link>
          <Link
            to="/app"
            className="rounded-full border border-[#24322D] bg-[#111615] px-5 py-2 text-xs font-medium text-[#D6E3DD] hover:bg-[#18211E]"
          >
            Open Workspace
          </Link>
        </div>
      </main>
    </div>
  );
}

function SeoSync() {
  const { pathname } = useLocation();
  useRouteSeo(pathname);
  return null;
}

export function AppRoutes() {
  return (
    <>
      <SeoSync />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path={GUIDE_PATH} element={<TransferGuidePage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/app" element={<WorkspacePage />} />
        <Route path="/callback" element={<CallbackPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
