import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CalendarCheck,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  History,
  LogOut,
  Menu,
  MonitorCheck,
  PenTool,
  TrendingUp,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  api,
  API_BASE,
  clearAuthSession,
  getStoredAuthToken,
  getStoredAuthUser,
  hadPriorAccount,
  saveAuthSession,
  setUnauthorizedHandler,
} from './api';
import { type LaunchSketchTaskPayload } from './components/TodayPlanner';
import {
  MidnightReceiptModal,
  shiftLocalIsoDate,
  toLocalIsoDate,
} from './components/MidnightReceiptModal';
import { listSketchesForProfile } from './utils/sketchStorage';
import { FrostedDigitalClock } from './components/ui/frosted-digital-clock';
import { ActiveTimerProvider, useActiveTimer } from './context/ActiveTimerContext';
import { getRoutePath, matchRouteMeta, normalizePathname } from './routes';
import type {
  AppSettings,
  AuthUser,
  GenerationMode,
  LLMConnectionStatus,
  NavSection,
  TaxonomyData,
} from './types';

const TodayPlanner = lazy(() =>
  import('./components/TodayPlanner').then((m) => ({ default: m.TodayPlanner }))
);
const InsightsDashboard = lazy(() =>
  import('./components/InsightsDashboard').then((m) => ({ default: m.InsightsDashboard }))
);
const CurrentGkStudio = lazy(() =>
  import('./components/CurrentGkStudio').then((m) => ({ default: m.CurrentGkStudio }))
);
const StudyCalendarView = lazy(() =>
  import('./components/StudyCalendarView').then((m) => ({ default: m.StudyCalendarView }))
);
const QuestionGenerator = lazy(() =>
  import('./components/QuestionGenerator').then((m) => ({ default: m.QuestionGenerator }))
);
const Forecast2027 = lazy(() =>
  import('./components/Forecast2027').then((m) => ({ default: m.Forecast2027 }))
);
const VisualLibrary = lazy(() =>
  import('./components/VisualLibrary').then((m) => ({ default: m.VisualLibrary }))
);
const ExamSimulator = lazy(() =>
  import('./components/ExamSimulator').then((m) => ({ default: m.ExamSimulator }))
);
const PartAStudio = lazy(() =>
  import('./components/PartAStudio').then((m) => ({ default: m.PartAStudio }))
);
const PracticeHistory = lazy(() =>
  import('./components/PracticeHistory').then((m) => ({ default: m.PracticeHistory }))
);
const QuestionBank = lazy(() =>
  import('./components/QuestionBank').then((m) => ({ default: m.QuestionBank }))
);

function PageLoadingFallback() {
  return (
    <div className="juice-card p-10 text-center space-y-2">
      <div className="text-sm font-semibold text-[#111111]">Loading page...</div>
      <div className="text-xs text-[#777777]">Preparing your exam studio view</div>
    </div>
  );
}

const isLocalEnv =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '0.0.0.0' ||
    window.location.hostname.endsWith('.local') ||
    import.meta.env.DEV ||
    import.meta.env.VITE_ENABLE_VISUAL_LIBRARY === 'true');

const PRIMARY_NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Today', icon: CalendarCheck },
  { id: 'insights', label: 'Readiness & Insights', icon: BarChart3 },
  { id: 'calendar', label: 'Study Calendar', icon: Calendar },
  { id: 'generate', label: 'Practice', icon: PenTool },
  { id: 'simulator', label: 'Mock Test', icon: Zap },
  { id: 'part_a', label: 'Part A CBT', icon: MonitorCheck },
  { id: 'current_gk', label: 'Current GK (2026–27)', icon: Globe },
  { id: 'history', label: 'My Log & Sketchbook', icon: History },
];

