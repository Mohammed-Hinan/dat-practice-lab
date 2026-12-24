import React, { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Compass,
  Copy,
  KeyRound,
  Menu,
  MonitorCheck,
  Sparkles,
  Target,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  API_BASE,
  DEFAULT_PROFILE_CODE,
  FRIEND_INVITE_CODE,
  getActiveProfileCode,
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
  { id: 'generate', label: 'Practice', icon: Sparkles },
  { id: 'simulator', label: '1-Hr Mocks', icon: ClipboardList },
  { id: 'part_a', label: 'Part A CBT', icon: MonitorCheck },
];

const SECONDARY_NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'forecast_2027', label: 'NID 2027 Forecast', icon: Target },
  { id: 'bank', label: 'Question Bank', icon: Archive },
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
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [partAInitialCategory, setPartAInitialCategory] = useState<string | null>(null);
  const [profileCode, setProfileCode] = useState<string>(() => getActiveProfileCode());
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileDraft, setProfileDraft] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);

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

  const initStudio = async (retriesLeft = 3) => {
    try {
      setBootError(null);
      if (retriesLeft < 3) {
        setBootingMessage(`Waking backend server (attempt ${4 - retriesLeft}/3)...`);
      }
      const [tax, cfg] = await Promise.all([api.getTaxonomy(), api.getSettings()]);
      setTaxonomy(tax);
      setSettings(cfg);
    } catch (err) {
      if (retriesLeft > 1) {
        setBootingMessage(`Waiting for backend to wake up (attempt ${4 - retriesLeft}/3)...`);
        await new Promise((r) => setTimeout(r, 2500));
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
    initStudio(3);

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

  const handleSwitchProfile = (rawCode: string) => {
    const next = setActiveProfileCode(rawCode);
    setProfileCode(next);
    setProfileDraft('');
    setProfileModalOpen(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('code', next);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const generateFriendCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 4; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    handleSwitchProfile(`PEER-${suffix}`);
  };

  const copyShareLink = async (codeToShare: string) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('code', normalizeProfileCode(codeToShare));
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // clipboard fallback ignored
    }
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
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#F7F6F2]">
        <div className="max-w-lg w-full bg-white border border-[#E4E1DA] rounded-xl p-6 sm:p-8 space-y-4 shadow-sm">
          <div className="flex items-center gap-3 border-b border-[#E4E1DA] pb-4">
            <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700 font-semibold text-lg">
              !
            </div>
            <div>
              <h1 className="font-serif-editorial text-xl sm:text-2xl font-semibold text-[#18181B]">
                Backend Not Reachable
              </h1>
              <p className="text-xs text-[#78716C] font-mono-exam mt-0.5">
                Target endpoint: {API_BASE.startsWith('http') ? API_BASE : `${typeof window !== 'undefined' ? window.location.origin : ''}${API_BASE}`}
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-3.5 text-xs text-rose-900 leading-relaxed font-mono-exam">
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

          <div className="pt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => initStudio(3)}
              className="text-xs font-semibold px-4 py-2.5 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] cursor-pointer transition-colors shadow-sm"
            >
              Retry Connection
            </button>
            <span className="text-[11px] text-[#78716C]">
              {bootingMessage}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (!taxonomy || !settings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F6F2]">
        <div className="text-center space-y-3">
          <div className="font-serif-editorial text-2xl text-[#18181B]">DAT Practice Lab</div>
          <div className="inline-flex items-center gap-2 text-xs text-[#78716C] bg-white px-3 py-1.5 rounded-full border border-[#E4E1DA] shadow-xs">
            <span className="w-2 h-2 rounded-full bg-[#1E3A5F] animate-pulse" />
            <span>{bootingMessage}</span>
          </div>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-5 py-5 border-b border-[#E4E1DA]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1E3A5F] text-white flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className="font-serif-editorial text-lg font-semibold leading-tight text-[#18181B]">
              DAT Practice Lab
            </div>
            <div className="text-[10px] font-mono-exam uppercase tracking-wider text-[#78716C]">
              NID M.Des Exam Studio
            </div>
          </div>
        </div>

        {/* Active Study Profile Code Strip */}
        <div className="mt-3 pt-2.5 border-t border-[#F0EDE6] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-[#78716C]">Study Code</div>
            <div className="text-xs font-mono-exam font-bold text-[#1E3A5F] truncate">
              {profileCode}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setProfileDraft(profileCode);
              setProfileModalOpen(true);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-[#E4E1DA] bg-[#FAF9F6] hover:border-[#1E3A5F] text-[#1E3A5F] cursor-pointer shrink-0"
          >
            <Users className="w-3 h-3" />
            Switch / Invite
          </button>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1E3A5F] text-white font-medium'
                  : 'text-[#44403C] hover:bg-[#EFECE5] hover:text-[#18181B]'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-white' : 'text-[#78716C]'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}

        {/* Secondary / More Tools */}
        <div className="pt-3 mt-3 border-t border-[#ECEAE4]">
          <button
            type="button"
            onClick={() => setMoreNavOpen((o) => !o)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[#78716C] hover:text-[#18181B] hover:bg-[#FAF9F6] cursor-pointer"
          >
            <span>More Tools</span>
            {moreNavOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {moreNavOpen && (
            <div className="mt-1 space-y-1">
              {SECONDARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A5F] text-white font-medium'
                        : 'text-[#57534E] hover:bg-[#EFECE5] hover:text-[#18181B]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-[#78716C]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      {/* Active Question / Exam Frosted Clock in Sidebar */}
      {activeTimer && (
        <div className="px-3 pb-3 pt-2.5 border-t border-[#E4E1DA]">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#78716C] mb-1.5 flex items-center justify-between gap-2">
            <span>Active Timer</span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-[#1E3A5F] font-mono-exam">{activeTimer.label}</span>
              {activeTimer.tabSection && activeTimer.tabSection !== section && (
                <button
                  type="button"
                  onClick={() => handleNavigate(activeTimer.tabSection!)}
                  className="text-[10px] font-semibold text-[#1E3A5F] underline shrink-0 cursor-pointer"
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

      {/* Minimal Engine Status */}
      <div className="px-4 py-3 border-t border-[#E4E1DA]">
        <div className="flex items-center justify-between text-[11px] text-[#78716C]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                llmStatus?.connected ? 'bg-emerald-600' : 'bg-amber-500'
              }`}
            />
            <span>{llmStatus?.connected ? 'AI Ready' : 'Offline Mode'}</span>
          </span>
          <span className="font-mono-exam text-[10px] truncate max-w-[110px]">
            {llmStatus?.selected_model || ''}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F6F2] text-[#18181B]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-[#E4E1DA] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Topbar + Drawer */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 bg-white border-b border-[#E4E1DA] px-4 flex items-center justify-between no-print">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-[#1E3A5F]" />
          <span className="font-serif-editorial text-lg font-semibold">DAT Practice Lab</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="p-2 rounded-lg border border-[#E4E1DA] text-[#18181B]"
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="w-64 bg-white border-r border-[#E4E1DA] h-full shadow-xl">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Canvas (visited tabs stay mounted so active sets & timers keep running) */}
      <main className="flex-1 min-w-0 pt-16 lg:pt-0 pb-14">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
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

      {/* Study Profile & Friend Invite Modal */}
      {profileModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E4E1DA] rounded-xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1E3A5F]">
                  <KeyRound className="w-3.5 h-3.5" />
                  Study Profile &amp; Progress Isolation
                </div>
                <h2 className="font-serif-editorial text-xl font-medium text-[#18181B] mt-0.5">
                  Switch or Share Study Code
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#FAF9F6] text-[#57534E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#57534E] leading-relaxed">
              Each study code keeps its own separate <strong>Mock CBT history</strong>,{' '}
              <strong>Topic Practice progress (Correct / Incorrect / Unattempted)</strong>, and{' '}
              <strong>Drawing logs</strong>. Your existing progress is saved under{' '}
              <code className="font-mono-exam bg-[#FAF9F6] px-1 py-0.5 rounded border border-[#E4E1DA]">
                {DEFAULT_PROFILE_CODE}
              </code>
              .
            </p>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#18181B] block">
                Enter or Create a Study Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={profileDraft}
                  onChange={(e) => setProfileDraft(e.target.value.toUpperCase())}
                  placeholder="e.g. FRIEND-27 or ANANYA-27"
                  className="flex-1 px-3 py-2 rounded-lg border border-[#D6D3CD] font-mono-exam text-sm uppercase"
                />
                <button
                  type="button"
                  onClick={() => handleSwitchProfile(profileDraft || DEFAULT_PROFILE_CODE)}
                  className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-semibold hover:bg-[#162C49] cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#ECEAE4] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                Quick Actions for Your Friend
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchProfile(DEFAULT_PROFILE_CODE)}
                  className={`text-xs px-3 py-1.5 rounded-lg border cursor-pointer font-mono-exam ${
                    profileCode === DEFAULT_PROFILE_CODE
                      ? 'bg-[#1E3A5F]/10 border-[#1E3A5F] text-[#1E3A5F] font-bold'
                      : 'border-[#E4E1DA] hover:bg-[#FAF9F6]'
                  }`}
                >
                  Your Profile ({DEFAULT_PROFILE_CODE})
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchProfile(FRIEND_INVITE_CODE)}
                  className={`text-xs px-3 py-1.5 rounded-lg border cursor-pointer font-mono-exam ${
                    profileCode === FRIEND_INVITE_CODE
                      ? 'bg-[#1E3A5F]/10 border-[#1E3A5F] text-[#1E3A5F] font-bold'
                      : 'border-[#E4E1DA] hover:bg-[#FAF9F6]'
                  }`}
                >
                  Friend ({FRIEND_INVITE_CODE})
                </button>
                <button
                  type="button"
                  onClick={generateFriendCode}
                  className="text-xs px-3 py-1.5 rounded-lg border border-[#E4E1DA] bg-[#FAF9F6] hover:border-[#1E3A5F] font-semibold text-[#18181B] cursor-pointer"
                >
                  + New Random Code
                </button>
              </div>
              <button
                type="button"
                onClick={() => copyShareLink(profileCode === DEFAULT_PROFILE_CODE ? FRIEND_INVITE_CODE : profileCode)}
                className="w-full mt-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-[#1E3A5F]/30 bg-[#1E3A5F]/5 text-[#1E3A5F] hover:bg-[#1E3A5F]/10 cursor-pointer"
              >
                {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedInvite
                  ? 'Invite link copied!'
                  : `Copy Friend Invite Link (?code=${profileCode === DEFAULT_PROFILE_CODE ? FRIEND_INVITE_CODE : profileCode})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
