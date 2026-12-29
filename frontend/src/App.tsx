import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  KeyRound,
  Menu,
  MonitorCheck,
  PenTool,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import {
  api,
  API_BASE,
  clearActiveProfileCode,
  getSessionProfileCode,
  normalizeProfileCode,
  setActiveProfileCode,
} from './api';
import { ExamSimulator } from './components/ExamSimulator';
import { Forecast2027 } from './components/Forecast2027';
import { PartAStudio } from './components/PartAStudio';
import { QuestionBank } from './components/QuestionBank';
import { QuestionGenerator } from './components/QuestionGenerator';
import { VisualLibrary } from './components/VisualLibrary';
import { FrostedDigitalClock } from './components/ui/frosted-digital-clock';
import { ActiveTimerProvider, useActiveTimer } from './context/ActiveTimerContext';
import type {
  AppSettings,
  GenerationMode,
  LLMConnectionStatus,
  NavSection,
  TaxonomyData,
} from './types';

const isLocalEnv =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '0.0.0.0' ||
    window.location.hostname.endsWith('.local') ||
    import.meta.env.DEV ||
    import.meta.env.VITE_ENABLE_VISUAL_LIBRARY === 'true');

const PRIMARY_NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'generate', label: 'Practice', icon: PenTool },
  { id: 'simulator', label: '1-Hr Mocks', icon: Zap },
  { id: 'part_a', label: 'Part A CBT', icon: MonitorCheck },
];

const SECONDARY_NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}[] = [
  { id: 'forecast_2027', label: 'NID 2027 Forecast', icon: TrendingUp, badge: 'New' },
  { id: 'bank', label: 'Question Bank', icon: BookOpen },
  ...(isLocalEnv ? [{ id: 'visual_library' as NavSection, label: 'Visual Library', icon: BookOpen }] : []),
];

export default function App() {
  return (
    <ActiveTimerProvider>
      <AppShell />
    </ActiveTimerProvider>
  );
}