const SECONDARY_NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}[] = [
  { id: 'forecast_2027', label: 'NID 2026 DNA & Sheets', icon: TrendingUp, badge: 'New' },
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
  const { activeTimer, clearTimer } = useActiveTimer();
  const location = useLocation();
  const navigate = useNavigate();
  const normPath = normalizePathname(location.pathname);
  const matchedRoute = matchRouteMeta(normPath);
  const isRootPath = normPath === '/';
  const isNotFound = !isRootPath && !matchedRoute;
  const section: NavSection = matchedRoute?.section || 'today';
  const [visitedSections, setVisitedSections] = useState<Set<NavSection>>(
    () => new Set([section])
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [partAInitialCategory, setPartAInitialCategory] = useState<string | null>(null);
  const [resumePartACounter, setResumePartACounter] = useState(0);
  const [plannerRefreshCounter, setPlannerRefreshCounter] = useState(0);
  const [calibratePromptNonce, setCalibratePromptNonce] = useState(0);
  const [gkBubbleStats, setGkBubbleStats] = useState<{ practiced: number; total: number }>({
    practiced: 0,
    total: 30,
  });
  const [activeSketchTaskId, setActiveSketchTaskId] = useState<string | undefined>(undefined);
  const [partADrillTrigger, setPartADrillTrigger] = useState<{
    category: string;
    nonce: number;
    taskId?: string;
    mode?: 'ordered' | 'random80';
    isDiagnostic?: boolean;
    targetMinutes?: number;
    targetExam?: 'CEED' | 'NIFT';
  } | null>(null);
  const [partACbtTrigger, setPartACbtTrigger] = useState<{
    exam: 'CEED' | 'NIFT' | 'UCEED';
    nonce: number;
    taskId?: string;
    targetMinutes?: number;
    paperId?: string;
  } | null>(null);
  const [autoSketchPreset, setAutoSketchPreset] = useState<{
    examTrack: 'nid' | 'ceed' | 'nift' | 'both';
    categories: string[];
    timeMinutes: number;
    nonce: number;
    taskId?: string;
  } | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => getStoredAuthUser());
  const [authMode, setAuthMode] = useState<'register' | 'login'>(() =>
    hadPriorAccount() ? 'login' : 'register'
  );
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [legacyCodeInput, setLegacyCodeInput] = useState('');
  const [showLegacyField, setShowLegacyField] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptModalDate, setReceiptModalDate] = useState<string>(() => toLocalIsoDate());
  const [receiptIsMidnightAuto, setReceiptIsMidnightAuto] = useState(false);

  useEffect(() => {
    if (isRootPath) {
      navigate('/today', { replace: true });
      return;
    }
    if (!matchedRoute) {
      document.title = 'Page Not Found · DAT Practice Lab';
      setMobileMenuOpen(false);
      return;
    }
    if (matchedRoute.section === 'visual_library' && !isLocalEnv) {
      navigate('/practice', { replace: true });
      return;
    }
    if (matchedRoute.path !== normPath) {
      navigate(`${matchedRoute.path}${location.search}`, { replace: true });
      return;
    }

    document.title = matchedRoute.title;
    setVisitedSections((prev) => {
      if (prev.has(matchedRoute.section)) return prev;
      const next = new Set(prev);
      next.add(matchedRoute.section);
      return next;
    });
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [isRootPath, matchedRoute, normPath, location.search, navigate]);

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
    setUnauthorizedHandler(() => {
      setAuthUser(null);
      setTaxonomy(null);
      setSettings(null);
      setLlmStatus(null);
      setBootError(null);
      setAuthMode('login');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!authUser) {
      setTaxonomy(null);
      setSettings(null);
      setLlmStatus(null);
      setBootError(null);
      return;
    }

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.profile_code]);

  useEffect(() => {
    if (!authUser) return;
    let active = true;
    api
      .getPresentGkOverview()
      .then((res) => {
        if (!active) return;
        setGkBubbleStats({
          practiced: res.practiced_count || 0,
          total: res.total_present_gk || 30,
        });
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [authUser, plannerRefreshCounter]);

  useEffect(() => {
    const token = getStoredAuthToken();
    if (!token) return;
    let active = true;
    api
      .getMe()
      .then((res) => {
        if (!active) return;
        const normalized = saveAuthSession({ token, user: res.user });
        setAuthUser(normalized);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('expired') || msg.includes('invalid') || msg.includes('missing session')) {
          clearAuthSession();
          setAuthUser(null);
          setAuthMode('login');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // 12:00 AM nightly receipt scheduler + morning catch-up if yesterday had logged study work
  useEffect(() => {
    if (!authUser?.profile_code || typeof window === 'undefined') return;
    const pcode = authUser.profile_code;
    const seenKey = `dat_midnight_receipt_seen_v1:${pcode}`;
    let active = true;
    let lastKnownDay = toLocalIsoDate();

    const maybeShowYesterdayCatchup = async () => {
      const todayIso = toLocalIsoDate();
      const yesterdayIso = shiftLocalIsoDate(todayIso, -1);
      if (window.localStorage.getItem(seenKey) === yesterdayIso) return;

      try {
        const [apiRes, sketchesRes] = await Promise.allSettled([
          api.getDailyReceipt(yesterdayIso, new Date().getTimezoneOffset()),
          listSketchesForProfile(pcode),
        ]);
        if (!active) return;

        const apiData = apiRes.status === 'fulfilled' ? apiRes.value : null;
        const hasBackendWork = Boolean(
          apiData &&
            (apiData.completed_tasks_count > 0 ||
              apiData.part_a_questions_count > 0 ||
              apiData.cbt_mocks_count > 0 ||
              apiData.sketches_logged_count > 0 ||
              apiData.total_minutes > 0)
        );
        const hasSketchWork =
          sketchesRes.status === 'fulfilled' &&
          (sketchesRes.value || []).some(
            (sk) => toLocalIsoDate(new Date(sk.created_at)) === yesterdayIso
          );

        if (hasBackendWork || hasSketchWork) {
          window.localStorage.setItem(seenKey, yesterdayIso);
          setReceiptModalDate(yesterdayIso);
          setReceiptIsMidnightAuto(true);
          setReceiptModalOpen(true);
        }
      } catch {
        // silent catch-up
      }
    };

    void maybeShowYesterdayCatchup();

    // Schedule exact wakeup right after next local 12:00 AM (00:00:01)
    let midnightTimer: number | null = null;
    const triggerMidnightRecap = (completedDayIso: string) => {
      if (!active) return;
      if (window.localStorage.getItem(seenKey) === completedDayIso) return;
      window.localStorage.setItem(seenKey, completedDayIso);
      setReceiptModalDate(completedDayIso);
      setReceiptIsMidnightAuto(true);
      setReceiptModalOpen(true);
    };

    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1
      );
      const waitMs = Math.max(1000, nextMidnight.getTime() - now.getTime());
      midnightTimer = window.setTimeout(() => {
        const prevDay = lastKnownDay;
        lastKnownDay = toLocalIsoDate();
        triggerMidnightRecap(prevDay);
        scheduleNextMidnight();
      }, waitMs);
    };
    scheduleNextMidnight();

    // Fallback check on visibility/focus or clock drift
    const dayPoller = window.setInterval(() => {
      const cur = toLocalIsoDate();
      if (cur !== lastKnownDay) {
        const prevDay = lastKnownDay;
        lastKnownDay = cur;
        triggerMidnightRecap(prevDay);
      }
    }, 30000);

    return () => {
      active = false;
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      window.clearInterval(dayPoller);
    };
  }, [authUser?.profile_code]);

  const markTodayTaskDone = async (taskId?: string) => {
    if (taskId) {
      try {
        await api.updateStudyPlanTask(taskId, { status: 'completed' });
      } catch {
        // non-fatal
      }
    }
    setPlannerRefreshCounter((n) => n + 1);
  };

  const handleLaunchPartADrillFromToday = (
    category: string,
    taskId?: string,
    isDiagnostic = false,
    targetMinutes?: number,
    targetExam?: 'CEED' | 'NIFT'
  ) => {
    setPartADrillTrigger((prev) => ({
      category,
      taskId,
      mode: 'ordered',
      isDiagnostic,
      targetMinutes,
      targetExam,
      nonce: (prev?.nonce || 0) + 1,
    }));
    handleNavigate('part_a');
  };

  const handleLaunchPartACbtFromToday = (
    exam: 'CEED' | 'NIFT' = 'CEED',
    taskId?: string,
    targetMinutes?: number
  ) => {
    setPartACbtTrigger((prev) => ({
      exam,
      taskId,
      targetMinutes,
      nonce: (prev?.nonce || 0) + 1,
    }));
    handleNavigate('part_a');
  };

  const handleLaunchPartACbtFromMocks = (
    paperId: string,
    exam: 'CEED' | 'NIFT' | 'UCEED'
  ) => {
    setPartACbtTrigger((prev) => ({
      exam,
      paperId,
      nonce: (prev?.nonce || 0) + 1,
    }));
    handleNavigate('part_a');
  };

  const handleLaunchSketchFromToday = (payload: LaunchSketchTaskPayload) => {
    setActiveSketchTaskId(payload.taskId);
    setAutoSketchPreset((prev) => ({
      examTrack: payload.examTrack,
      categories: payload.categories,
      timeMinutes: payload.timeMinutes,
      taskId: payload.taskId,
      nonce: (prev?.nonce || 0) + 1,
    }));
    handleNavigate('generate');
  };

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
    navigate(getRoutePath(target));
    setMobileMenuOpen(false);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = usernameInput.trim().toLowerCase();
    const pwd = passwordInput;
    if (!uname) {
      setAuthError('Please enter a username.');
      return;
    }
    if (authMode === 'register' && uname.length < 3) {
      setAuthError('Username must be at least 3 characters (letters, numbers, ., _, -).');
      return;
    }
    if (!pwd || (authMode === 'register' && pwd.length < 6)) {
      setAuthError(
        authMode === 'register'
          ? 'Password must be at least 6 characters.'
          : 'Please enter your password.'
      );
      return;
    }

    setAuthBusy(true);
    setAuthError(null);
    try {
      const resp =
        authMode === 'register'
          ? await api.register({
              username: uname,
              password: pwd,
              display_name: displayNameInput.trim(),
              legacy_code: legacyCodeInput.trim(),
            })
          : await api.login({ username: uname, password: pwd });
      const user = saveAuthSession(resp);
      setAuthUser(user);
      setPasswordInput('');
      setAuthError(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    clearAuthSession();
    setAuthUser(null);
    setTaxonomy(null);
    setSettings(null);
    setLlmStatus(null);
    setBootError(null);
    setAuthMode('login');
    setPasswordInput('');
    setAuthError(null);
    setMobileMenuOpen(false);
  };

  if (!authUser) {
    const allowLegacyImport = import.meta.env.VITE_ALLOW_LEGACY_IMPORT === 'true';
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#faf9f7] px-4 py-8">
        <form
          onSubmit={handleAuthSubmit}
          className="max-w-sm w-full juice-card rounded-[18px] p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[10px] bg-[#111111] text-white flex items-center justify-center shrink-0">
              <PenTool className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-[-0.02em] text-[#111111]">
                DAT Practice Lab
              </h1>
              <p className="text-xs text-[#777777]">
                {authMode === 'register'
                  ? 'Create an account to save your mock scores & drills'
                  : 'Sign in to resume your studio progress'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 border-b border-[#dddddd]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError(null);
              }}
              className={`juice-tab-btn pb-2.5 text-sm ${authMode === 'register' ? 'active' : ''}`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
              }}
              className={`juice-tab-btn pb-2.5 text-sm ${authMode === 'login' ? 'active' : ''}`}
            >
              Sign In
            </button>
          </div>

          <div className="space-y-3.5">
            {authMode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-display-name" className="text-xs font-semibold text-[#111111] block">
                  Your Name <span className="text-[#888888] font-normal">(optional)</span>
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  autoComplete="name"
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  placeholder="e.g. Peter Bhaskaran"
                  className="w-full h-10 px-3.5 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white text-sm text-[#111111] focus:outline-none focus:border-[#111111]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-username" className="text-xs font-semibold text-[#111111] block">
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoFocus
                autoComplete="username"
                value={usernameInput}
                onChange={(e) => {
                  setUsernameInput(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="e.g. peter.bhaskaran"
                className="w-full h-10 px-3.5 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white text-sm text-[#111111] focus:outline-none focus:border-[#111111]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="text-xs font-semibold text-[#111111] block">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder={authMode === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                  className="w-full h-10 pl-3.5 pr-10 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white text-sm text-[#111111] focus:outline-none focus:border-[#111111]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#777777] hover:text-[#111111] p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authMode === 'register' && allowLegacyImport && (
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowLegacyField((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#666666] hover:text-[#111111] transition-colors"
                >
                  <span>Have an older Study Code?</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${showLegacyField ? 'rotate-180' : ''}`}
                  />
                </button>
                {showLegacyField && (
                  <div className="mt-2 space-y-1">
                    <input
                      id="auth-legacy-code"
                      type="text"
                      autoComplete="off"
                      value={legacyCodeInput}
                      onChange={(e) => setLegacyCodeInput(e.target.value.toUpperCase())}
                      placeholder="Optional study code to import"
                      className="w-full h-9 px-3 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white font-mono-exam text-xs uppercase tracking-wider focus:outline-none focus:border-[#111111]"
                    />
                    <p className="text-[11px] text-[#777777]">
                      Links your previous practiced questions and mock scores to this account.
                    </p>
                  </div>
                )}
              </div>
            )}

            {authError && (
              <div className="space-y-1">
                <p className="text-xs text-[#df2924] font-medium">{authError}</p>
                {authMode === 'login' && authError.toLowerCase().includes('invalid') && (
                  <p className="text-[11px] text-[#666666]">
                    Haven&apos;t registered on this server yet?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setAuthError(null);
                      }}
                      className="font-semibold text-[#111111] underline hover:text-[#df2924] cursor-pointer"
                    >
                      Create Account instead
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={authBusy}
            className="juice-btn juice-btn-primary w-full disabled:opacity-60"
          >
            {authBusy
              ? authMode === 'register'
                ? 'Creating Account...'
                : 'Signing In...'
              : authMode === 'register'
                ? 'Create Account & Enter Studio'
                : 'Sign In to Studio'}
          </button>

          <p className="text-[11px] text-[#777777] leading-relaxed text-center">
            {authMode === 'register'
              ? 'You stay signed in on this browser until you log out.'
              : 'Your mock scores, practiced questions, and topic analytics stay private to your account.'}
          </p>
        </form>
      </div>
    );
  }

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
            <div className="space-y-2 text-xs text-[#444444] bg-amber-50 border border-amber-200 rounded-lg p-3.5">
              <p className="font-semibold text-amber-900">⚠️ Browser Security Block (Mixed Content):</p>
              <p>Your web app is loaded securely over <strong>HTTPS</strong>, but your API endpoint is configured with insecure <code>http://</code>. Web browsers automatically block this.</p>
              <p className="font-mono-exam text-[11px] bg-white/70 p-2 rounded border border-amber-200">
                Change your <code>VITE_API_BASE_URL</code> environment variable to use <code>https://</code>.
              </p>
            </div>
          ) : isMissingCloudEnv ? (
            <div className="space-y-2 text-xs text-[#444444] bg-sky-50 border border-sky-200 rounded-lg p-3.5">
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
            <div className="space-y-2 text-xs text-[#444444] bg-[#faf9f7] border border-[#dddddd] rounded-lg p-3.5">
              <p className="font-semibold text-[#111111]">💡 How to resolve:</p>
              {isCloudHost ? (
                <p className="leading-relaxed">
                  If your backend is hosted on Render (free tier), it may take <strong>30–50 seconds</strong> to wake up from idle on the first request.
                </p>
              ) : (
                <>
                  <p>Ensure your local backend server is running in terminal:</p>
                  <pre className="font-mono-exam text-[11px] bg-white p-2.5 rounded border border-[#dddddd] text-[#111111] overflow-x-auto">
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

      {/* Signed-in Account Card */}
      <div className="mt-[18px] mb-[22px] px-3.5 py-3 bg-white border border-[#dddddd] rounded-[14px] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] uppercase tracking-[0.06em] text-[#888888] font-semibold">
            Account
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 border border-[#dddddd] bg-[#faf9f7] hover:bg-[#111111] hover:text-white hover:border-[#111111] text-[#111111] text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer whitespace-nowrap transition-colors shrink-0"
            title="Log out and switch accounts"
          >
            <LogOut className="w-3 h-3" />
            <span>Log Out</span>
          </button>
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full bg-[#faf9f7] border border-[#dddddd] flex items-center justify-center shrink-0 text-[#111111]">
            <User className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex flex-col">
            <span className="text-[13.5px] font-bold tracking-[-0.01em] text-[#111111] truncate">
              {authUser.display_name || authUser.username}
            </span>
            <span className="text-[11px] text-[#777777] truncate">
              @{authUser.username}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-1 overflow-y-auto" aria-label="Primary Navigation">
        {PRIMARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const path = getRoutePath(item.id);
          return (
            <NavLink
              key={item.id}
              to={path}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `juice-nav-link no-underline ${isActive && !isNotFound ? 'active' : ''}`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      isActive && !isNotFound ? 'text-[#111111]' : 'text-[#777777]'
                    }`}
                  />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}

        {/* More Tools */}
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#888888] px-2.5 pt-4 pb-1.5">
          More Tools
        </div>
        {SECONDARY_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const path = getRoutePath(item.id);
          return (
            <NavLink
              key={item.id}
              to={path}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `juice-nav-link no-underline ${isActive && !isNotFound ? 'active' : ''}`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      isActive && !isNotFound ? 'text-[#111111]' : 'text-[#777777]'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#df2924] text-white">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Active Question / Exam Frosted Clock in Sidebar */}
      {activeTimer && (
        <div className="py-3 border-t border-[#dddddd]">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#777777] mb-1.5 flex items-center justify-between gap-1.5">
            <span className="truncate min-w-0 flex-1 text-[#111111] font-mono-exam" title={activeTimer.label}>
              {activeTimer.label}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {activeTimer.tabSection &&
                (activeTimer.tabSection !== section || activeTimer.key.startsWith('part_a:')) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleNavigate(activeTimer.tabSection!);
                      if (activeTimer.key.startsWith('part_a:')) {
                        setResumePartACounter((n) => n + 1);
                      }
                    }}
                    className="text-[11px] font-semibold text-[#df2924] hover:underline whitespace-nowrap cursor-pointer px-1"
                  >
                    {activeTimer.key.startsWith('part_a:') ? 'Resume CBT' : 'Open'}
                  </button>
                )}
              <button
                type="button"
                onClick={() => clearTimer(activeTimer.key)}
                aria-label="Dismiss active timer"
                title="Dismiss timer"
                className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded-md text-[#666666] hover:text-[#111111] hover:bg-[#eceae4] cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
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

      {/* Main Content Canvas (lazy page chunks, visited routes stay alive so active sets & timers keep running) */}
      <main className="flex-1 min-w-0 pt-16 lg:pt-0 pb-16">
        <div
          className={`mx-auto py-7 sm:py-9 ${
            section === 'calendar' && !isNotFound
              ? 'max-w-[1280px] px-5 sm:px-8'
              : 'max-w-[1180px] px-5 sm:px-11'
          }`}
        >
          {/* Persistent Top-Right Cutout Bubble for Current GK 2026-27 across every page */}
          {(() => {
            const gkRemaining = Math.max(0, gkBubbleStats.total - gkBubbleStats.practiced);
            const onGkPage = !isNotFound && section === 'current_gk';
            return (
              <div className="flex justify-end mb-4 no-print">
                <button
                  type="button"
                  onClick={() => handleNavigate('current_gk')}
                  aria-label="Open Current GK 2026-27 Spotlight"
                  className={`group relative inline-flex items-center gap-2.5 pl-4 pr-3.5 py-2 rounded-full border-2 border-dashed transition-all cursor-pointer shadow-sm ${
                    onGkPage
                      ? 'bg-[#111111] border-amber-300 text-white'
                      : 'bg-[#fff7e6] border-[#df2924] text-[#111111] hover:bg-[#111111] hover:text-white hover:border-[#111111] hover:-translate-y-0.5'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#faf9f7] border-r border-[#df2924]/50 -ml-5 shrink-0"
                  />
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#df2924] text-white font-mono-exam text-[10px] font-bold uppercase tracking-wider shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
                    GK 2026–27
                  </span>
                  <span className="text-xs font-bold whitespace-nowrap">
                    {gkRemaining > 0
                      ? `${gkRemaining} Present-Context GK Qs Left`
                      : `All ${gkBubbleStats.total} GK Done ✓`}
                  </span>
                  <Globe className={`w-3.5 h-3.5 shrink-0 ${onGkPage ? 'text-amber-300' : 'text-[#df2924] group-hover:text-amber-300'}`} />
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full bg-[#faf9f7] border-l border-[#df2924]/50 -mr-5 shrink-0"
                  />
                </button>
              </div>
            );
          })()}

          {isNotFound && (
            <div className="juice-card p-10 text-center space-y-4 max-w-lg mx-auto my-8">
              <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777777]">
                404 · Route Not Found
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-[#111111]">
                This studio page does not exist
              </h1>
              <p className="text-sm text-[#666666]">
                No section matches <code className="font-mono-exam text-xs bg-[#f5f4f2] px-1.5 py-0.5 rounded">{location.pathname}</code>.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <Link to="/today" className="juice-btn juice-btn-primary no-underline !h-10 !px-4 !text-xs">
                  Go to Today&apos;s Plan
                </Link>
                <Link to="/calendar" className="juice-btn juice-btn-white no-underline !h-10 !px-4 !text-xs">
                  Open Study Calendar
                </Link>
              </div>
            </div>
          )}
          <Suspense fallback={<PageLoadingFallback />}>
            {visitedSections.has('today') && (
              <div className={!isNotFound && section === 'today' ? 'block' : 'hidden'}>
                <TodayPlanner
                  key={`today-${authUser.profile_code}`}
                  taxonomy={taxonomy}
                  profileCode={authUser.profile_code}
                  refreshTrigger={plannerRefreshCounter}
                  isVisible={!isNotFound && section === 'today'}
                  calibratePromptNonce={calibratePromptNonce}
                  onLaunchPartADrill={handleLaunchPartADrillFromToday}
                  onLaunchPartACBT={handleLaunchPartACbtFromToday}
                  onLaunchSketchTask={handleLaunchSketchFromToday}
                  onNavigate={handleNavigate}
                  onSketchSaved={() => setPlannerRefreshCounter((n) => n + 1)}
                  onOpenReceipt={() => {
                    setReceiptModalDate(toLocalIsoDate());
                    setReceiptIsMidnightAuto(false);
                    setReceiptModalOpen(true);
                  }}
                  onOpenCalendar={() => {
                    handleNavigate('calendar');
                  }}
                />
              </div>
            )}
            {visitedSections.has('insights') && (
              <div className={!isNotFound && section === 'insights' ? 'block' : 'hidden'}>
                <InsightsDashboard
                  key={`insights-${authUser.profile_code}`}
                  profileCode={authUser.profile_code}
                  refreshTrigger={plannerRefreshCounter}
                  isVisible={!isNotFound && section === 'insights'}
                  onCalibratePartA={(cat) => handleLaunchPartADrillFromToday(cat, undefined, true, 10)}
                  onDrillPartA={(cat) => handleLaunchPartADrillFromToday(cat, undefined, false, 15)}
                  onPracticeSketch={(cat) =>
                    handleLaunchSketchFromToday({
                      categories: [cat],
                      examTrack: 'both',
                      timeMinutes: 30,
                    })
                  }
                  onOpenTodayToCalibrate={() => {
                    setCalibratePromptNonce((n) => n + 1);
                    handleNavigate('today');
                  }}
                  onNavigate={handleNavigate}
                />
              </div>
            )}
            {visitedSections.has('current_gk') && (
              <div className={!isNotFound && section === 'current_gk' ? 'block' : 'hidden'}>
                <CurrentGkStudio
                  key={`cgk-${authUser.profile_code}`}
                  profileCode={authUser.profile_code}
                  onDataChanged={() => setPlannerRefreshCounter((n) => n + 1)}
                />
              </div>
            )}
            {visitedSections.has('calendar') && (
              <div className={!isNotFound && section === 'calendar' ? 'block' : 'hidden'}>
                <StudyCalendarView
                  key={`cal-${authUser.profile_code}`}
                  profileCode={authUser.profile_code}
                  displayName={authUser.display_name || authUser.username}
                  refreshTrigger={plannerRefreshCounter}
                />
              </div>
            )}
            {visitedSections.has('generate') && (
              <div className={!isNotFound && section === 'generate' ? 'block' : 'hidden'}>
                <QuestionGenerator
                  key={`gen-${authUser.profile_code}`}
                  taxonomy={taxonomy}
                  settings={settings}
                  llmConnected={Boolean(llmStatus?.connected)}
                  initialPreset={genPreset}
                  autoLaunchPreset={autoSketchPreset}
                  onNavigate={handleNavigate}
                  onStartPartATopic={(cat) => {
                    setPartAInitialCategory(cat);
                    setPartADrillTrigger((prev) => ({
                      category: cat,
                      mode: 'random80',
                      nonce: (prev?.nonce || 0) + 1,
                    }));
                    handleNavigate('part_a');
                  }}
                  onAttemptLogged={() => {
                    void markTodayTaskDone(activeSketchTaskId);
                    setActiveSketchTaskId(undefined);
                  }}
                />
              </div>
            )}
            {visitedSections.has('history') && (
              <div className={!isNotFound && section === 'history' ? 'block' : 'hidden'}>
                <PracticeHistory
                  key={`hist-${authUser.profile_code}-${plannerRefreshCounter}`}
                  taxonomy={taxonomy}
                  profileCode={authUser.profile_code}
                  onDataChanged={() => setPlannerRefreshCounter((n) => n + 1)}
                />
              </div>
            )}
            {visitedSections.has('forecast_2027') && (
              <div className={!isNotFound && section === 'forecast_2027' ? 'block' : 'hidden'}>
                <Forecast2027
                  settings={settings}
                  llmConnected={Boolean(llmStatus?.connected)}
                />
              </div>
            )}
            {visitedSections.has('visual_library') && isLocalEnv && (
              <div className={!isNotFound && section === 'visual_library' ? 'block' : 'hidden'}>
                <VisualLibrary
                  onNavigateToStudio={(sec, preset) => {
                    if (preset) setGenPreset(preset);
                    handleNavigate(sec);
                  }}
                />
              </div>
            )}
            {visitedSections.has('simulator') && (
              <div className={!isNotFound && section === 'simulator' ? 'block' : 'hidden'}>
                <ExamSimulator
                  key={`sim-${authUser.profile_code}`}
                  taxonomy={taxonomy}
                  settings={settings}
                  llmConnected={Boolean(llmStatus?.connected)}
                  onAttemptLogged={() => setPlannerRefreshCounter((n) => n + 1)}
                  onLaunchPartACbtPaper={handleLaunchPartACbtFromMocks}
                />
              </div>
            )}
            {visitedSections.has('part_a') && (
              <div className={!isNotFound && section === 'part_a' ? 'block' : 'hidden'}>
                <PartAStudio
                  key={`parta-${authUser.profile_code}`}
                  initialTopicCategory={partAInitialCategory}
                  profileCode={authUser.profile_code}
                  isVisible={!isNotFound && section === 'part_a'}
                  resumeCbtTrigger={resumePartACounter}
                  drillTrigger={partADrillTrigger}
                  cbtTrigger={partACbtTrigger}
                  onBackToToday={() => handleNavigate('today')}
                  onProgressUpdated={async (meta) => {
                    const finishedDiagnostic =
                      meta?.cbtSubmitted ||
                      (meta?.drillCheckedCount &&
                        meta?.drillTotal &&
                        meta.drillCheckedCount >= Math.min(10, meta.drillTotal));
                    if (finishedDiagnostic && meta?.taskId) {
                      await markTodayTaskDone(meta.taskId);
                    }
                    if (meta?.regenerateTodayPlan) {
                      try {
                        await api.regenerateStudyPlan({
                          plan_date: toLocalIsoDate(),
                          keep_completed: true,
                          keep_manual: true,
                        });
                      } catch {
                        // non-fatal; readiness matrix still updates live
                      }
                    }
                    setPlannerRefreshCounter((n) => n + 1);
                  }}
                />
              </div>
            )}
            {visitedSections.has('bank') && (
              <div className={!isNotFound && section === 'bank' ? 'block' : 'hidden'}>
                <QuestionBank taxonomy={taxonomy} />
              </div>
            )}
          </Suspense>
        </div>
      </main>

      <MidnightReceiptModal
        open={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        initialDateIso={receiptModalDate}
        todayIso={toLocalIsoDate()}
        profileCode={authUser.profile_code}
        displayName={authUser.display_name || authUser.username}
        isMidnightAuto={receiptIsMidnightAuto}
      />
    </div>
  );
}