function AppShell() {
  const { activeTimer } = useActiveTimer();
  const [section, setSection] = useState<NavSection>('generate');
  const [visitedSections, setVisitedSections] = useState<Set<NavSection>>(() => new Set(['generate']));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [partAInitialCategory, setPartAInitialCategory] = useState<string | null>(null);
  const [profileCode, setProfileCode] = useState<string | null>(() => getSessionProfileCode());
  const [gateInput, setGateInput] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);

  const [taxonomy, setTaxonomy] = useState<TaxonomyData | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [llmStatus, setLlmStatus] = useState<LLMConnectionStatus | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootingMessage, setBootingMessage] = useState<string>('Loading exam studio...');

  const [genPreset, setGenPreset] = useState<{
    mode?: GenerationMode;
    categories?: string[];
    themeId?: string | null;
  } | null>(null);

  useEffect(() => {
    if (section === 'visual_library' && !isLocalEnv) {
      setSection('generate');
    }
  }, [section]);

  const initStudio = async (retriesLeft = 10) => {
    try {
      setBootError(null);
      if (retriesLeft < 10) {
        const attemptNum = 11 - retriesLeft;
        setBootingMessage(
          `Waking up cloud backend on Render (attempt ${attemptNum}/10 — usually 15–35s on first visit)...`
        );
      }
      const [tax, cfg] = await Promise.all([api.getTaxonomy(), api.getSettings()]);
      setTaxonomy(tax);
      setSettings(cfg);
    } catch (err) {
      if (retriesLeft > 1) {
        const attemptNum = 11 - retriesLeft;
        setBootingMessage(
          `Waking up cloud backend on Render (attempt ${attemptNum}/10 — usually 15–35s on first visit)...`
        );
        await new Promise((r) => setTimeout(r, 4000));
        return initStudio(retriesLeft - 1);
      }
      setBootError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to DAT Practice Lab backend.'
      );
      return;
    }

    try {
      const st = await api.getLLMStatus();
      setLlmStatus(st);
    } catch {
      setLlmStatus({
        connected: false,
        provider: 'gemini',
        endpoint: '',
        models: [],
        selected_model: '',
        message: 'LLM status check unavailable.',
      });
    }
  };

  useEffect(() => {
    initStudio(10);

    // Periodically verify LLM connection so status auto-recovers after model load/unload
    const timer = setInterval(async () => {
      try {
        const st = await api.getLLMStatus();
        setLlmStatus(st);
      } catch {
        // Keep prior state quietly
      }
    }, 12000);

    return () => clearInterval(timer);
  }, []);

  const handleNavigate = (
    target: NavSection,
    preset?: { mode?: GenerationMode; categories?: string[]; themeId?: string | null }
  ) => {
    if (preset) {
      setGenPreset(preset);
    }
    setVisitedSections((prev) => {
      if (prev.has(target)) return prev;
      const next = new Set(prev);
      next.add(target);
      return next;
    });
    setSection(target);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUnlockCode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = gateInput.trim();
    if (trimmed.length < 3) {
      setGateError('Please enter your study code (at least 3 characters).');
      return;
    }
    const normalized = normalizeProfileCode(trimmed);
    setActiveProfileCode(normalized);
    setProfileCode(normalized);
    setGateInput('');
    setGateError(null);
  };

  const handleLockProfile = () => {
    clearActiveProfileCode();
    setProfileCode(null);
    setMobileMenuOpen(false);
  };

  if (bootError) {
    const isCloudHost = typeof window !== 'undefined' && 
      window.location.hostname !== 'localhost' && 
      window.location.hostname !== '127.0.0.1';
    const isMixedContent = typeof window !== 'undefined' && 
      window.location.protocol === 'https:' && 
      API_BASE.startsWith('http://');
    const isMissingCloudEnv = isCloudHost && API_BASE === '/api';

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#faf9f7]">
        <div className="max-w-lg w-full juice-card p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-3 border-b border-[#dddddd] pb-4">
            <div className="w-10 h-10 rounded-[10px] bg-[#df2924] text-white flex items-center justify-center font-bold text-lg border border-[#111111]">
              !
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111111]">
                Backend Not Reachable
              </h1>
              <p className="text-xs text-[#777777] font-mono-exam mt-0.5">
                Target endpoint: {API_BASE.startsWith('http') ? API_BASE : `${typeof window !== 'undefined' ? window.location.origin : ''}${API_BASE}`}
              </p>
            </div>
          </div>

          <div className="rounded-[10px] bg-[#faf9f7] border border-[#dddddd] p-3.5 text-xs text-[#111111] leading-relaxed font-mono-exam">
            Error: {bootError}
          </div>

          {isMixedContent ? (
            <div className="space-y-2 text-xs text-[#44403C] bg-amber-50 border border-amber-200 rounded-lg p-3.5">
              <p className="font-semibold text-amber-900">⚠️ Browser Security Block (Mixed Content):</p>
              <p>Your web app is loaded securely over <strong>HTTPS</strong>, but your API endpoint is configured with insecure <code>http://</code>. Web browsers automatically block this.</p>
              <p className="font-mono-exam text-[11px] bg-white/70 p-2 rounded border border-amber-200">
                Change your <code>VITE_API_BASE_URL</code> environment variable to use <code>https://</code>.
              </p>
            </div>
          ) : isMissingCloudEnv ? (
            <div className="space-y-2 text-xs text-[#44403C] bg-sky-50 border border-sky-200 rounded-lg p-3.5">
              <p className="font-semibold text-sky-950">🌐 Missing Backend Cloud URL on Vercel:</p>
              <p>Your frontend is deployed to the cloud, but doesn't know where your backend lives yet.</p>
              <ol className="list-decimal list-inside space-y-1 font-sans text-sky-900 pl-1">
                <li>Copy your <strong>Render Web Service URL</strong> (e.g. <code>https://dat-practice-lab-backend.onrender.com</code>).</li>
                <li>Go to <strong>Vercel &rarr; Your Project &rarr; Settings &rarr; Environment Variables</strong>.</li>
                <li>Add variable: <code>VITE_API_BASE_URL</code> with your Render URL.</li>
                <li>Click <strong>Redeploy</strong> in Vercel.</li>
              </ol>
            </div>
          ) : (
            <div className="space-y-2 text-xs text-[#44403C] bg-[#FAF9F6] border border-[#E4E1DA] rounded-lg p-3.5">
              <p className="font-semibold text-[#18181B]">💡 How to resolve:</p>
              {isCloudHost ? (
                <p className="leading-relaxed">
                  If your backend is hosted on Render (free tier), it may take <strong>30–50 seconds</strong> to wake up from idle on the first request.
                </p>
              ) : (
                <>
                  <p>Ensure your local backend server is running in terminal:</p>
                  <pre className="font-mono-exam text-[11px] bg-white p-2.5 rounded border border-[#E4E1DA] text-[#27272A] overflow-x-auto">
                    cd backend && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
                  </pre>
                </>
              )}
            </div>
          )}

          <div className="pt-2 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => initStudio(10)}
              className="juice-btn juice-btn-primary px-5"
            >
              Retry Connection
            </button>
            <span className="text-xs text-[#777777]">
              {bootingMessage}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (!taxonomy || !settings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f7]">
        <div className="text-center space-y-3">
          <div className="text-2xl font-semibold tracking-tight text-[#111111]">DAT Practice Lab</div>
          <div className="inline-flex items-center gap-2 text-xs text-[#777777] bg-white px-3.5 py-2 rounded-full border border-[#dddddd]">
            <span className="w-2 h-2 rounded-full bg-[#4c9a6a] animate-pulse" />
            <span>{bootingMessage}</span>
          </div>
        </div>
      </div>
    );
  }

  if (!profileCode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f7] px-4">
        <form
          onSubmit={handleUnlockCode}
          className="max-w-sm w-full juice-card rounded-[18px] p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[10px] bg-[#111111] text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-[-0.02em] text-[#111111]">
                DAT Practice Lab
              </h1>
              <p className="text-xs text-[#777777]">
                Enter your private study code to open your studio
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="study-code-input" className="text-xs font-semibold text-[#111111] block">
              Study Code
            </label>
            <input
              id="study-code-input"
              type="text"
              autoFocus
              autoComplete="off"
              value={gateInput}
              onChange={(e) => {
                setGateInput(e.target.value.toUpperCase());
                if (gateError) setGateError(null);
              }}
              placeholder="Enter your code"
              className="w-full h-11 px-3.5 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white font-mono-exam text-sm uppercase tracking-wider focus:outline-none focus:border-[#111111]"
            />
            {gateError && <p className="text-xs text-[#df2924] font-medium">{gateError}</p>}
          </div>

          <button
            type="submit"
            className="juice-btn juice-btn-primary w-full"
          >
            Continue to Studio
          </button>

          <p className="text-[11px] text-[#777777] leading-relaxed text-center">
            Each code keeps its own separate mock scores, practiced questions, and topic analytics.
          </p>
        </form>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full px-[18px] pt-6 pb-5">
      {/* Brand */}
      <div className="flex items-start gap-2.5 px-1 pb-5 border-b border-[#dddddd]">
        <div className="w-7 h-7 rounded-[8px] bg-[#111111] text-white grid place-items-center shrink-0 mt-0.5">
          <PenTool className="w-4 h-4" />
        </div>
        <div>
          <div className="text-[15px] font-bold tracking-[-0.02em] leading-[1.2] text-[#111111]">
            DAT Practice Lab
          </div>
          <div className="text-[12px] text-[#777777] mt-0.5">
            Exam Studio
          </div>
        </div>
      </div>

      {/* Study Code Pill */}
      <div className="mt-[18px] mb-[22px] px-3.5 py-3 bg-white border border-[#dddddd] rounded-[14px] flex items-center justify-between gap-2">
        <div className="min-w-0 flex flex-col gap-0.5">
          <span className="text-[11px] uppercase tracking-[0.06em] text-[#888888] font-semibold">
            Study Code
          </span>
          <span className="text-[14px] font-bold tracking-[0.02em] text-[#111111] truncate">
            {profileCode}
          </span>
        </div>
        <button
          type="button"
          onClick={handleLockProfile}
          className="border-0 bg-[#df2924] hover:bg-[#b81f1c] text-white text-[11.5px] font-semibold px-2.5 py-1.5 rounded-full cursor-pointer whitespace-nowrap transition-colors shrink-0"
          title="Lock and enter a different study code"
        >
          Switch Code
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-1 overflow-y-auto" aria-label="Primary Navigation">
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`juice-nav-link ${active ? 'active' : ''}`}
            >
              <Icon className={`w-[17px] h-[17px] shrink-0 ${active ? 'text-[#111111]' : 'text-[#777777]'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}

        {/* More Tools */}
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#888888] px-2.5 pt-4 pb-1.5">
          More Tools
        </div>
        {SECONDARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`juice-nav-link ${active ? 'active' : ''}`}
            >
              <Icon className={`w-[17px] h-[17px] shrink-0 ${active ? 'text-[#111111]' : 'text-[#777777]'}`} />
              <span>{item.label}</span>
              {item.badge && (
                <span className="ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#df2924] text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Question / Exam Frosted Clock in Sidebar */}
      {activeTimer && (
        <div className="py-3 border-t border-[#dddddd]">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#777777] mb-1.5 flex items-center justify-between gap-2">
            <span>Active Timer</span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-[#111111] font-mono-exam">{activeTimer.label}</span>
              {activeTimer.tabSection && activeTimer.tabSection !== section && (
                <button
                  type="button"
                  onClick={() => handleNavigate(activeTimer.tabSection!)}
                  className="text-[10px] font-semibold text-[#df2924] underline shrink-0 cursor-pointer"
                >
                  Open
                </button>
              )}
            </div>
          </div>
          <FrostedDigitalClock
            width={220}
            compact
            backgroundColor="transparent"
            frost={0.65}
            showFrostControl={false}
            showFocus={false}
            shadow={false}
            externalRemainingSeconds={activeTimer.remainingSeconds}
            externalTotalSeconds={activeTimer.totalSeconds}
            externalFocusState={activeTimer.status}
            externalLabel={activeTimer.label}
            isOvertime={activeTimer.isOvertime}
            onClockClick={activeTimer.onToggle}
          />
        </div>
      )}

      {/* AI Status Pill */}
      <div className="mt-auto pt-4 border-t border-[#dddddd]">
        <div
          className="flex items-center gap-2 px-3 py-2.5 bg-white border border-[#dddddd] rounded-[10px] text-[12.5px] font-medium text-[#111111]"
          role="status"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              llmStatus?.connected
                ? 'bg-[#4c9a6a] shadow-[0_0_0_3px_rgba(76,154,106,0.18)]'
                : 'bg-[#f59e0b] shadow-[0_0_0_3px_rgba(245,158,11,0.18)]'
            }`}
            aria-hidden="true"
          />
          <span>{llmStatus?.connected ? 'AI Ready' : 'Offline Mode'}</span>
          <span className="ml-auto text-[11.5px] text-[#777777] truncate max-w-[92px]">
            {llmStatus?.selected_model ? 'Studio' : ''}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#faf9f7] text-[#111111]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block juice-sidebar sticky top-0 h-screen overflow-y-auto z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Topbar + Drawer */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 bg-[#faf9f7] border-b border-[#dddddd] px-5 flex items-center justify-between no-print">
        <div className="font-bold text-[15px] tracking-[-0.02em] text-[#111111]">
          DAT Practice Lab
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border-[1.5px] border-[#111111] bg-white text-[13px] font-semibold cursor-pointer"
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          Menu
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="w-64 bg-[#f7f6f3] border-r border-[#dddddd] h-full shadow-xl overflow-y-auto">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-black/28"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Canvas (visited tabs stay mounted so active sets & timers keep running) */}
      <main className="flex-1 min-w-0 pt-16 lg:pt-0 pb-16">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-11 py-7 sm:py-9">
          {visitedSections.has('generate') && (
            <div className={section === 'generate' ? 'block' : 'hidden'}>
              <QuestionGenerator
                key={`gen-${profileCode}`}
                taxonomy={taxonomy}
                settings={settings}
                llmConnected={Boolean(llmStatus?.connected)}
                initialPreset={genPreset}
                onNavigate={handleNavigate}
                onStartPartATopic={(cat) => {
                  setPartAInitialCategory(cat);
                  handleNavigate('part_a');
                }}
              />
            </div>
          )}
          {visitedSections.has('forecast_2027') && (
            <div className={section === 'forecast_2027' ? 'block' : 'hidden'}>
              <Forecast2027
                settings={settings}
                llmConnected={Boolean(llmStatus?.connected)}
              />
            </div>
          )}
          {visitedSections.has('visual_library') && isLocalEnv && (
            <div className={section === 'visual_library' ? 'block' : 'hidden'}>
              <VisualLibrary
                onNavigateToStudio={(sec, preset) => {
                  if (preset) setGenPreset(preset);
                  handleNavigate(sec);
                }}
              />
            </div>
          )}
          {visitedSections.has('simulator') && (
            <div className={section === 'simulator' ? 'block' : 'hidden'}>
              <ExamSimulator
                key={`sim-${profileCode}`}
                taxonomy={taxonomy}
                settings={settings}
                llmConnected={Boolean(llmStatus?.connected)}
              />
            </div>
          )}
          {visitedSections.has('part_a') && (
            <div className={section === 'part_a' ? 'block' : 'hidden'}>
              <PartAStudio
                key={`parta-${profileCode}`}
                initialTopicCategory={partAInitialCategory}
                profileCode={profileCode}
              />
            </div>
          )}
          {visitedSections.has('bank') && (
            <div className={section === 'bank' ? 'block' : 'hidden'}>
              <QuestionBank taxonomy={taxonomy} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
