import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileText,
  Filter,
  Flag,
  HelpCircle,
  History,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  MonitorCheck,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Tag,
  User,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  api,
  formatDuration,
  getActiveProfileCode,
  loadLocalProfileCache,
  loadLocalSavedItems,
  saveLocalProfileCache,
  saveLocalSavedItems,
  toggleLocalSavedItem,
} from '../api';
import { FrostedDigitalClock } from './ui/frosted-digital-clock';
import { CalibrationAnalysisReport } from './CalibrationAnalysisReport';
import { QuestionPromptText } from './QuestionPromptText';
import { useActiveTimer } from '../context/ActiveTimerContext';
import type {
  PartAAttemptRecord,
  PartACategorySummary,
  PartACBTPaper,
  PartAQuestion,
  PartAQuestionProgressItem,
  PartAQuestionResult,
  PartAStudyNote,
  PartATopicStats,
} from '../types';

type StudioTab = 'cbt' | 'prep';
type QuestionVisitStatus = 'not_visited' | 'not_answered' | 'answered' | 'marked' | 'answered_marked';

function normalizeAnswer(qType: string, raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (qType === 'MSQ') {
    return s
      .split(',')
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
  }
  if (qType === 'NAT') {
    const num = parseFloat(s);
    return Number.isFinite(num) ? String(num) : s;
  }
  return s.toUpperCase();
}

function isAnswerCorrect(q: PartAQuestion, userAns: string): boolean {
  if (q.is_dropped) return true;
  const u = normalizeAnswer(q.question_type, userAns);
  if (!u) return false;
  const rawCorrect = (q.correct_answer || '').trim();

  if (q.question_type === 'NAT') {
    const un = parseFloat(u);
    if (!Number.isFinite(un)) return false;
    // Handle alternatives like "7 or 9", "1 or 2", and ranges like "6 to 6.5"
    const variants = rawCorrect.replace(/[()]/g, '').split(/\s+or\s+/i);
    for (const v of variants) {
      const vt = v.trim();
      const rangeMatch = vt.match(/^([\-0-9.]+)\s+to\s+([\-0-9.]+)$/i);
      if (rangeMatch) {
        const lo = parseFloat(rangeMatch[1]);
        const hi = parseFloat(rangeMatch[2]);
        if (un >= lo - 0.001 && un <= hi + 0.001) return true;
      } else {
        const cn = parseFloat(vt);
        if (Number.isFinite(cn) && Math.abs(un - cn) < 0.01) return true;
      }
    }
    return false;
  }

  // Handle alternative official keys like "A or B", "B or B, C", "A, B, D (or B, D)"
  const cleaned = rawCorrect.replace(/[()]/g, '');
  const variants = cleaned.split(/\s+or\s+/i).map((v) => normalizeAnswer(q.question_type, v));
  return variants.includes(u);
}

function formatHMS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getOfficialOptionLetters(correctAnswer: string): string[] {
  return (correctAnswer || '')
    .replace(/[()]/g, '')
    .split(/\s*(?:,|or)\s*/i)
    .map((x) => x.trim().toUpperCase())
    .filter((x) => ['A', 'B', 'C', 'D'].includes(x));
}

// Authentic TCS iON shaped status badges (CSS clip-path polygons)
const SHIELD_UP_CLIP = 'polygon(0% 28%, 50% 0%, 100% 28%, 100% 100%, 0% 100%)';
const SHIELD_DOWN_CLIP = 'polygon(0% 0%, 100% 0%, 100% 72%, 50% 100%, 0% 72%)';

const TcsIonBadge: React.FC<{
  status: QuestionVisitStatus;
  label: string | number;
  size?: 'sm' | 'md';
  active?: boolean;
}> = ({ status, label, size = 'md', active = false }) => {
  const dim = size === 'sm' ? 'w-[28px] h-[25px] text-[11px]' : 'w-[34px] h-[30px] text-[12px]';
  const activeRing = active ? 'outline-2 outline-offset-1 outline-[#1f4e79]' : '';

  if (status === 'answered') {
    return (
      <span
        className={`relative shrink-0 inline-flex items-end justify-center pb-[3px] font-bold text-white select-none ${dim} ${activeRing}`}
        style={{
          background: 'linear-gradient(180deg, #6dc95e 0%, #449d39 100%)',
          clipPath: SHIELD_UP_CLIP,
          boxShadow: 'inset 0 -1px 2px rgba(0,0,0,0.2)',
        }}
      >
        {label}
      </span>
    );
  }

  if (status === 'not_answered') {
    return (
      <span
        className={`relative shrink-0 inline-flex items-start justify-center pt-[3px] font-bold text-white select-none ${dim} ${activeRing}`}
        style={{
          background: 'linear-gradient(180deg, #f26549 0%, #d1381f 100%)',
          clipPath: SHIELD_DOWN_CLIP,
          boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.25)',
        }}
      >
        {label}
      </span>
    );
  }

  if (status === 'marked') {
    return (
      <span
        className={`relative shrink-0 inline-flex items-center justify-center rounded-full font-bold text-white select-none ${
          size === 'sm' ? 'w-[27px] h-[27px] text-[11px]' : 'w-[32px] h-[32px] text-[12px]'
        } ${activeRing}`}
        style={{
          background: 'radial-gradient(circle at 35% 30%, #7d62b5 0%, #4f3585 100%)',
          boxShadow: 'inset 0 -1px 2px rgba(0,0,0,0.25)',
        }}
      >
        {label}
      </span>
    );
  }

  if (status === 'answered_marked') {
    return (
      <span
        className={`relative shrink-0 inline-flex items-center justify-center rounded-full font-bold text-white select-none ${
          size === 'sm' ? 'w-[27px] h-[27px] text-[11px]' : 'w-[32px] h-[32px] text-[12px]'
        } ${activeRing}`}
        style={{
          background: 'radial-gradient(circle at 35% 30%, #7d62b5 0%, #4f3585 100%)',
          boxShadow: 'inset 0 -1px 2px rgba(0,0,0,0.25)',
        }}
      >
        {label}
        <span
          className={`absolute -bottom-[1px] -right-[1px] rounded-full bg-[#4caf50] border border-white ${
            size === 'sm' ? 'w-[9px] h-[9px]' : 'w-[11px] h-[11px]'
          }`}
        />
      </span>
    );
  }

  // not_visited
  return (
    <span
      className={`relative shrink-0 inline-flex items-center justify-center rounded-[3px] border border-[#b6b6b6] font-semibold text-[#222222] select-none ${
        size === 'sm' ? 'w-[28px] h-[25px] text-[11px]' : 'w-[34px] h-[30px] text-[12px]'
      } ${activeRing}`}
      style={{
        background: 'linear-gradient(180deg, #f7f7f7 0%, #dedede 100%)',
      }}
    >
      {label}
    </span>
  );
};

const PREP_PAGE_SIZE = 25;

function stripOptionPrefix(text: string): string {
  return String(text || '')
    .replace(/^\s*(?:\(?[A-Da-d]\)?[\.\)\:\-]\s+)/, '')
    .trim();
}

function normalizeSectionLabel(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/\bSection\s+1\b/gi, 'Section I')
    .replace(/\bSection\s+2\b/gi, 'Section II')
    .replace(/\bSection\s+3\b/gi, 'Section III')
    .trim();
}

interface PartAStudioProps {
  initialTopicCategory?: string | null;
  profileCode?: string;
  isVisible?: boolean;
  resumeCbtTrigger?: number;
  drillTrigger?: {
    category: string;
    nonce: number;
    taskId?: string;
    mode?: 'ordered' | 'random80';
    isDiagnostic?: boolean;
    targetMinutes?: number;
    targetExam?: 'CEED' | 'NIFT';
  } | null;
  cbtTrigger?: {
    exam: 'CEED' | 'NIFT' | 'UCEED';
    nonce: number;
    taskId?: string;
    targetMinutes?: number;
    paperId?: string;
  } | null;
  onBackToToday?: () => void;
  onProgressUpdated?: (meta?: {
    taskId?: string;
    drillCheckedCount?: number;
    drillTotal?: number;
    cbtSubmitted?: boolean;
    regenerateTodayPlan?: boolean;
  }) => void;
}

export const PartAStudio: React.FC<PartAStudioProps> = ({
  initialTopicCategory,
  profileCode,
  isVisible = true,
  resumeCbtTrigger = 0,
  drillTrigger,
  cbtTrigger,
  onBackToToday,
  onProgressUpdated,
}) => {
  const activeProfileCode = profileCode || getActiveProfileCode();
  const [tab, setTab] = useState<StudioTab>('cbt');
  const [archivesOpen, setArchivesOpen] = useState(true);
  const [archiveExamFilter, setArchiveExamFilter] = useState<'ALL' | 'UCEED' | 'NIFT' | 'CEED'>('ALL');
  const [papers, setPapers] = useState<PartACBTPaper[]>([]);
  const [allQuestions, setAllQuestions] = useState<PartAQuestion[]>([]);
  const [categorySummaries, setCategorySummaries] = useState<PartACategorySummary[]>([]);
  const [studyNotes, setStudyNotes] = useState<PartAStudyNote[]>([]);
  const [attempts, setAttempts] = useState<PartAAttemptRecord[]>([]);
  const [questionProgress, setQuestionProgress] = useState<Record<string, PartAQuestionProgressItem>>({});
  const [loading, setLoading] = useState(true);

  const {
    activeTimer,
    getTimer,
    getElapsedSeconds,
    startOrResumeTimer,
    resetTimer,
    toggleTimer,
    pauseTimer,
    finishTimer,
    clearTimer,
    updateTimerMeta,
  } = useActiveTimer();

  // CBT Exam Runner State
  const [activePaper, setActivePaper] = useState<PartACBTPaper | null>(null);
  const [pausedPaper, setPausedPaper] = useState<PartACBTPaper | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [visited, setVisited] = useState<Record<string, boolean>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'correct' | 'unattempted'>('all');
  const [reviewTopicFilter, setReviewTopicFilter] = useState<string>('all');
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  // Study Card Drill & Strict 10-Min Calibration State
  const [studyDrill, setStudyDrill] = useState<{
    category: string;
    offset: number;
    totalInCategory: number;
    pool?: PartAQuestion[];
    questions: PartAQuestion[];
    currentIdx: number;
    answers: Record<string, string>;
    checked: Record<string, boolean>;
    markedForReview?: Record<string, boolean>;
    isDiagnostic?: boolean;
    targetExam?: 'CEED' | 'NIFT';
    taskId?: string;
    startedAtMs?: number;
    totalSeconds?: number;
    secondsLeft?: number;
    activeQStartedAtMs?: number;
    timeSpentMsByQid?: Record<string, number>;
    submitted?: boolean;
    submittedReason?: 'manual' | 'timeout';
    totalElapsedSeconds?: number;
    sessionStartedAtMs?: number;
    sessionSubmitted?: boolean;
    sessionElapsedSeconds?: number;
    sessionReviewFilter?: 'all' | 'wrong' | 'correct' | 'unattempted';
  } | null>(null);
  const [confirmCalSubmitOpen, setConfirmCalSubmitOpen] = useState(false);

  // 80-Second Random Question Rapid-Fire Drill State (launched from Quick Part A Topic cards)
  const [random80Drill, setRandom80Drill] = useState<{
    category: string;
    queue: PartAQuestion[];
    idx: number;
    answer: string;
    checked: boolean;
    secondsLeft: number;
    attemptedCount: number;
    correctCount: number;
  } | null>(null);

  // TCS iON Shell State
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [showAllPalette, setShowAllPalette] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [questionPaperModalOpen, setQuestionPaperModalOpen] = useState(false);
  const [instructionsModalOpen, setInstructionsModalOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{ src: string; title: string } | null>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [isCbtFullscreen, setIsCbtFullscreen] = useState(false);

  const questionScrollRef = useRef<HTMLDivElement>(null);
  const cbtWindowRef = useRef<HTMLDivElement>(null);

  const cbtTimerKey = activePaper ? `part_a:${activePaper.id}` : '';
  const cbtEntry = cbtTimerKey ? getTimer(cbtTimerKey) : undefined;
  const examRunning = cbtEntry?.status === 'running';
  const elapsedSeconds = cbtTimerKey ? getElapsedSeconds(cbtTimerKey) : 0;

  // Prep Lab State
  const [prepExam, setPrepExam] = useState<'ALL' | 'CEED' | 'UCEED' | 'NIFT'>('ALL');
  const [prepCategory, setPrepCategory] = useState<string>('ALL');
  const [prepSection, setPrepSection] = useState<string>('ALL');
  const [prepType, setPrepType] = useState<string>('ALL');
  const [prepStatusFilter, setPrepStatusFilter] = useState<'ALL' | 'UNATTEMPTED' | 'WRONG' | 'CORRECT'>('ALL');
  const [prepVisualOnly, setPrepVisualOnly] = useState(false);
  const [prepAIOnly, setPrepAIOnly] = useState(false);
  const [prepSavedOnly, setPrepSavedOnly] = useState(false);
  const [savedPartAIds, setSavedPartAIds] = useState<Set<string>>(
    () => new Set(loadLocalSavedItems(activeProfileCode).part_a_ids)
  );
  const [prepFocusMode, setPrepFocusMode] = useState(true);
  const [prepFocusIdx, setPrepFocusIdx] = useState(0);
  const [prepListPage, setPrepListPage] = useState(1);
  const [prepResponses, setPrepResponses] = useState<Record<string, string>>({});
  const [prepChecked, setPrepChecked] = useState<Record<string, boolean>>({});
  const [notesOpen, setNotesOpen] = useState(false);
  const [generatingAI, setGeneratingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [launchingPredicted, setLaunchingPredicted] = useState<'CEED' | 'NIFT' | null>(null);
  const [generatingSprint, setGeneratingSprint] = useState<'CEED' | 'NIFT' | null>(null);
  const [predictedError, setPredictedError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTopicCategory) {
      setTab('prep');
      setPrepCategory(initialTopicCategory);
      setPrepFocusIdx(0);
    }
  }, [initialTopicCategory]);

  const loadData = async () => {
    setLoading(true);
    try {
      const localCache = loadLocalProfileCache(activeProfileCode);
      const localSaved = loadLocalSavedItems(activeProfileCode);
      const [pList, qList, cList, nList, aList, progRes, savedRes] = await Promise.all([
        api.getPartAPapers(),
        api.getPartAQuestions(),
        api.getPartACategories(),
        api.getPartAStudyNotes(),
        api.getPartAAttempts(),
        api.getPartAProgress(),
        api.getSavedItems().catch(() => localSaved),
      ]);
      let finalSaved = savedRes;
      if (localSaved.part_a_ids.some((id) => !savedRes.part_a_ids.includes(id))) {
        try {
          finalSaved = await api.syncSavedItems({
            part_a_ids: localSaved.part_a_ids,
            historical_ids: localSaved.historical_ids,
            dna_ids: localSaved.dna_ids,
          });
        } catch {
          // keep server list
        }
      }
      saveLocalSavedItems(finalSaved, activeProfileCode);
      setSavedPartAIds(new Set(finalSaved.part_a_ids));
      setPapers(pList);
      setAllQuestions(qList);
      setCategorySummaries(cList);
      setStudyNotes(nList);

      let finalAttempts = aList;
      let finalProg = progRes.by_question || {};

      // Restore/merge any locally retained items if cloud SQLite restarted
      const serverAttemptIds = new Set(aList.map((a) => a.id));
      const hasMissingLocalAttempts = localCache.attempts.some((a) => !serverAttemptIds.has(a.id));
      const hasMissingLocalProg = localCache.progressItems.some((it) => !finalProg[it.question_id]);

      if (hasMissingLocalAttempts || hasMissingLocalProg) {
        try {
          const synced = await api.syncPartAProgress(localCache.progressItems, localCache.attempts);
          finalAttempts = synced.attempts;
          finalProg = synced.progress.by_question || {};
        } catch {
          // keep server data if sync fails
        }
      }

      setAttempts(finalAttempts);
      setQuestionProgress(finalProg);
      saveLocalProfileCache(activeProfileCode, Object.values(finalProg), finalAttempts);
    } catch {
      // Fallback to local retention cache if offline
      const localCache = loadLocalProfileCache(activeProfileCode);
      const map: Record<string, PartAQuestionProgressItem> = {};
      for (const it of localCache.progressItems) map[it.question_id] = it;
      setQuestionProgress(map);
      setAttempts(localCache.attempts);
      setSavedPartAIds(new Set(loadLocalSavedItems(activeProfileCode).part_a_ids));
    } finally {
      setLoading(false);
    }
  };

  const toggleSavePartA = async (qid: string) => {
    const nextSaved = !savedPartAIds.has(qid);
    setSavedPartAIds((prev) => {
      const next = new Set(prev);
      if (nextSaved) next.add(qid);
      else next.delete(qid);
      return next;
    });
    toggleLocalSavedItem('part_a', qid, nextSaved, activeProfileCode);
    try {
      const res = await api.toggleSavedItem({
        item_type: 'part_a',
        item_id: qid,
        saved: nextSaved,
      });
      saveLocalSavedItems(res, activeProfileCode);
      setSavedPartAIds(new Set(res.part_a_ids));
    } catch {
      // local cache retains it
    }
  };

  useEffect(() => {
    loadData();
  }, [activeProfileCode]);

  const recordQuestionProgress = async (item: PartAQuestionProgressItem) => {
    const nextMap = { ...questionProgress, [item.question_id]: item };
    setQuestionProgress(nextMap);
    saveLocalProfileCache(activeProfileCode, Object.values(nextMap), attempts);
    try {
      const res = await api.savePartAProgress([item]);
      if (res?.by_question) {
        setQuestionProgress(res.by_question);
        saveLocalProfileCache(activeProfileCode, Object.values(res.by_question), attempts);
      }
    } catch {
      // local cache already retains it
    }
    onProgressUpdated?.({ regenerateTodayPlan: true });
  };

  // Keep CBT timer label updated in Side Menu Panel
  useEffect(() => {
    if (!activePaper || !cbtTimerKey) return;
    updateTimerMeta(cbtTimerKey, {
      label: `${activePaper.exam} CBT • Q${currentIdx + 1}/${activePaper.questions.length}`,
      totalSeconds: activePaper.duration_minutes * 60,
    });
  }, [activePaper, cbtTimerKey, currentIdx, updateTimerMeta]);

  // Close zoom lightbox or modals with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedImage) {
          setZoomedImage(null);
          setZoomScale(1);
        } else if (questionPaperModalOpen) {
          setQuestionPaperModalOpen(false);
        } else if (instructionsModalOpen) {
          setInstructionsModalOpen(false);
        } else if (confirmSubmitOpen) {
          setConfirmSubmitOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomedImage, questionPaperModalOpen, instructionsModalOpen, confirmSubmitOpen]);

  // Scroll question canvas back to top on question switch
  useEffect(() => {
    if (questionScrollRef.current) {
      questionScrollRef.current.scrollTop = 0;
    }
  }, [currentIdx]);

  // Track browser fullscreen state for the CBT exam window
  useEffect(() => {
    const onFsChange = () => {
      setIsCbtFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!isVisible && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [isVisible]);

  const toggleCbtFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (cbtWindowRef.current?.requestFullscreen) {
        await cbtWindowRef.current.requestFullscreen();
      }
    } catch {
      // ignore if fullscreen denied by browser policy
    }
  };

  // Lock body scroll ONLY while /part-a is visible AND the full-screen CBT window is active
  useEffect(() => {
    const shouldLock = Boolean(
      isVisible && activePaper && !examSubmitted && !studyDrill && !random80Drill
    );
    document.body.style.overflow = shouldLock ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isVisible, activePaper, examSubmitted, studyDrill, random80Drill]);

  const pauseActivePaperIfAny = () => {
    if (activePaper && !examSubmitted) {
      if (cbtTimerKey) pauseTimer(cbtTimerKey);
      setPausedPaper(activePaper);
    }
    setActivePaper(null);
  };

  const startCBTExam = (paper: PartACBTPaper) => {
    setStudyDrill(null);
    setRandom80Drill(null);
    setConfirmCalSubmitOpen(false);
    setTab('cbt');
    setPausedPaper(null);
    setActivePaper(paper);
    setCurrentIdx(0);
    setResponses({});
    setMarked({});
    setVisited(paper.questions[0] ? { [paper.questions[0].id]: true } : {});
    setExamSubmitted(false);
    setConfirmSubmitOpen(false);
    setQuestionPaperModalOpen(false);
    setInstructionsModalOpen(false);
    setPaletteOpen(true);
    setShowAllPalette(false);
    setReviewFilter('all');
    setReviewTopicFilter('all');
    const key = `part_a:${paper.id}`;
    const totalSec = paper.duration_minutes * 60;
    resetTimer(key, totalSec);
    startOrResumeTimer(key, {
      label: `${paper.exam} CBT • Q1/${paper.questions.length}`,
      totalSeconds: totalSec,
      initialElapsedSeconds: 0,
      tabSection: 'part_a',
    });
  };

  const resumablePaper = useMemo(() => {
    if (activePaper) return null;
    if (activeTimer && activeTimer.key.startsWith('part_a:') && activeTimer.status !== 'done') {
      const targetId = activeTimer.key.slice('part_a:'.length);
      if (pausedPaper && pausedPaper.id === targetId) return pausedPaper;
      return papers.find((p) => p.id === targetId) || null;
    }
    return null;
  }, [activePaper, activeTimer, pausedPaper, papers]);

  const resumePausedCBT = () => {
    const target = resumablePaper;
    if (!target) return;
    setStudyDrill(null);
    setRandom80Drill(null);
    setConfirmCalSubmitOpen(false);
    setTab('cbt');
    setActivePaper(target);
    setPausedPaper(null);
    setExamSubmitted(false);
    const key = `part_a:${target.id}`;
    startOrResumeTimer(key, {
      label: `${target.exam} CBT • Q${currentIdx + 1}/${target.questions.length}`,
      totalSeconds: target.duration_minutes * 60,
      tabSection: 'part_a',
    });
  };

  useEffect(() => {
    if (resumeCbtTrigger > 0 && resumablePaper) {
      resumePausedCBT();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeCbtTrigger]);

  const navigateToQuestion = (idx: number) => {
    if (!activePaper) return;
    const q = activePaper.questions[idx];
    if (!q) return;
    setCurrentIdx(idx);
    setVisited((prev) => ({ ...prev, [q.id]: true }));
  };

  const getQuestionStatus = (q: PartAQuestion): QuestionVisitStatus => {
    const hasAns = Boolean((responses[q.id] || '').trim());
    const isMarked = Boolean(marked[q.id]);
    const isVis = Boolean(visited[q.id]);
    if (hasAns && isMarked) return 'answered_marked';
    if (isMarked) return 'marked';
    if (hasAns) return 'answered';
    if (isVis) return 'not_answered';
    return 'not_visited';
  };

  const handleSaveAndNext = () => {
    if (!activePaper) return;
    const q = activePaper.questions[currentIdx];
    if (q) {
      setMarked((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
    }
    if (currentIdx < activePaper.questions.length - 1) {
      navigateToQuestion(currentIdx + 1);
    }
  };

  const handleMarkForReviewAndNext = () => {
    if (!activePaper) return;
    const q = activePaper.questions[currentIdx];
    if (q) {
      setMarked((prev) => ({ ...prev, [q.id]: true }));
    }
    if (currentIdx < activePaper.questions.length - 1) {
      navigateToQuestion(currentIdx + 1);
    }
  };

  const handleClearResponse = () => {
    if (!activePaper) return;
    const q = activePaper.questions[currentIdx];
    if (!q) return;
    setResponses((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
  };

  const evaluatePaperAttempt = (paper: PartACBTPaper, currentResponses: Record<string, string>) => {
    let attempted = 0;
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;
    let droppedCount = 0;
    let totalScore = 0;
    let negDeducted = 0;
    const sectionBreakdown: Record<string, { total: number; correct: number; wrong: number; score: number }> = {};
    const topicBreakdown: Record<string, PartATopicStats> = {};
    const questionResults: PartAQuestionResult[] = [];

    const evaluated = paper.questions.map((q, idx) => {
      const groupKey = paper.group_by === 'question_type' ? q.question_type : q.section;
      if (!sectionBreakdown[groupKey]) {
        sectionBreakdown[groupKey] = { total: 0, correct: 0, wrong: 0, score: 0 };
      }
      sectionBreakdown[groupKey].total += 1;

      const topicKey = q.category || q.section || 'General';
      if (!topicBreakdown[topicKey]) {
        topicBreakdown[topicKey] = {
          total: 0,
          attempted: 0,
          correct: 0,
          wrong: 0,
          unattempted: 0,
          score: 0,
          max_score: 0,
          negative_deducted: 0,
          marks_lost: 0,
        };
      }
      const tb = topicBreakdown[topicKey];
      tb.total += 1;
      tb.max_score = Math.round((tb.max_score + q.marks) * 100) / 100;

      const userAns = (currentResponses[q.id] || '').trim();
      let status: 'correct' | 'wrong' | 'unattempted' = 'unattempted';
      let resultStatus: PartAQuestionResult['status'] = 'unattempted';
      let delta = 0;

      if (q.is_dropped) {
        droppedCount += 1;
        correct += 1;
        totalScore += q.marks;
        delta = q.marks;
        status = 'correct';
        resultStatus = 'dropped';
        sectionBreakdown[groupKey].correct += 1;
        sectionBreakdown[groupKey].score = Math.round((sectionBreakdown[groupKey].score + q.marks) * 100) / 100;
        tb.correct += 1;
        tb.score = Math.round((tb.score + q.marks) * 100) / 100;
      } else if (!userAns) {
        unattempted += 1;
        tb.unattempted += 1;
      } else {
        attempted += 1;
        tb.attempted += 1;
        if (isAnswerCorrect(q, userAns)) {
          correct += 1;
          totalScore += q.marks;
          delta = q.marks;
          status = 'correct';
          resultStatus = 'correct';
          sectionBreakdown[groupKey].correct += 1;
          sectionBreakdown[groupKey].score = Math.round((sectionBreakdown[groupKey].score + q.marks) * 100) / 100;
          tb.correct += 1;
          tb.score = Math.round((tb.score + q.marks) * 100) / 100;
        } else {
          wrong += 1;
          totalScore -= q.negative_marks;
          negDeducted += q.negative_marks;
          delta = -q.negative_marks;
          status = 'wrong';
          resultStatus = 'wrong';
          sectionBreakdown[groupKey].wrong += 1;
          sectionBreakdown[groupKey].score = Math.round((sectionBreakdown[groupKey].score - q.negative_marks) * 100) / 100;
          tb.wrong += 1;
          tb.negative_deducted = Math.round((tb.negative_deducted + q.negative_marks) * 100) / 100;
          tb.score = Math.round((tb.score - q.negative_marks) * 100) / 100;
        }
      }

      questionResults.push({
        question_id: q.id,
        question_no: idx + 1,
        question_type: q.question_type,
        category: topicKey,
        subtopic: q.subtopic || '',
        user_answer: userAns,
        correct_answer: q.correct_answer,
        status: resultStatus,
        marks: q.marks,
        negative_marks: q.negative_marks,
        delta,
      });

      return { q, idx, userAns, status, isDropped: Boolean(q.is_dropped), delta };
    });

    for (const tb of Object.values(topicBreakdown)) {
      tb.marks_lost = Math.round((tb.max_score - tb.score) * 100) / 100;
    }

    return {
      attempted,
      correct,
      wrong,
      unattempted,
      droppedCount,
      totalScore: Math.round(totalScore * 100) / 100,
      negDeducted: Math.round(negDeducted * 100) / 100,
      sectionBreakdown,
      topicBreakdown,
      questionResults,
      evaluated,
    };
  };

  const handleSubmitExam = async () => {
    if (!activePaper) return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    if (cbtTimerKey) {
      finishTimer(cbtTimerKey);
    }
    setPausedPaper(null);
    setExamSubmitted(true);
    setConfirmSubmitOpen(false);
    setQuestionPaperModalOpen(false);
    setInstructionsModalOpen(false);

    const summary = evaluatePaperAttempt(activePaper, responses);

    try {
      await api.savePartAAttempt({
        paper_id: activePaper.id,
        paper_title: activePaper.title,
        exam: activePaper.exam,
        total_questions: activePaper.questions.length,
        attempted_count: summary.attempted,
        correct_count: summary.correct,
        wrong_count: summary.wrong,
        score: summary.totalScore,
        max_score: activePaper.total_marks,
        time_spent_seconds: elapsedSeconds,
        section_breakdown: summary.sectionBreakdown,
        topic_breakdown: summary.topicBreakdown,
        question_results: summary.questionResults,
      });
      const [updatedAttempts, updatedProg] = await Promise.all([
        api.getPartAAttempts(),
        api.getPartAProgress(),
      ]);
      setAttempts(updatedAttempts);
      const nextProg = updatedProg.by_question || {};
      setQuestionProgress(nextProg);
      saveLocalProfileCache(activeProfileCode, Object.values(nextProg), updatedAttempts);
    } catch {
      // non-fatal
    }
    onProgressUpdated?.({ taskId: cbtTrigger?.taskId, cbtSubmitted: true, regenerateTodayPlan: true });
  };

  // Filtered Prep Lab questions
  const prepSections = useMemo(() => {
    const base = prepExam === 'ALL' ? allQuestions : allQuestions.filter((q) => q.exam === prepExam);
    return Array.from(new Set(base.map((q) => normalizeSectionLabel(q.section)).filter(Boolean)));
  }, [allQuestions, prepExam]);

  const visualCount = useMemo(
    () => allQuestions.filter((q) => Boolean(q.image_url)).length,
    [allQuestions]
  );

  const aiGeneratedCount = useMemo(
    () => allQuestions.filter((q) => Boolean(q.is_ai_generated)).length,
    [allQuestions]
  );

  const launchInstantPredictedMock = async (
    exam: 'CEED' | 'NIFT',
    durationMinutes?: number
  ) => {
    setLaunchingPredicted(exam);
    setPredictedError(null);
    try {
      const paper = await api.getPredictedPartAMock(exam);
      const customPaper =
        durationMinutes && durationMinutes >= 1
          ? { ...paper, duration_minutes: Math.round(durationMinutes) }
          : paper;
      startCBTExam(customPaper);
    } catch (err) {
      setPredictedError(err instanceof Error ? err.message : `Could not build ${exam} predicted mock.`);
    } finally {
      setLaunchingPredicted(null);
    }
  };

  const launchFreshPredictedSprint = async (exam: 'CEED' | 'NIFT') => {
    setGeneratingSprint(exam);
    setPredictedError(null);
    try {
      const paper = await api.generatePredictedPartASprint(exam);
      const [qList, cList] = await Promise.all([
        api.getPartAQuestions(),
        api.getPartACategories(),
      ]);
      setAllQuestions(qList);
      setCategorySummaries(cList);
      startCBTExam(paper);
    } catch (err) {
      setPredictedError(err instanceof Error ? err.message : `Could not generate fresh ${exam} predicted sprint.`);
    } finally {
      setGeneratingSprint(null);
    }
  };

  const handleGeneratePartA = async () => {
    setGeneratingAI(true);
    setAiError(null);
    try {
      const created = await api.generatePartAQuestions({
        category: prepCategory === 'ALL' ? undefined : prepCategory,
        exam: prepExam,
        count: 5,
      });
      const [qList, cList] = await Promise.all([
        api.getPartAQuestions(),
        api.getPartACategories(),
      ]);
      setAllQuestions(qList);
      setCategorySummaries(cList);
      if (created.length > 0 && created[0].category) {
        setPrepCategory(created[0].category);
      }
      setPrepVisualOnly(false);
      setPrepAIOnly(true);
      setPrepFocusIdx(0);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not generate new Part A questions.');
    } finally {
      setGeneratingAI(false);
    }
  };

  const isAuthenticPastQuestion = (q: PartAQuestion): boolean => {
    if (q.is_ai_generated) return false;
    if (q.year != null && q.year >= 2027) return false;
    const qid = String(q.id || '');
    if (qid.startsWith('pred-') || qid.startsWith('parta-ai-')) return false;
    return true;
  };

  const buildCalibrationDeck = (
    categoryName: string,
    targetExam?: 'CEED' | 'NIFT',
    excludeIds?: Set<string>
  ): PartAQuestion[] => {
    const statusPriority = (qid: string) => {
      const st = questionProgress[qid]?.status;
      if (!st) return 0;
      if (st === 'wrong') return 1;
      if (st === 'revealed') return 2;
      return 3;
    };
    const matchesTargetExam = (q: PartAQuestion) => {
      if (!targetExam) return 0;
      if (targetExam === 'NIFT') return q.exam === 'NIFT' ? 0 : 1;
      return q.exam === 'CEED' || q.exam === 'UCEED' ? 0 : 1;
    };

    const authentic = allQuestions.filter(
      (q) => q.category === categoryName && isAuthenticPastQuestion(q)
    );
    let candidates =
      excludeIds && excludeIds.size > 0
        ? authentic.filter((q) => !excludeIds.has(q.id))
        : authentic;
    if (candidates.length < 10) {
      // Top up with unseen first then earlier authentic Qs so we always hit 10
      const remaining = authentic.filter((q) => !candidates.some((c) => c.id === q.id));
      candidates = [...candidates, ...remaining];
    }

    const sorted = [...candidates].sort((a, b) => {
      const sDiff = statusPriority(a.id) - statusPriority(b.id);
      if (sDiff !== 0) return sDiff;
      const eDiff = matchesTargetExam(a) - matchesTargetExam(b);
      if (eDiff !== 0) return eDiff;
      return (b.year ?? 0) - (a.year ?? 0);
    });

    // Round-robin across distinct subtopics so 10 questions probe breadth across the section
    const bySub = new Map<string, PartAQuestion[]>();
    for (const q of sorted) {
      const key = (q.subtopic || q.section || 'Core').trim().toLowerCase();
      const arr = bySub.get(key) || [];
      arr.push(q);
      bySub.set(key, arr);
    }

    const normalizeStemFingerprint = (q: PartAQuestion): string => {
      const cleaned = (q.question_text || '')
        .toLowerCase()
        .replace(/^\[passage\][\s\S]*?\n\n/, '')
        .replace(/^q\.?\s*\d+\s*[\.\:\-]?\s*/, '')
        .replace(/^directions\s*:\s*/i, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      const optSig = (q.options || [])
        .map((o) =>
          o
            .toLowerCase()
            .replace(/^\(?[a-d]\)?[\.\)\:\-]\s*/i, '')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
        )
        .filter(Boolean)
        .sort()
        .join('|');
      return `${cleaned.slice(0, 90)}::${optSig}`;
    };

    const picked: PartAQuestion[] = [];
    const seenIds = new Set<string>();
    const seenFingerprints = new Set<string>();
    const queues = Array.from(bySub.values());
    while (picked.length < 10) {
      let progressed = false;
      for (const qList of queues) {
        while (
          qList.length > 0 &&
          (seenIds.has(qList[0].id) || seenFingerprints.has(normalizeStemFingerprint(qList[0])))
        ) {
          qList.shift();
        }
        if (qList.length > 0) {
          const item = qList.shift()!;
          picked.push(item);
          seenIds.add(item.id);
          seenFingerprints.add(normalizeStemFingerprint(item));
          progressed = true;
          if (picked.length >= 10) break;
        }
      }
      if (!progressed) break;
    }
    return picked.slice(0, 10);
  };

  const startStudyDrill = (
    categoryName: string,
    requestedOffset = 0,
    isDiagnostic = false,
    durationMinutes?: number,
    targetExam?: 'CEED' | 'NIFT',
    excludeIds?: Set<string>,
    taskId?: string,
    customQuestions?: PartAQuestion[]
  ) => {
    const typeOrder: Record<string, number> = { NAT: 0, MSQ: 1, MCQ: 2 };
    const statusPriority = (qid: string) => {
      const st = questionProgress[qid]?.status;
      if (!st) return 0; // Unattempted first!
      if (st === 'wrong') return 1; // Wrong second!
      if (st === 'revealed') return 2;
      return 3; // Already correct last
    };

    if (isDiagnostic) {
      const slice = buildCalibrationDeck(categoryName, targetExam, excludeIds);
      if (slice.length === 0) return;
      // Strict cap: calibration is ALWAYS 10 questions under 10 minutes max
      const calTotalSecs = Math.min(10, Math.max(1, Math.round(durationMinutes ?? 10))) * 60;
      const nowMs = Date.now();
      pauseActivePaperIfAny();
      setRandom80Drill(null);
      setConfirmCalSubmitOpen(false);
      setTab('prep');
      setStudyDrill({
        category: categoryName,
        offset: 0,
        totalInCategory: slice.length,
        questions: slice,
        currentIdx: 0,
        answers: {},
        checked: {},
        markedForReview: {},
        isDiagnostic: true,
        targetExam,
        taskId,
        startedAtMs: nowMs,
        activeQStartedAtMs: nowMs,
        timeSpentMsByQid: {},
        totalSeconds: calTotalSecs,
        secondsLeft: calTotalSecs,
        submitted: false,
      });
      return;
    }

    const basePool =
      customQuestions && customQuestions.length > 0
        ? customQuestions
        : allQuestions
            .filter((q) => q.category === categoryName)
            .sort((a, b) => {
              const sDiff = statusPriority(a.id) - statusPriority(b.id);
              if (sDiff !== 0) return sDiff;
              const yDiff = (b.year ?? 0) - (a.year ?? 0);
              if (yDiff !== 0) return yDiff;
              return (typeOrder[a.question_type] ?? 3) - (typeOrder[b.question_type] ?? 3);
            });
    if (basePool.length === 0) return;
    const safeOffset = requestedOffset >= basePool.length ? 0 : requestedOffset;
    const slice = basePool.slice(safeOffset, safeOffset + 10);
    pauseActivePaperIfAny();
    setRandom80Drill(null);
    setConfirmCalSubmitOpen(false);
    setTab('prep');
    setStudyDrill({
      category: categoryName,
      offset: safeOffset,
      totalInCategory: basePool.length,
      pool: basePool,
      questions: slice,
      currentIdx: 0,
      answers: {},
      checked: {},
      isDiagnostic: false,
      sessionStartedAtMs: Date.now(),
      sessionSubmitted: false,
      sessionElapsedSeconds: 0,
      sessionReviewFilter: 'all',
    });
  };

  const startWeakOrUnattemptedDrill = (mode: 'weak_and_unattempted' | 'wrong_only', categoryFilter = 'ALL', examFilter: 'ALL' | 'CEED' | 'UCEED' | 'NIFT' = 'ALL') => {
    const filtered = allQuestions.filter((q) => {
      if (categoryFilter !== 'ALL' && q.category !== categoryFilter) return false;
      if (examFilter !== 'ALL' && q.exam !== examFilter) return false;
      const st = questionProgress[q.id]?.status;
      if (mode === 'wrong_only') return st === 'wrong';
      return !st || st === 'wrong';
    });
    if (filtered.length === 0) return;
    const sorted = [...filtered].sort((a, b) => {
      const aWrong = questionProgress[a.id]?.status === 'wrong' ? 0 : 1;
      const bWrong = questionProgress[b.id]?.status === 'wrong' ? 0 : 1;
      if (aWrong !== bWrong) return aWrong - bWrong;
      return (b.year ?? 0) - (a.year ?? 0);
    });
    const label =
      mode === 'wrong_only'
        ? categoryFilter === 'ALL'
          ? 'Weak Area Retry (Wrong Answers)'
          : `${categoryFilter} • Wrong Answers`
        : categoryFilter === 'ALL'
          ? 'Weak & Unattempted Prep'
          : `${categoryFilter} • Weak & Unattempted`;
    startStudyDrill(label, 0, false, undefined, undefined, undefined, undefined, sorted);
  };

  const persistCalibrationOutcome = async (params: {
    category: string;
    questions: PartAQuestion[];
    answers: Record<string, string>;
    timeSpentMsByQid: Record<string, number>;
    totalElapsedSeconds: number;
    targetExam?: 'CEED' | 'NIFT';
    taskId?: string;
  }) => {
    const progressItems: PartAQuestionProgressItem[] = [];
    const questionResults: PartAQuestionResult[] = [];
    let attemptedCount = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let unattemptedCount = 0;
    let score = 0;
    let maxScore = 0;
    let negDeducted = 0;

    params.questions.forEach((item, idx) => {
      const ua = (params.answers[item.id] || '').trim();
      maxScore = Math.round((maxScore + item.marks) * 100) / 100;
      let status: PartAQuestionResult['status'] = 'unattempted';
      let delta = 0;

      if (item.is_dropped) {
        status = 'dropped';
        correctCount += 1;
        delta = item.marks;
        score = Math.round((score + item.marks) * 100) / 100;
      } else if (!ua) {
        unattemptedCount += 1;
      } else {
        attemptedCount += 1;
        if (isAnswerCorrect(item, ua)) {
          status = 'correct';
          correctCount += 1;
          delta = item.marks;
          score = Math.round((score + item.marks) * 100) / 100;
          progressItems.push({
            question_id: item.id,
            category: item.category || params.category,
            status: 'correct',
            last_answer: ua,
          });
        } else {
          status = 'wrong';
          wrongCount += 1;
          delta = -item.negative_marks;
          score = Math.round((score - item.negative_marks) * 100) / 100;
          negDeducted = Math.round((negDeducted + item.negative_marks) * 100) / 100;
          progressItems.push({
            question_id: item.id,
            category: item.category || params.category,
            status: 'wrong',
            last_answer: ua,
          });
        }
      }

      questionResults.push({
        question_id: item.id,
        question_no: idx + 1,
        question_type: item.question_type,
        category: item.category || params.category,
        subtopic: item.subtopic || '',
        user_answer: ua,
        correct_answer: item.correct_answer,
        status,
        marks: item.marks,
        negative_marks: item.negative_marks,
        delta,
      });
    });

    if (progressItems.length > 0) {
      const nextMap = { ...questionProgress };
      for (const pi of progressItems) nextMap[pi.question_id] = pi;
      setQuestionProgress(nextMap);
      saveLocalProfileCache(activeProfileCode, Object.values(nextMap), attempts);
      try {
        const res = await api.savePartAProgress(progressItems);
        if (res?.by_question) {
          setQuestionProgress(res.by_question);
          saveLocalProfileCache(activeProfileCode, Object.values(res.by_question), attempts);
        }
      } catch {
        // local cache retains it
      }
    }

    const dominantExam =
      params.targetExam ||
      (params.questions.filter((q) => q.exam === 'NIFT').length >
      params.questions.length / 2
        ? 'NIFT'
        : 'CEED');

    try {
      await api.savePartAAttempt({
        paper_id: `calibration-${params.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}`,
        paper_title: `10-Min Calibration: ${params.category}`,
        exam: dominantExam,
        total_questions: params.questions.length,
        attempted_count: attemptedCount,
        correct_count: correctCount,
        wrong_count: wrongCount,
        score,
        max_score: maxScore,
        time_spent_seconds: params.totalElapsedSeconds,
        section_breakdown: {
          [params.category]: {
            total: params.questions.length,
            correct: correctCount,
            wrong: wrongCount,
            score,
          },
        },
        topic_breakdown: {
          [params.category]: {
            total: params.questions.length,
            attempted: attemptedCount,
            correct: correctCount,
            wrong: wrongCount,
            unattempted: unattemptedCount,
            score,
            max_score: maxScore,
            negative_deducted: negDeducted,
            marks_lost: Math.round((maxScore - score) * 100) / 100,
          },
        },
        question_results: questionResults,
      });
      const updatedAttempts = await api.getPartAAttempts();
      setAttempts(updatedAttempts);
    } catch {
      // non-fatal
    }

    onProgressUpdated?.({
      taskId: params.taskId,
      drillCheckedCount: params.questions.length,
      drillTotal: params.questions.length,
      regenerateTodayPlan: true,
    });
  };

  const finishCalibration = (reason: 'manual' | 'timeout') => {
    setConfirmCalSubmitOpen(false);
    setStudyDrill((prev) => {
      if (!prev || !prev.isDiagnostic || prev.submitted) return prev;
      const nowMs = Date.now();
      const totalSec = prev.totalSeconds ?? 600;
      const curQ = prev.questions[prev.currentIdx];
      const deltaMs = prev.activeQStartedAtMs ? Math.max(0, nowMs - prev.activeQStartedAtMs) : 0;
      const nextTimings = {
        ...(prev.timeSpentMsByQid || {}),
        ...(curQ ? { [curQ.id]: ((prev.timeSpentMsByQid || {})[curQ.id] || 0) + deltaMs } : {}),
      };
      const elapsedSec =
        reason === 'timeout'
          ? totalSec
          : Math.min(
              totalSec,
              Math.max(1, Math.round((nowMs - (prev.startedAtMs || nowMs)) / 1000))
            );
      void persistCalibrationOutcome({
        category: prev.category,
        questions: prev.questions,
        answers: prev.answers,
        timeSpentMsByQid: nextTimings,
        totalElapsedSeconds: elapsedSec,
        targetExam: prev.targetExam,
        taskId: prev.taskId,
      });
      return {
        ...prev,
        timeSpentMsByQid: nextTimings,
        activeQStartedAtMs: nowMs,
        secondsLeft: reason === 'timeout' ? 0 : Math.max(0, totalSec - elapsedSec),
        totalElapsedSeconds: elapsedSec,
        submitted: true,
        submittedReason: reason,
      };
    });
  };

  const isCalibrationRunning = Boolean(
    studyDrill?.isDiagnostic && !studyDrill.submitted && (studyDrill.secondsLeft ?? 0) > 0
  );
  useEffect(() => {
    if (!isCalibrationRunning) return;
    const id = window.setInterval(() => {
      let timedOut = false;
      setStudyDrill((prev) => {
        if (!prev || !prev.isDiagnostic || prev.submitted) return prev;
        const totalSec = prev.totalSeconds ?? 600;
        const started = prev.startedAtMs || Date.now();
        const nextLeft = Math.max(0, totalSec - Math.floor((Date.now() - started) / 1000));
        if (nextLeft <= 0) {
          timedOut = true;
          return { ...prev, secondsLeft: 0 };
        }
        return nextLeft !== prev.secondsLeft ? { ...prev, secondsLeft: nextLeft } : prev;
      });
      if (timedOut) {
        finishCalibration('timeout');
      }
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCalibrationRunning]);

  const shuffleQuestions = (items: PartAQuestion[]): PartAQuestion[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const startRandom80Drill = (categoryName: string) => {
    const allInCat = allQuestions.filter((q) => q.category === categoryName);
    if (allInCat.length === 0) return;
    const shuffled = shuffleQuestions(allInCat);
    pauseActivePaperIfAny();
    setStudyDrill(null);
    setTab('prep');
    setRandom80Drill({
      category: categoryName,
      queue: shuffled,
      idx: 0,
      answer: '',
      checked: false,
      secondsLeft: 80,
      attemptedCount: 0,
      correctCount: 0,
    });
  };

  const isRandom80Active = random80Drill !== null;
  const isRandom80Checked = Boolean(random80Drill?.checked);
  const random80Idx = random80Drill?.idx ?? 0;
  useEffect(() => {
    if (!isRandom80Active || isRandom80Checked) return;
    const id = window.setInterval(() => {
      setRandom80Drill((prev) => {
        if (!prev || prev.checked || prev.secondsLeft <= 0) return prev;
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRandom80Active, isRandom80Checked, random80Idx]);

  const startCategoryCBTDrill = (categoryName: string, limit?: number) => {
    const typeOrder: Record<string, number> = { NAT: 0, MSQ: 1, MCQ: 2 };
    let qs = allQuestions
      .filter((q) => q.category === categoryName)
      .sort((a, b) => (typeOrder[a.question_type] ?? 3) - (typeOrder[b.question_type] ?? 3));
    if (qs.length === 0) return;
    if (limit && qs.length > limit) {
      qs = qs.slice(0, limit);
    }
    const sections = ['NAT', 'MSQ', 'MCQ'].filter((t) => qs.some((q) => q.question_type === t));
    const hasCeed = qs.some((q) => q.exam === 'CEED');
    const hasUceed = qs.some((q) => q.exam === 'UCEED');
    const hasNift = qs.some((q) => q.exam === 'NIFT');
    const examLabel: 'CEED' | 'UCEED' | 'NIFT' = hasCeed ? 'CEED' : hasUceed ? 'UCEED' : hasNift ? 'NIFT' : 'CEED';
    const durationMin = limit === 10 ? 15 : Math.max(10, Math.round(qs.length * 1.5));
    const paper: PartACBTPaper = {
      id: `cat-${limit ? `${limit}q-` : ''}${categoryName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      title: limit ? `15-Min Quick Drill: ${categoryName}` : `Category Drill: ${categoryName}`,
      exam: examLabel,
      description: `${qs.length} curated CEED, UCEED & NIFT questions in ${categoryName}.`,
      duration_minutes: durationMin,
      sections,
      group_by: 'question_type',
      marking_summary: 'Official per-question marking preserved (CEED, UCEED & NIFT)',
      has_diagrams: qs.some((q) => Boolean(q.image_url)),
      questions: qs,
      total_marks: qs.reduce((sum, q) => sum + q.marks, 0),
    };
    startCBTExam(paper);
  };

  const filteredPrepQuestions = useMemo(() => {
    return allQuestions.filter((q) => {
      if (prepExam !== 'ALL' && q.exam !== prepExam) return false;
      if (prepCategory !== 'ALL' && q.category !== prepCategory) return false;
      if (prepSection !== 'ALL' && normalizeSectionLabel(q.section) !== prepSection) return false;
      if (prepType !== 'ALL' && q.question_type !== prepType) return false;
      if (prepStatusFilter !== 'ALL') {
        const st = questionProgress[q.id]?.status;
        if (prepStatusFilter === 'UNATTEMPTED' && st) return false;
        if (prepStatusFilter === 'WRONG' && st !== 'wrong') return false;
        if (prepStatusFilter === 'CORRECT' && st !== 'correct') return false;
      }
      if (prepVisualOnly && !q.image_url) return false;
      if (prepAIOnly && !q.is_ai_generated) return false;
      if (prepSavedOnly && !savedPartAIds.has(q.id)) return false;
      return true;
    });
  }, [allQuestions, prepExam, prepCategory, prepSection, prepType, prepStatusFilter, prepVisualOnly, prepAIOnly, prepSavedOnly, savedPartAIds, questionProgress]);

  useEffect(() => {
    setPrepFocusIdx(0);
    setPrepListPage(1);
  }, [prepExam, prepCategory, prepSection, prepType, prepStatusFilter, prepVisualOnly, prepAIOnly, prepSavedOnly]);

  const visualPapers = useMemo(
    () => papers.filter((p) => p.has_diagrams && p.exam === 'CEED'),
    [papers]
  );
  const archivePapers = useMemo(
    () => papers.filter((p) => !(p.has_diagrams && p.exam === 'CEED')),
    [papers]
  );
  const filteredArchivePapers = useMemo(
    () =>
      archiveExamFilter === 'ALL'
        ? archivePapers
        : archivePapers.filter((p) => p.exam === archiveExamFilter),
    [archivePapers, archiveExamFilter]
  );

  const prepTotalPages = useMemo(
    () => Math.max(1, Math.ceil(filteredPrepQuestions.length / PREP_PAGE_SIZE)),
    [filteredPrepQuestions.length]
  );
  const safePrepPage = Math.min(prepListPage, prepTotalPages);

  const displayedPrepQuestions = useMemo(() => {
    if (!prepFocusMode) {
      const start = (safePrepPage - 1) * PREP_PAGE_SIZE;
      return filteredPrepQuestions
        .slice(start, start + PREP_PAGE_SIZE)
        .map((q, i) => ({ q, idx: start + i }));
    }
    const clampedIdx = Math.min(prepFocusIdx, Math.max(0, filteredPrepQuestions.length - 1));
    const item = filteredPrepQuestions[clampedIdx];
    return item ? [{ q: item, idx: clampedIdx }] : [];
  }, [prepFocusMode, prepFocusIdx, safePrepPage, filteredPrepQuestions]);

  const handledDrillNonceRef = useRef(0);
  useEffect(() => {
    if (
      drillTrigger &&
      drillTrigger.nonce !== handledDrillNonceRef.current &&
      !loading &&
      allQuestions.length > 0
    ) {
      handledDrillNonceRef.current = drillTrigger.nonce;
      if (drillTrigger.mode === 'random80') {
        startRandom80Drill(drillTrigger.category);
      } else {
        startStudyDrill(
          drillTrigger.category,
          0,
          Boolean(drillTrigger.isDiagnostic),
          drillTrigger.targetMinutes,
          drillTrigger.targetExam,
          undefined,
          drillTrigger.taskId
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drillTrigger, loading, allQuestions.length]);

  const handledCbtNonceRef = useRef(0);
  useEffect(() => {
    if (cbtTrigger && cbtTrigger.nonce !== handledCbtNonceRef.current && !loading) {
      handledCbtNonceRef.current = cbtTrigger.nonce;
      if (cbtTrigger.paperId) {
        const match = papers.find((p) => p.id === cbtTrigger.paperId);
        if (match) {
          startCBTExam(match);
          return;
        }
      }
      const fallbackExam = cbtTrigger.exam === 'NIFT' ? 'NIFT' : 'CEED';
      void launchInstantPredictedMock(fallbackExam, cbtTrigger.targetMinutes);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cbtTrigger, loading, papers]);

  const openImageZoom = (src: string, title: string) => {
    setZoomedImage({ src, title });
    setZoomScale(1);
  };

  // Shared Zoom Lightbox
  const ZoomLightbox = zoomedImage ? (
    <div
      className="fixed inset-0 z-[80] bg-black/80 flex flex-col items-center justify-center p-4"
      onClick={() => {
        setZoomedImage(null);
        setZoomScale(1);
      }}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-md overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#2c5d8a] text-white px-4 py-2 flex items-center justify-between text-xs font-semibold">
          <span className="truncate">{zoomedImage.title}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
              className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer inline-flex items-center gap-1"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] min-w-[42px] text-center">
              {Math.round(zoomScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(2.75, Math.round((z + 0.25) * 100) / 100))}
              className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer inline-flex items-center gap-1"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomScale(1)}
              className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer text-[11px]"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                setZoomedImage(null);
                setZoomScale(1);
              }}
              className="p-1 rounded hover:bg-white/20 cursor-pointer ml-1"
              aria-label="Close zoom"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-[#f5f5f5] p-4 flex items-start justify-center">
          <img
            src={zoomedImage.src}
            alt={zoomedImage.title}
            className="bg-white border border-[#d4d4d4] shadow-sm transition-transform origin-top"
            style={{
              width: `${zoomScale * 100}%`,
              maxWidth: 'none',
            }}
          />
        </div>
      </div>
    </div>
  ) : null;

  // ============================================================================
  // 80-SECOND RANDOM QUESTION SPRINT (Launched from Quick Part A Topic Pills)
  // ============================================================================
  if (random80Drill) {
    const q = random80Drill.queue[random80Drill.idx];
    const userAns = random80Drill.answer.trim();
    const isChecked = random80Drill.checked;
    const isCorrect = isChecked && userAns.length > 0 && isAnswerCorrect(q, userAns);
    const timedOut = random80Drill.secondsLeft <= 0 && !isChecked;

    const setR80Answer = (val: string) => {
      if (isChecked) return;
      setRandom80Drill((prev) => (prev ? { ...prev, answer: val } : null));
    };

    const toggleR80MSQ = (letter: string) => {
      if (isChecked) return;
      const cur = random80Drill.answer
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const next = cur.includes(letter) ? cur.filter((x) => x !== letter) : [...cur, letter].sort();
      setR80Answer(next.join(','));
    };

    const checkR80Answer = () => {
      if (isChecked) return;
      const ok = userAns.length > 0 && isAnswerCorrect(q, userAns);
      setRandom80Drill((prev) =>
        prev
          ? {
              ...prev,
              checked: true,
              attemptedCount: prev.attemptedCount + 1,
              correctCount: prev.correctCount + (ok ? 1 : 0),
            }
          : null
      );
      const st: 'correct' | 'wrong' | 'revealed' =
        userAns.length > 0 ? (ok ? 'correct' : 'wrong') : 'revealed';
      void recordQuestionProgress({
        question_id: q.id,
        category: q.category || random80Drill.category,
        status: st,
        last_answer: userAns,
      });
    };

    const nextRandomQuestion = () => {
      setRandom80Drill((prev) => {
        if (!prev) return null;
        const nextIdx = prev.idx + 1;
        if (nextIdx >= prev.queue.length) {
          return {
            ...prev,
            queue: shuffleQuestions(prev.queue),
            idx: 0,
            answer: '',
            checked: false,
            secondsLeft: 80,
          };
        }
        return {
          ...prev,
          idx: nextIdx,
          answer: '',
          checked: false,
          secondsLeft: 80,
        };
      });
    };

    const showPromptText =
      !q.image_url ||
      q.is_ai_generated ||
      q.image_url.endsWith('.svg') ||
      q.image_url.startsWith('data:image/svg+xml') ||
      q.image_url.includes('/nift_');

    return (
      <div className="space-y-5 max-w-4xl mx-auto">
        {/* Top Bar with 80s Frosted Digital Clock */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#dddddd] rounded-xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setRandom80Drill(null)}
              className="text-xs font-semibold text-[#111111] hover:text-[#df2924] cursor-pointer"
            >
              ← Exit Drill
            </button>
            <span className="text-[#dddddd]">|</span>
            <div>
              <h2 className="text-sm font-bold text-[#111111]">{random80Drill.category}</h2>
              <p className="text-[11px] text-[#777777]">
                Random 80-Second Sprint • Solved {random80Drill.attemptedCount} ({random80Drill.correctCount} correct)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-[170px] shrink-0">
              <FrostedDigitalClock
                width={170}
                compact
                backgroundColor="transparent"
                frost={0.65}
                showFrostControl={false}
                showFocus={false}
                shadow={false}
                externalRemainingSeconds={random80Drill.secondsLeft}
                externalTotalSeconds={80}
                externalFocusState={
                  isChecked ? 'paused' : random80Drill.secondsLeft <= 0 ? 'done' : 'running'
                }
                externalLabel="80S LIMIT"
                isOvertime={timedOut}
              />
            </div>
            <span
              className={`font-mono-exam text-xs font-bold px-2.5 py-1 rounded-md border ${
                timedOut
                  ? 'bg-rose-50 border-rose-300 text-[#df2924]'
                  : random80Drill.secondsLeft <= 15 && !isChecked
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-[#f7f6f4] border-[#dddddd] text-[#111111]'
              }`}
            >
              {timedOut ? "Time's Up (80s)" : `${random80Drill.secondsLeft}s left`}
            </span>
          </div>
        </div>

        {/* Active Random Question Card */}
        <div className="bg-white border border-[#dddddd] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE6]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold px-2.5 py-1 rounded bg-[#111111] text-white">
                {q.exam} {q.year}{q.is_ai_generated ? ' (AI-Modeled)' : ' Paper'}
              </span>
              <span className="font-semibold px-2 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200">
                {q.question_type}
              </span>
              {q.section && <span className="text-[#666666] font-medium">{q.section}</span>}
              {q.subtopic && <span className="text-[#777777]">• {q.subtopic}</span>}
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-mono-exam text-[#666666]">
                +{q.marks} / -{q.negative_marks}
              </span>
              <button
                type="button"
                onClick={() => toggleSavePartA(q.id)}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer transition-colors ${
                  savedPartAIds.has(q.id)
                    ? 'bg-[#111111] border-[#111111] text-white'
                    : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
                }`}
              >
                {savedPartAIds.has(q.id) ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
                {savedPartAIds.has(q.id) ? 'Saved' : 'Save'}
              </button>
            </div>
          </div>

          {showPromptText && (
            <QuestionPromptText text={q.question_text} />
          )}

          {q.image_url && (
            <div className="relative inline-block max-w-full">
              <img
                src={q.image_url}
                alt={`${q.exam} ${q.year} question diagram`}
                onClick={() => openImageZoom(q.image_url!, `${q.exam} ${q.year} — ${q.category}`)}
                className="max-w-full max-h-[420px] object-contain border border-[#dddddd] rounded-lg cursor-zoom-in"
              />
              <button
                type="button"
                onClick={() => openImageZoom(q.image_url!, `${q.exam} ${q.year} — ${q.category}`)}
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                Zoom diagram
              </button>
            </div>
          )}

          {/* Answer Input */}
          {q.question_type === 'NAT' ? (
            <div className="space-y-1.5 max-w-xs">
              <label className="text-xs font-semibold text-[#666666]">Your Numerical Answer</label>
              <input
                type="text"
                value={userAns}
                disabled={isChecked}
                onChange={(e) => setR80Answer(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isChecked) checkR80Answer();
                }}
                placeholder="Type number..."
                className="w-full px-3 py-2 rounded-lg border border-[#D6D3CD] font-mono-exam text-sm bg-white disabled:bg-[#f7f6f4]"
              />
            </div>
          ) : (
            <div className="space-y-2">
              {q.options.map((opt, oIdx) => {
                const letter = ['A', 'B', 'C', 'D'][oIdx];
                const selected =
                  q.question_type === 'MSQ'
                    ? userAns.split(',').map((s) => s.trim()).includes(letter)
                    : userAns === letter;
                const corrLetters = q.correct_answer.split(',').map((s) => s.trim().toUpperCase());
                const isRightOpt = corrLetters.includes(letter);

                let optCls = selected
                  ? 'border-[#111111] bg-[#111111]/5'
                  : 'border-[#dddddd] hover:border-[#BDB8AE]';
                if (isChecked) {
                  if (isRightOpt) {
                    optCls = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                  } else if (selected && !isRightOpt) {
                    optCls = 'border-rose-500 bg-rose-50 text-rose-950';
                  }
                }

                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={isChecked}
                    onClick={() =>
                      q.question_type === 'MSQ' ? toggleR80MSQ(letter) : setR80Answer(letter)
                    }
                    className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${optCls}`}
                  >
                    <span className="font-mono-exam font-bold text-xs px-1.5 py-0.5 rounded bg-white border border-[#D6D3CD] shrink-0 mt-0.5">
                      {letter}
                    </span>
                    <span className="flex-1">{stripOptionPrefix(opt)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0EDE6]">
            <div className="flex flex-wrap items-center gap-2">
              {!isChecked ? (
                <button
                  type="button"
                  onClick={checkR80Answer}
                  className="juice-btn juice-btn-primary text-xs px-4 py-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Submit &amp; Show Answer
                </button>
              ) : (
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg ${
                    isCorrect
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : userAns
                        ? 'bg-rose-50 text-rose-800 border border-rose-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {isCorrect ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Correct!
                    </>
                  ) : userAns ? (
                    <>
                      <XCircle className="w-4 h-4" /> Incorrect • Answer: {q.correct_answer}
                    </>
                  ) : (
                    <>
                      <Info className="w-4 h-4" /> Answer: {q.correct_answer}
                    </>
                  )}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={nextRandomQuestion}
              className={
                isChecked
                  ? 'juice-btn juice-btn-primary text-xs px-4 py-2'
                  : 'juice-btn juice-btn-white text-xs px-4 py-2'
              }
            >
              {isChecked ? 'Next Random Question (80s)' : 'Skip to Next Random'}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Solution & Source Year Box */}
          {isChecked && (
            <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#111111]">
                <span>
                  Step-by-Step Solution ({q.exam} {q.year})
                </span>
                <span className="font-mono-exam">Official Answer: {q.correct_answer}</span>
              </div>
              <p className="text-xs leading-relaxed text-[#111111] whitespace-pre-line">
                {q.explanation || `Official Answer Key: ${q.correct_answer}`}
              </p>
            </div>
          )}
        </div>

        {ZoomLightbox}
      </div>
    );
  }

  // ============================================================================
  // TOPIC STUDY DRILL & STRICT 10-MIN CALIBRATION DIAGNOSTIC
  // ============================================================================
  if (studyDrill) {
    if (studyDrill.isDiagnostic && studyDrill.submitted) {
      return (
        <>
          <CalibrationAnalysisReport
            category={studyDrill.category}
            questions={studyDrill.questions}
            answers={studyDrill.answers}
            timeSpentMsByQid={studyDrill.timeSpentMsByQid || {}}
            totalElapsedSeconds={studyDrill.totalElapsedSeconds ?? (studyDrill.totalSeconds ?? 600)}
            submittedReason={studyDrill.submittedReason || 'manual'}
            savedPartAIds={savedPartAIds}
            onToggleSave={toggleSavePartA}
            onZoomImage={openImageZoom}
            onRecalibrate={() => {
              const seen = new Set(studyDrill.questions.map((item) => item.id));
              startStudyDrill(
                studyDrill.category,
                0,
                true,
                10,
                studyDrill.targetExam,
                seen,
                studyDrill.taskId
              );
            }}
            onPracticeWeakest={(cat) => startStudyDrill(cat, 0, false)}
            onRetryMissed={(missed) =>
              startStudyDrill(studyDrill.category, 0, false, undefined, undefined, undefined, undefined, missed)
            }
            onBackToToday={
              onBackToToday
                ? () => {
                    setStudyDrill(null);
                    onBackToToday();
                  }
                : undefined
            }
            onBackToPrep={() => {
              setStudyDrill(null);
              setTab('prep');
            }}
            getOfficialOptionLetters={getOfficialOptionLetters}
            isAnswerCorrect={isAnswerCorrect}
            stripOptionPrefix={stripOptionPrefix}
          />
          {ZoomLightbox}
        </>
      );
    }

    const q = studyDrill.questions[studyDrill.currentIdx];
    const userAns = (studyDrill.answers[q.id] || '').trim();
    const isCal = Boolean(studyDrill.isDiagnostic);
    const isChecked = !isCal && Boolean(studyDrill.checked[q.id]);
    const isCorrect = isChecked && userAns.length > 0 && isAnswerCorrect(q, userAns);
    const checkedCount = studyDrill.questions.filter((item) => studyDrill.checked[item.id]).length;
    const correctCount = studyDrill.questions.filter(
      (item) =>
        studyDrill.checked[item.id] &&
        (studyDrill.answers[item.id] || '').trim().length > 0 &&
        isAnswerCorrect(item, studyDrill.answers[item.id])
    ).length;
    const answeredCount = studyDrill.questions.filter(
      (item) => (studyDrill.answers[item.id] || '').trim().length > 0
    ).length;
    const setNum = Math.floor(studyDrill.offset / 10) + 1;
    const totalSets = Math.max(1, Math.ceil(studyDrill.totalInCategory / 10));
    const hasNextSet = !isCal && studyDrill.totalInCategory > 10;
    const nextOffset =
      studyDrill.offset + 10 >= studyDrill.totalInCategory ? 0 : studyDrill.offset + 10;

    const poolList = studyDrill.pool || studyDrill.questions;
    const loadedCount = studyDrill.questions.length;
    const remainingInPool = Math.max(0, poolList.length - (studyDrill.offset + loadedCount));

    const loadMoreDrillQuestions = (advanceNext = false) => {
      setStudyDrill((prev) => {
        if (!prev) return null;
        const pool = prev.pool || prev.questions;
        const nextStart = prev.offset + prev.questions.length;
        if (nextStart >= pool.length) return prev;
        const more = pool.slice(nextStart, nextStart + 10);
        const merged = [...prev.questions, ...more];
        return {
          ...prev,
          questions: merged,
          currentIdx: advanceNext ? Math.min(merged.length - 1, prev.currentIdx + 1) : prev.currentIdx,
        };
      });
    };

    const endStudySession = () => {
      const nowMs = Date.now();
      const elapsedSec = Math.max(
        1,
        Math.round((nowMs - (studyDrill.sessionStartedAtMs || nowMs)) / 1000)
      );
      const newlyChecked: Record<string, boolean> = { ...studyDrill.checked };
      const toSync: PartAQuestionProgressItem[] = [];
      for (const item of studyDrill.questions) {
        const ans = (studyDrill.answers[item.id] || '').trim();
        if (ans.length > 0 && !newlyChecked[item.id]) {
          newlyChecked[item.id] = true;
          const ok = isAnswerCorrect(item, ans);
          toSync.push({
            question_id: item.id,
            category: item.category || studyDrill.category,
            status: ok ? 'correct' : 'wrong',
            last_answer: ans,
          });
        }
      }
      if (toSync.length > 0) {
        const nextMap = { ...questionProgress };
        for (const pi of toSync) nextMap[pi.question_id] = pi;
        setQuestionProgress(nextMap);
        saveLocalProfileCache(activeProfileCode, Object.values(nextMap), attempts);
        void api.savePartAProgress(toSync).catch(() => {});
        onProgressUpdated?.({ regenerateTodayPlan: true });
      }
      setStudyDrill((prev) =>
        prev
          ? {
              ...prev,
              checked: newlyChecked,
              sessionSubmitted: true,
              sessionElapsedSeconds: elapsedSec,
              sessionReviewFilter: 'all',
            }
          : null
      );
    };

    if (!isCal && studyDrill.sessionSubmitted) {
      let sCorrect = 0;
      let sWrong = 0;
      let sUnattempted = 0;
      let sScore = 0;
      let sMax = 0;
      const evaluatedItems = studyDrill.questions.map((item, idx) => {
        const ua = (studyDrill.answers[item.id] || '').trim();
        sMax = Math.round((sMax + item.marks) * 100) / 100;
        let status: 'correct' | 'wrong' | 'unattempted' = 'unattempted';
        let delta = 0;
        if (item.is_dropped) {
          status = 'correct';
          sCorrect += 1;
          delta = item.marks;
          sScore = Math.round((sScore + delta) * 100) / 100;
        } else if (!ua) {
          sUnattempted += 1;
        } else if (isAnswerCorrect(item, ua)) {
          status = 'correct';
          sCorrect += 1;
          delta = item.marks;
          sScore = Math.round((sScore + delta) * 100) / 100;
        } else {
          status = 'wrong';
          sWrong += 1;
          delta = -item.negative_marks;
          sScore = Math.round((sScore + delta) * 100) / 100;
        }
        return { q: item, idx, userAns: ua, status, delta };
      });
      const sAttempted = sCorrect + sWrong;
      const sAcc = sAttempted > 0 ? Math.round((sCorrect / sAttempted) * 100) : 0;
      const activeFilter = studyDrill.sessionReviewFilter || 'all';
      const visibleItems = evaluatedItems.filter(
        (it) => activeFilter === 'all' || it.status === activeFilter
      );
      const missedPool = evaluatedItems
        .filter((it) => it.status === 'wrong' || it.status === 'unattempted')
        .map((it) => it.q);

      return (
        <div className="space-y-6 max-w-4xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setStudyDrill(null);
                setTab('prep');
              }}
              className="text-xs font-semibold text-[#111111] hover:underline cursor-pointer"
            >
              ← Back to Topic Prep
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {missedPool.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    startStudyDrill(
                      `${studyDrill.category} (Missed/Unattempted)`,
                      0,
                      false,
                      undefined,
                      undefined,
                      undefined,
                      undefined,
                      missedPool
                    )
                  }
                  className="juice-btn juice-btn-white text-xs px-3.5 py-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-[#df2924]" />
                  Practice Weak &amp; Unattempted ({missedPool.length})
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  startStudyDrill(
                    studyDrill.category,
                    0,
                    false,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    studyDrill.questions
                  )
                }
                className="juice-btn juice-btn-primary text-xs px-3.5 py-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retake Session
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#dddddd] rounded-xl p-6 space-y-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
                Practice Session Result
              </span>
              <h1 className="font-serif-editorial text-2xl font-medium text-[#111111] mt-1">
                {studyDrill.category}
              </h1>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3.5 rounded-lg bg-[#111111]/5 border border-[#111111]/20">
                <div className="text-[11px] text-[#666666]">Net Score</div>
                <div className="font-mono-exam text-xl font-bold text-[#111111] mt-0.5">
                  {sScore} <span className="text-xs font-normal text-[#777777]">/ {sMax}</span>
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#f7f6f4] border border-[#dddddd]">
                <div className="text-[11px] text-[#666666]">Accuracy</div>
                <div className="font-mono-exam text-xl font-bold text-[#111111] mt-0.5">{sAcc}%</div>
              </div>
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] text-emerald-800">Correct</div>
                <div className="font-mono-exam text-xl font-bold text-emerald-800 mt-0.5">{sCorrect}</div>
              </div>
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200">
                <div className="text-[11px] text-rose-800">Wrong</div>
                <div className="font-mono-exam text-xl font-bold text-rose-800 mt-0.5">{sWrong}</div>
              </div>
              <div className="p-3.5 rounded-lg bg-stone-100 border border-stone-200">
                <div className="text-[11px] text-stone-700">Unattempted</div>
                <div className="font-mono-exam text-xl font-bold text-stone-800 mt-0.5">{sUnattempted}</div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#f7f6f4] border border-[#dddddd]">
                <div className="text-[11px] text-[#666666]">Time Spent</div>
                <div className="font-mono-exam text-xl font-bold text-[#111111] mt-0.5">
                  {formatDuration(studyDrill.sessionElapsedSeconds || 0)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif-editorial text-xl font-medium">
              Session Question Review ({visibleItems.length})
            </h2>
            <div className="flex gap-1.5">
              {(['all', 'wrong', 'correct', 'unattempted'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() =>
                    setStudyDrill((prev) => (prev ? { ...prev, sessionReviewFilter: f } : null))
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer border ${
                    activeFilter === f
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-white text-[#444444] border-[#dddddd]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {visibleItems.map(({ q: item, idx, userAns: ua, status, delta }) => (
              <div key={item.id} className="bg-white border border-[#dddddd] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-exam text-xs font-bold px-2 py-0.5 rounded bg-stone-900 text-white">
                      Q{idx + 1}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                      {item.exam} {item.year} • {item.question_type}
                    </span>
                    {item.subtopic && <span className="text-xs text-[#777777]">{item.subtopic}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleSavePartA(item.id)}
                      className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer transition-colors ${
                        savedPartAIds.has(item.id)
                          ? 'bg-[#111111] border-[#111111] text-white'
                          : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
                      }`}
                    >
                      {savedPartAIds.has(item.id) ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                      {savedPartAIds.has(item.id) ? 'Saved' : 'Save'}
                    </button>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full ${
                        status === 'correct'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : status === 'wrong'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {status === 'correct' ? `+${delta}` : status === 'wrong' ? `${delta}` : 'Unattempted'}
                    </span>
                  </div>
                </div>

                {(!item.image_url || item.is_ai_generated || item.image_url.endsWith('.svg') || item.image_url.startsWith('data:image/svg+xml') || item.image_url.includes('/nift_')) && (
                  <QuestionPromptText text={item.question_text} />
                )}
                {item.image_url && (
                  <img
                    src={item.image_url}
                    alt={`Question ${idx + 1}`}
                    onClick={() => openImageZoom(item.image_url!, `Question ${idx + 1}`)}
                    className="max-w-full max-h-[340px] object-contain border border-[#dddddd] rounded-md cursor-zoom-in bg-white"
                  />
                )}

                <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-3.5 text-xs space-y-1">
                  <div className="flex flex-wrap gap-4 font-mono-exam">
                    <span>
                      Your Answer: <strong>{ua || '—'}</strong>
                    </span>
                    <span className="text-emerald-800">
                      Official Key: <strong>{item.correct_answer}</strong>
                    </span>
                  </div>
                  <p className="text-[#444444] leading-relaxed pt-1">
                    {item.explanation || `Official Answer Key: ${item.correct_answer}`}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {ZoomLightbox}
        </div>
      );
    }

    const switchDrillQuestion = (targetIdx: number) => {
      setStudyDrill((prev) => {
        if (!prev) return null;
        const clamped = Math.max(0, Math.min(prev.questions.length - 1, targetIdx));
        if (clamped === prev.currentIdx) return prev;
        const nowMs = Date.now();
        const curItem = prev.questions[prev.currentIdx];
        const deltaMs = prev.activeQStartedAtMs ? Math.max(0, nowMs - prev.activeQStartedAtMs) : 0;
        const nextTimings = curItem
          ? {
              ...(prev.timeSpentMsByQid || {}),
              [curItem.id]: ((prev.timeSpentMsByQid || {})[curItem.id] || 0) + deltaMs,
            }
          : prev.timeSpentMsByQid;
        return {
          ...prev,
          currentIdx: clamped,
          activeQStartedAtMs: nowMs,
          timeSpentMsByQid: nextTimings,
        };
      });
    };

    const setDrillAnswer = (val: string) => {
      if (isChecked) return;
      setStudyDrill((prev) =>
        prev ? { ...prev, answers: { ...prev.answers, [q.id]: val } } : null
      );
    };

    const toggleDrillMSQ = (letter: string) => {
      if (isChecked) return;
      const cur = (studyDrill.answers[q.id] || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const next = cur.includes(letter) ? cur.filter((x) => x !== letter) : [...cur, letter].sort();
      setDrillAnswer(next.join(','));
    };

    const toggleFlagForReview = () => {
      setStudyDrill((prev) =>
        prev
          ? {
              ...prev,
              markedForReview: {
                ...(prev.markedForReview || {}),
                [q.id]: !(prev.markedForReview || {})[q.id],
              },
            }
          : null
      );
    };

    const checkCurrentDrillQ = () => {
      const nextChecked = { ...studyDrill.checked, [q.id]: true };
      const nextCheckedCount = studyDrill.questions.filter((item) => nextChecked[item.id]).length;
      setStudyDrill((prev) =>
        prev ? { ...prev, checked: { ...prev.checked, [q.id]: true } } : null
      );
      const st: 'correct' | 'wrong' | 'revealed' =
        userAns.length > 0 ? (isAnswerCorrect(q, userAns) ? 'correct' : 'wrong') : 'revealed';
      void recordQuestionProgress({
        question_id: q.id,
        category: q.category || studyDrill.category,
        status: st,
        last_answer: userAns,
      });
      onProgressUpdated?.({
        taskId: drillTrigger?.taskId,
        drillCheckedCount: nextCheckedCount,
        drillTotal: studyDrill.questions.length,
        regenerateTodayPlan: true,
      });
    };

    const retryCurrentDrillQ = () => {
      setStudyDrill((prev) => {
        if (!prev) return null;
        const nextChecked = { ...prev.checked };
        delete nextChecked[q.id];
        return {
          ...prev,
          checked: nextChecked,
          answers: { ...prev.answers, [q.id]: '' },
        };
      });
    };

    const requestSubmitCalibration = () => {
      if (answeredCount < studyDrill.questions.length) {
        setConfirmCalSubmitOpen(true);
      } else {
        finishCalibration('manual');
      }
    };

    const showPromptText =
      !q.image_url ||
      q.is_ai_generated ||
      q.image_url.endsWith('.svg') ||
      q.image_url.startsWith('data:image/svg+xml') ||
      q.image_url.includes('/nift_');

    return (
      <div className="space-y-5 max-w-4xl mx-auto">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#dddddd] rounded-xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setConfirmCalSubmitOpen(false);
                setStudyDrill(null);
                if (isCal && onBackToToday && studyDrill.taskId) {
                  onBackToToday();
                }
              }}
              className="text-xs font-semibold text-[#111111] hover:underline cursor-pointer"
            >
              ← {isCal && onBackToToday ? "Back to Today's Plan" : 'Back to Topic Prep'}
            </button>
            <span className="text-[#D6D3CD]">|</span>
            <div>
              <div className="text-sm font-semibold text-[#111111]">{studyDrill.category}</div>
              <div className="text-[11px] text-[#777777]">
                {isCal
                  ? `10-Min Diagnostic Calibration • ${studyDrill.questions.length} Authentic Past Qs (No 2027 Predictions)`
                  : `Loaded ${studyDrill.questions.length} of ${poolList.length} Qs • ${answeredCount} answered`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isCal && (() => {
              const calTotalSec = studyDrill.totalSeconds ?? 600;
              const calTotalMins = Math.max(1, Math.round(calTotalSec / 60));
              const calLeft = studyDrill.secondsLeft ?? calTotalSec;
              return (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-[170px] shrink-0">
                    <FrostedDigitalClock
                      width={170}
                      compact
                      backgroundColor="transparent"
                      frost={0.65}
                      showFrostControl={false}
                      showFocus={false}
                      shadow={false}
                      externalRemainingSeconds={calLeft}
                      externalTotalSeconds={calTotalSec}
                      externalFocusState={calLeft <= 0 ? 'done' : 'running'}
                      externalLabel={`${calTotalMins}M CALIBRATE`}
                      isOvertime={calLeft <= 0}
                    />
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 font-mono-exam text-xs font-bold px-2.5 py-1 rounded-md border ${
                      calLeft <= 30
                        ? 'bg-rose-50 border-rose-300 text-[#df2924]'
                        : calLeft <= 90
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-[#f7f6f4] border-[#dddddd] text-[#111111]'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {calLeft <= 0 ? 'Submitting...' : `${formatDuration(calLeft)} left`}
                  </span>
                </div>
              );
            })()}
            {isCal ? (
              <>
                <span className="text-xs font-mono-exam px-2.5 py-1 rounded-md bg-[#f7f6f4] border border-[#dddddd] text-[#111111]">
                  Answered: <strong>{answeredCount}</strong>/{studyDrill.questions.length}
                </span>
                <button
                  type="button"
                  onClick={requestSubmitCalibration}
                  className="juice-btn juice-btn-primary text-xs px-3.5 py-2"
                >
                  Submit Calibration
                </button>
              </>
            ) : (
              <>
                <span className="text-xs font-mono-exam px-2.5 py-1 rounded-md bg-[#f7f6f4] border border-[#dddddd] text-[#111111]">
                  Score: <strong className="text-[#111111]">{correctCount}</strong>/{checkedCount} checked
                </span>
                {remainingInPool > 0 && (
                  <button
                    type="button"
                    onClick={() => loadMoreDrillQuestions(false)}
                    className="juice-btn juice-btn-white text-xs px-3 py-1.5"
                    title="Append 10 more questions into this continuous session"
                  >
                    + Load 10 More Qs ({remainingInPool} left)
                  </button>
                )}
                <button
                  type="button"
                  onClick={endStudySession}
                  className="juice-btn juice-btn-primary text-xs px-3.5 py-2"
                >
                  End Session
                </button>
              </>
            )}
          </div>
        </div>

        {isCal && confirmCalSubmitOpen && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-medium text-amber-950">
              You have{' '}
              <strong>{studyDrill.questions.length - answeredCount} unanswered question(s)</strong>.
              Submit now to generate your detailed diagnostic analysis?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCalSubmitOpen(false)}
                className="juice-btn juice-btn-white !h-8 !px-3 !text-xs"
              >
                Keep Answering
              </button>
              <button
                type="button"
                onClick={() => finishCalibration('manual')}
                className="juice-btn juice-btn-primary !h-8 !px-3 !text-xs"
              >
                Submit &amp; View Analysis
              </button>
            </div>
          </div>
        )}

        {/* 1..10 Progress Strip */}
        <div className="flex flex-wrap items-center gap-1.5">
          {studyDrill.questions.map((item, idx) => {
            const itemChecked = !isCal && Boolean(studyDrill.checked[item.id]);
            const itemAns = (studyDrill.answers[item.id] || '').trim();
            const itemFlagged = Boolean((studyDrill.markedForReview || {})[item.id]);
            const itemOk = itemChecked && itemAns.length > 0 && isAnswerCorrect(item, itemAns);
            const isCur = idx === studyDrill.currentIdx;
            let cls = 'bg-white border-[#dddddd] text-[#666666] hover:border-[#111111]';
            if (isCal) {
              if (itemAns && itemFlagged) {
                cls = 'bg-amber-100 border-amber-500 text-amber-950 font-semibold';
              } else if (itemAns) {
                cls = 'bg-[#111111] border-[#111111] text-white font-semibold';
              } else if (itemFlagged) {
                cls = 'bg-amber-50 border-amber-400 text-amber-900 font-semibold';
              }
            } else if (itemChecked) {
              cls = itemOk
                ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                : itemAns
                  ? 'bg-rose-50 border-rose-400 text-rose-800'
                  : 'bg-amber-50 border-amber-400 text-amber-800';
            }
            if (isCur) {
              cls += ' ring-2 ring-[#df2924] ring-offset-1 font-bold';
            }
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchDrillQuestion(idx)}
                className={`w-8 h-8 rounded-lg border text-xs font-mono-exam cursor-pointer transition-all ${cls}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        {/* Active Study Question Card */}
        <div className="bg-white border border-[#dddddd] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F0EDE6]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold px-2 py-0.5 rounded bg-[#111111]/10 text-[#111111]">
                Q{studyDrill.currentIdx + 1} / {studyDrill.questions.length}
              </span>
              <span className="font-semibold px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                {q.exam} {q.year} • {q.question_type}
              </span>
              {q.subtopic && <span className="text-[#777777]">{q.subtopic}</span>}
              {!isCal && questionProgress[q.id] && (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                    questionProgress[q.id].status === 'correct'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : questionProgress[q.id].status === 'wrong'
                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                        : 'bg-stone-100 text-stone-700 border-stone-200'
                  }`}
                >
                  {questionProgress[q.id].status === 'correct'
                    ? '✓ Previously Correct'
                    : questionProgress[q.id].status === 'wrong'
                      ? '✗ Previously Incorrect'
                      : '👁 Solution Viewed'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-mono-exam text-[#666666]">
                +{q.marks} / -{q.negative_marks}
              </span>
              <button
                type="button"
                onClick={() => toggleSavePartA(q.id)}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer transition-colors ${
                  savedPartAIds.has(q.id)
                    ? 'bg-[#111111] border-[#111111] text-white'
                    : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
                }`}
              >
                {savedPartAIds.has(q.id) ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
                {savedPartAIds.has(q.id) ? 'Saved' : 'Save'}
              </button>
            </div>
          </div>

          {q.is_dropped && (
            <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Note: This official past question was dropped by examiners; full marks are awarded automatically.
            </div>
          )}

          {showPromptText && (
            <QuestionPromptText text={q.question_text} />
          )}

          {q.image_url && (
            <div className="relative inline-block max-w-full">
              <img
                src={q.image_url}
                alt={`Question ${studyDrill.currentIdx + 1}`}
                onClick={() => openImageZoom(q.image_url!, `Question ${studyDrill.currentIdx + 1}`)}
                className="max-w-full max-h-[420px] object-contain border border-[#dddddd] rounded-lg cursor-zoom-in"
              />
              <button
                type="button"
                onClick={() => openImageZoom(q.image_url!, `Question ${studyDrill.currentIdx + 1}`)}
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                Zoom diagram
              </button>
            </div>
          )}

          {/* Answer Input */}
          {q.question_type === 'NAT' ? (
            <div className="space-y-1.5 max-w-xs">
              <label className="text-xs font-semibold text-[#666666]">Your Numerical Answer</label>
              <input
                type="text"
                inputMode="decimal"
                value={userAns}
                disabled={isChecked}
                onChange={(e) => setDrillAnswer(e.target.value.replace(/[^0-9.\-]/g, ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isCal) {
                    e.preventDefault();
                    if (studyDrill.currentIdx < studyDrill.questions.length - 1) {
                      switchDrillQuestion(studyDrill.currentIdx + 1);
                    } else {
                      requestSubmitCalibration();
                    }
                  }
                }}
                placeholder="Type number..."
                className="w-full px-3 py-2 rounded-lg border border-[#D6D3CD] font-mono-exam text-sm bg-white disabled:bg-[#f7f6f4]"
              />
            </div>
          ) : (
            <div className="space-y-2">
              {q.options.map((opt, oIdx) => {
                const letter = ['A', 'B', 'C', 'D'][oIdx];
                const selected =
                  q.question_type === 'MSQ'
                    ? userAns.split(',').map((s) => s.trim()).includes(letter)
                    : userAns === letter;
                const corrLetters = getOfficialOptionLetters(q.correct_answer);
                const isRightOpt = corrLetters.includes(letter);

                let optCls = selected
                  ? 'border-[#111111] bg-[#111111]/5'
                  : 'border-[#dddddd] hover:border-[#BDB8AE]';
                if (isChecked) {
                  if (isRightOpt) {
                    optCls = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                  } else if (selected && !isRightOpt) {
                    optCls = 'border-rose-500 bg-rose-50 text-rose-950';
                  }
                }

                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={isChecked}
                    onClick={() =>
                      q.question_type === 'MSQ' ? toggleDrillMSQ(letter) : setDrillAnswer(letter)
                    }
                    className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left text-sm transition-colors cursor-pointer disabled:cursor-default ${optCls}`}
                  >
                    <span className="font-mono-exam font-bold text-xs px-1.5 py-0.5 rounded bg-white border border-[#D6D3CD] shrink-0 mt-0.5">
                      {letter}
                    </span>
                    <span className="flex-1">{stripOptionPrefix(opt)}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F0EDE6]">
            <div className="flex flex-wrap items-center gap-2">
              {isCal ? (
                <>
                  <button
                    type="button"
                    onClick={toggleFlagForReview}
                    className={`juice-btn text-xs px-3 py-1.5 ${
                      (studyDrill.markedForReview || {})[q.id]
                        ? 'juice-btn-primary'
                        : 'juice-btn-white'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    {(studyDrill.markedForReview || {})[q.id] ? 'Flagged' : 'Flag for Review'}
                  </button>
                  {userAns && (
                    <button
                      type="button"
                      onClick={() => setDrillAnswer('')}
                      className="juice-btn juice-btn-white text-xs px-3 py-1.5"
                    >
                      Clear
                    </button>
                  )}
                </>
              ) : !isChecked ? (
                <button
                  type="button"
                  onClick={checkCurrentDrillQ}
                  className="juice-btn juice-btn-primary text-xs px-4 py-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Check Answer &amp; Solution
                </button>
              ) : (
                <>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg ${
                      isCorrect
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : userAns
                          ? 'bg-rose-50 text-rose-800 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {isCorrect ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" /> Correct!
                      </>
                    ) : userAns ? (
                      <>
                        <XCircle className="w-4 h-4" /> Incorrect • Answer: {q.correct_answer}
                      </>
                    ) : (
                      <>
                        <Info className="w-4 h-4" /> Answer: {q.correct_answer}
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={retryCurrentDrillQ}
                    className="juice-btn juice-btn-white text-xs px-3 py-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Try Again
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={studyDrill.currentIdx === 0}
                onClick={() => switchDrillQuestion(studyDrill.currentIdx - 1)}
                className="juice-btn juice-btn-white text-xs px-3.5 py-2 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              {studyDrill.currentIdx < studyDrill.questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => switchDrillQuestion(studyDrill.currentIdx + 1)}
                  className="juice-btn juice-btn-primary text-xs px-4 py-2"
                >
                  {isCal ? 'Save & Next' : 'Next'}
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : isCal ? (
                <button
                  type="button"
                  onClick={requestSubmitCalibration}
                  className="juice-btn juice-btn-primary text-xs px-4 py-2"
                >
                  Submit &amp; View Analysis
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  {remainingInPool > 0 && (
                    <button
                      type="button"
                      onClick={() => loadMoreDrillQuestions(true)}
                      className="juice-btn juice-btn-white text-xs px-4 py-2"
                    >
                      Next (+Load 10 More)
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={endStudySession}
                    className="juice-btn juice-btn-primary text-xs px-4 py-2"
                  >
                    End Session &amp; View Result
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Step-by-Step Solution Box (Practice mode only; Calibration shows full report after submit) */}
          {isChecked && (
            <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#111111]">
                <span>Step-by-Step Solution</span>
                <span className="font-mono-exam">Correct Answer: {q.correct_answer}</span>
              </div>
              <p className="text-xs leading-relaxed text-[#111111] whitespace-pre-line">
                {q.explanation || `Official Answer Key: ${q.correct_answer}`}
              </p>
            </div>
          )}
        </div>

        {ZoomLightbox}
      </div>
    );
  }

  // ============================================================================
  // LIVE CBT EXAM INTERFACE — EXACT TCS iON / IIT BOMBAY GATE-CEED LAYOUT
  // ============================================================================
  if (activePaper && !examSubmitted) {
    const currentQ = activePaper.questions[currentIdx];
    const totalSec = activePaper.duration_minutes * 60;
    const remaining = Math.max(0, totalSec - elapsedSeconds);
    const isOvertime = elapsedSeconds > totalSec;
    const isUrgent = remaining <= 300 && !isOvertime;

    const getGroupKey = (q: PartAQuestion) =>
      activePaper.group_by === 'question_type' ? q.question_type : q.section;

    const activeSection = currentQ ? getGroupKey(currentQ) : activePaper.sections[0] || '';

    // Overall status counts
    const totalCounts = {
      answered: 0,
      not_answered: 0,
      not_visited: 0,
      marked: 0,
      answered_marked: 0,
    };
    const sectionSummaries: Array<{
      section: string;
      total: number;
      answered: number;
      not_answered: number;
      not_visited: number;
      marked: number;
      answered_marked: number;
    }> = activePaper.sections.map((sec) => {
      const s = {
        section: sec,
        total: 0,
        answered: 0,
        not_answered: 0,
        not_visited: 0,
        marked: 0,
        answered_marked: 0,
      };
      for (const q of activePaper.questions) {
        if (getGroupKey(q) === sec) {
          s.total += 1;
          const st = getQuestionStatus(q);
          s[st] += 1;
        }
      }
      return s;
    });

    for (const q of activePaper.questions) {
      totalCounts[getQuestionStatus(q)] += 1;
    }

    const paletteQuestions = activePaper.questions
      .map((q, idx) => ({ q, idx }))
      .filter((item) => (showAllPalette ? true : getGroupKey(item.q) === activeSection));

    const jumpToSection = (sec: string) => {
      const idx = activePaper.questions.findIndex((q) => getGroupKey(q) === sec);
      if (idx >= 0) navigateToQuestion(idx);
    };

    const toggleMSQOption = (optLetter: string) => {
      if (!currentQ) return;
      const cur = (responses[currentQ.id] || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      const next = cur.includes(optLetter)
        ? cur.filter((x) => x !== optLetter)
        : [...cur, optLetter].sort();
      setResponses((prev) => ({ ...prev, [currentQ.id]: next.join(',') }));
    };

    const appendNATChar = (ch: string) => {
      if (!currentQ) return;
      const cur = responses[currentQ.id] || '';
      if (ch === 'BACK') {
        setResponses((prev) => ({ ...prev, [currentQ.id]: cur.slice(0, -1) }));
        return;
      }
      if (ch === 'CLR') {
        setResponses((prev) => ({ ...prev, [currentQ.id]: '' }));
        return;
      }
      if (ch === '.' && cur.includes('.')) return;
      if (ch === '-' && cur.length > 0) return;
      setResponses((prev) => ({ ...prev, [currentQ.id]: cur + ch }));
    };

    const isImageOptionOnly = Boolean(
      currentQ?.image_url &&
        currentQ.options.length > 0 &&
        currentQ.options.every((opt) => /^[A-D]$/i.test(opt.trim()))
    );

    return (
      <div
        ref={cbtWindowRef}
        className="fixed inset-0 z-50 h-[100dvh] w-screen flex flex-col overflow-hidden bg-white text-[#222222]"
        style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
      >
        {/* TCS iON Top Dark / Blue Exam Strip */}
        <header className="h-[42px] shrink-0 bg-[#2c5d8a] text-white px-3.5 flex items-center justify-between gap-3 border-b border-[#1d4366]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-[2px] bg-[#1b3f61] border border-white/25 tracking-wide uppercase shrink-0">
              {activePaper.exam} CBT
            </span>
            <h1 className="text-[14px] font-bold truncate">{activePaper.title}</h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-[12px]">
            <button
              type="button"
              onClick={toggleCbtFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] hover:bg-white/15 cursor-pointer font-medium"
              title={isCbtFullscreen ? 'Exit Fullscreen' : 'Enter Real Fullscreen Exam Window'}
            >
              {isCbtFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {isCbtFullscreen ? 'Windowed' : 'Fullscreen'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setQuestionPaperModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] hover:bg-white/15 cursor-pointer font-medium"
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Question Paper</span>
            </button>
            <button
              type="button"
              onClick={() => setInstructionsModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] hover:bg-white/15 cursor-pointer font-medium"
            >
              <Info className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Instructions</span>
            </button>
            <span className="h-4 w-[1px] bg-white/25 mx-1 hidden sm:inline-block" />
            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  document.exitFullscreen?.().catch(() => {});
                }
                if (cbtTimerKey) pauseTimer(cbtTimerKey);
                setPausedPaper(activePaper);
                setActivePaper(null);
              }}
              className="px-2.5 py-1 rounded-[2px] bg-white/10 hover:bg-[#c92a2a] border border-white/20 cursor-pointer font-semibold text-[11px]"
            >
              Exit Exam
            </button>
          </div>
        </header>

        {/* Main Split Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {/* LEFT: Sections + Sub-bar + Question Canvas + Footer */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-white relative">
            {/* Section Tabs + Time Left Strip */}
            <div className="shrink-0 bg-[#f4f4f4] border-b border-[#c5c5c5] px-2 pt-1.5 flex items-end justify-between gap-2">
              <div className="flex items-end gap-1 min-w-0 flex-1 overflow-x-auto">
                <span className="text-[11px] font-bold text-[#444] pb-1.5 pr-1.5 hidden md:inline shrink-0">
                  Sections
                </span>
                {activePaper.sections.map((sec) => {
                  const isAct = activeSection === sec;
                  const sSum = sectionSummaries.find((x) => x.section === sec);
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => jumpToSection(sec)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] whitespace-nowrap rounded-t-[3px] border border-b-0 cursor-pointer transition-colors ${
                        isAct
                          ? 'bg-[#3b82b6] border-[#296896] text-white font-bold'
                          : 'bg-[#e6e6e6] border-[#c4c4c4] text-[#222222] hover:bg-[#dceaf6] font-semibold'
                      }`}
                    >
                      <span>{sec}</span>
                      {sSum && (
                        <span
                          className={`text-[10px] px-1 rounded-full font-bold ${
                            isAct ? 'bg-white/20 text-white' : 'bg-[#d0d0d0] text-[#333]'
                          }`}
                        >
                          {sSum.total}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pb-1.5 pl-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (cbtTimerKey && activePaper) {
                      toggleTimer(cbtTimerKey, {
                        label: `${activePaper.exam} CBT • Q${currentIdx + 1}/${activePaper.questions.length}`,
                        totalSeconds: activePaper.duration_minutes * 60,
                        tabSection: 'part_a',
                      });
                    }
                  }}
                  title={examRunning ? 'Pause timer' : 'Resume timer'}
                  className="p-1 rounded-[2px] border border-[#bdbdbd] bg-white hover:bg-[#e9ecef] text-[#333] cursor-pointer"
                >
                  {examRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <div className="text-[12.5px] font-bold text-[#111] whitespace-nowrap">
                  {isOvertime ? 'Overtime : ' : 'Time Left : '}
                  <span
                    className={`font-mono text-[13.5px] tabular-nums ${
                      isOvertime || isUrgent ? 'text-[#c92a2a]' : 'text-[#000000]'
                    }`}
                  >
                    {formatHMS(isOvertime ? elapsedSeconds - totalSec : remaining)}
                  </span>
                </div>
              </div>
            </div>

            {/* Question Type & Marking Scheme Strip */}
            {currentQ && (
              <div className="shrink-0 bg-white border-b border-[#d4d4d4] px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div>
                  <span className="text-[#444]">Question Type : </span>
                  <span className="font-bold text-[#000]">{currentQ.question_type}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span>
                    <span className="text-[#444]">Marks for correct answer : </span>
                    <span className="font-bold text-[#2b8a3e]">{currentQ.marks}</span>
                  </span>
                  <span className="text-[#aaa]">|</span>
                  <span>
                    <span className="text-[#444]">Negative Marks : </span>
                    <span className="font-bold text-[#c92a2a]">{currentQ.negative_marks}</span>
                  </span>
                </div>
              </div>
            )}

            {/* Question No. Strip */}
            {currentQ && (
              <div className="shrink-0 bg-[#fdfdfd] border-b border-[#e2e2e2] px-4 py-1.5 flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-bold text-[#111]">
                  Question No. {currentIdx + 1}
                </span>
                <span className="text-[11px] text-[#666]">
                  {currentQ.section} • {currentQ.exam} {currentQ.year}
                </span>
              </div>
            )}

            {/* Scrollable Question Canvas */}
            <div
              ref={questionScrollRef}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 bg-white"
            >
              {currentQ && (
                <div
                  className={
                    currentQ.question_type === 'NAT' && currentQ.image_url
                      ? 'flex flex-col lg:flex-row lg:items-start gap-5 max-w-[1040px]'
                      : 'max-w-4xl space-y-4'
                  }
                >
                  <div className="min-w-0 flex-1 space-y-3">
                    {/* Dropped Notice */}
                    {currentQ.is_dropped && (
                      <div className="border border-[#e0a800] bg-[#fff8e1] text-[#664d03] px-3.5 py-2 text-[12.5px] rounded-[2px] flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-[#b7791f]" />
                        <span>
                          <strong>Officially Dropped Question:</strong> IIT Bombay dropped this question and awarded{' '}
                          <strong>+{currentQ.marks} marks</strong> to all candidates.
                        </span>
                      </div>
                    )}

                    {/* Question Text (always shown for text Qs, AI SVGs, and NIFT diagram PNGs; hidden for CEED PDF crops where text is already inside the image) */}
                    {(!currentQ.image_url || currentQ.is_ai_generated || currentQ.image_url.endsWith('.svg') || currentQ.image_url.startsWith('data:image/svg+xml') || currentQ.image_url.includes('/nift_')) && (
                      <QuestionPromptText
                        text={currentQ.question_text}
                        stemClassName="text-[14.5px] leading-[1.65] text-[#111111] whitespace-pre-line"
                      />
                    )}

                    {/* Diagram Image */}
                    {currentQ.image_url && (
                      <div className="space-y-1.5">
                        <div className="relative inline-block max-w-full group">
                          <img
                            src={currentQ.image_url}
                            alt={`Question ${currentIdx + 1} diagram`}
                            onClick={() =>
                              openImageZoom(
                                currentQ.image_url!,
                                `${activePaper.exam} ${currentQ.year} — Question No. ${currentIdx + 1}`
                              )
                            }
                            className="block max-w-full w-auto h-auto object-contain bg-white border border-[#e3e3e3] cursor-zoom-in"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              openImageZoom(
                                currentQ.image_url!,
                                `${activePaper.exam} ${currentQ.year} — Question No. ${currentIdx + 1}`
                              )
                            }
                            className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-[2px] bg-black/65 hover:bg-black/80 text-white text-[11px] font-medium cursor-pointer"
                          >
                            <ZoomIn className="w-3 h-3" />
                            Zoom
                          </button>
                        </div>
                        {currentQ.question_text.includes('animated GIF') && (
                          <p className="text-[11.5px] text-[#775500] bg-[#fffbe6] border border-[#ffe58f] px-2.5 py-1 inline-block rounded-[2px]">
                            Note: Original exam question contained an animated GIF; PDF shows static reference frames.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Answer Controls */}
                  {currentQ.question_type === 'NAT' && (
                    <div className="shrink-0 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-[#555]">
                        Numerical Answer
                      </div>
                      <div className="inline-block bg-[#efefef] border border-[#b5b5b5] p-2.5 rounded-[2px] shadow-xs select-none">
                        <input
                          type="text"
                          value={responses[currentQ.id] || ''}
                          onChange={(e) =>
                            setResponses((prev) => ({
                              ...prev,
                              [currentQ.id]: e.target.value.replace(/[^0-9.\-]/g, ''),
                            }))
                          }
                          placeholder=""
                          aria-label="Numerical Answer Input"
                          className="block w-[186px] h-[30px] border border-[#6e6e6e] bg-white px-2 text-[14px] font-bold text-[#000] font-mono mb-2 focus:outline-none focus:border-[#2c5d8a]"
                        />

                        <button
                          type="button"
                          onClick={() => appendNATChar('BACK')}
                          className="w-full h-[30px] mb-1.5 bg-white hover:bg-[#e3eef7] active:bg-[#d0e2f2] border border-[#9e9e9e] rounded-[2px] text-[12px] font-semibold text-[#111] cursor-pointer"
                        >
                          Backspace
                        </button>

                        <div className="grid grid-cols-3 gap-1.5 mb-1.5">
                          {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '-'].map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => appendNATChar(k)}
                              className="w-[58px] h-[32px] bg-white hover:bg-[#e3eef7] active:bg-[#d0e2f2] border border-[#9e9e9e] rounded-[2px] text-[13px] font-bold text-[#111] cursor-pointer"
                            >
                              {k}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => appendNATChar('CLR')}
                          className="w-full h-[30px] bg-white hover:bg-[#e3eef7] active:bg-[#d0e2f2] border border-[#9e9e9e] rounded-[2px] text-[12px] font-semibold text-[#111] cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>
                    </div>
                  )}

                  {currentQ.question_type === 'MSQ' && (
                    <div className="pt-2 border-t border-[#ececec]">
                      <p className="text-[11.5px] font-semibold text-[#555] mb-2.5">
                        Select one or more correct option(s):
                      </p>
                      {isImageOptionOnly ? (
                        <div className="flex flex-wrap items-center gap-3">
                          {currentQ.options.map((opt, oIdx) => {
                            const letter = opt.trim().toUpperCase() || String.fromCharCode(65 + oIdx);
                            const selected = (responses[currentQ.id] || '')
                              .split(',')
                              .map((x) => x.trim())
                              .includes(letter);
                            return (
                              <label
                                key={letter}
                                className={`inline-flex items-center gap-2 px-4 py-2 rounded-[2px] border cursor-pointer text-[13.5px] font-bold select-none transition-colors ${
                                  selected
                                    ? 'bg-[#e6f2fc] border-[#3b82b6] text-[#1a4971]'
                                    : 'bg-white border-[#bdbdbd] text-[#222] hover:bg-[#f5f9fd]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => toggleMSQOption(letter)}
                                  className="w-4 h-4 accent-[#3b82b6] cursor-pointer"
                                />
                                <span>{letter}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-2 max-w-2xl">
                          {currentQ.options.map((opt, oIdx) => {
                            const letter = String.fromCharCode(65 + oIdx);
                            const selected = (responses[currentQ.id] || '')
                              .split(',')
                              .map((x) => x.trim())
                              .includes(letter);
                            return (
                              <label
                                key={letter}
                                className={`flex items-start gap-2.5 px-3 py-2 rounded-[2px] border cursor-pointer text-[13.5px] leading-snug ${
                                  selected
                                    ? 'bg-[#e6f2fc] border-[#3b82b6] text-[#111]'
                                    : 'bg-white border-transparent hover:bg-[#f5f9fd] text-[#222]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => toggleMSQOption(letter)}
                                  className="w-4 h-4 mt-0.5 accent-[#3b82b6] cursor-pointer shrink-0"
                                />
                                <span className="font-bold text-[#333]">{letter}.</span>
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {currentQ.question_type === 'MCQ' && (
                    <div className="pt-2 border-t border-[#ececec]">
                      <p className="text-[11.5px] font-semibold text-[#555] mb-2.5">
                        Choose the correct option:
                      </p>
                      {isImageOptionOnly ? (
                        <div className="flex flex-wrap items-center gap-3">
                          {currentQ.options.map((opt, oIdx) => {
                            const letter = opt.trim().toUpperCase() || String.fromCharCode(65 + oIdx);
                            const selected = responses[currentQ.id] === letter;
                            return (
                              <label
                                key={letter}
                                className={`inline-flex items-center gap-2 px-4 py-2 rounded-[2px] border cursor-pointer text-[13.5px] font-bold select-none transition-colors ${
                                  selected
                                    ? 'bg-[#e6f2fc] border-[#3b82b6] text-[#1a4971]'
                                    : 'bg-white border-[#bdbdbd] text-[#222] hover:bg-[#f5f9fd]'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`tcs_q_${currentQ.id}`}
                                  checked={selected}
                                  onChange={() =>
                                    setResponses((prev) => ({ ...prev, [currentQ.id]: letter }))
                                  }
                                  className="w-4 h-4 accent-[#3b82b6] cursor-pointer"
                                />
                                <span>{letter}</span>
                              </label>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-2 max-w-2xl">
                          {currentQ.options.map((opt, oIdx) => {
                            const letter = String.fromCharCode(65 + oIdx);
                            const selected = responses[currentQ.id] === letter;
                            return (
                              <label
                                key={letter}
                                className={`flex items-start gap-2.5 px-3 py-2 rounded-[2px] border cursor-pointer text-[13.5px] leading-snug ${
                                  selected
                                    ? 'bg-[#e6f2fc] border-[#3b82b6] text-[#111]'
                                    : 'bg-white border-transparent hover:bg-[#f5f9fd] text-[#222]'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`tcs_q_${currentQ.id}`}
                                  checked={selected}
                                  onChange={() =>
                                    setResponses((prev) => ({ ...prev, [currentQ.id]: letter }))
                                  }
                                  className="w-4 h-4 mt-0.5 accent-[#3b82b6] cursor-pointer shrink-0"
                                />
                                <span className="font-bold text-[#333]">{letter}.</span>
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom TCS iON Action Bar */}
            <footer className="shrink-0 border-t border-[#bdbdbd] bg-[#f8f8f8] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleMarkForReviewAndNext}
                  className="px-3.5 py-1.5 text-[12px] font-semibold bg-white hover:bg-[#eef4fa] text-[#222] border border-[#b5b5b5] rounded-[2px] cursor-pointer"
                >
                  Mark for Review &amp; Next
                </button>
                <button
                  type="button"
                  onClick={handleClearResponse}
                  className="px-3.5 py-1.5 text-[12px] font-semibold bg-white hover:bg-[#eef4fa] text-[#222] border border-[#b5b5b5] rounded-[2px] cursor-pointer"
                >
                  Clear Response
                </button>
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => navigateToQuestion(currentIdx - 1)}
                  className="px-3.5 py-1.5 text-[12px] font-semibold bg-white hover:bg-[#eef4fa] disabled:opacity-45 disabled:cursor-not-allowed text-[#222] border border-[#b5b5b5] rounded-[2px] cursor-pointer"
                >
                  Previous
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveAndNext}
                  className="px-5 py-1.5 text-[12px] font-bold bg-[#3b82b6] hover:bg-[#2c6da0] text-white border border-[#286090] rounded-[2px] cursor-pointer"
                >
                  {currentIdx < activePaper.questions.length - 1 ? 'Save & Next' : 'Save'}
                </button>
                {/* Mobile-only Submit trigger when palette collapsed */}
                {!paletteOpen && (
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(true)}
                    className="px-4 py-1.5 text-[12px] font-bold bg-[#28a745] hover:bg-[#218838] text-white border border-[#1e7e34] rounded-[2px] cursor-pointer"
                  >
                    Submit
                  </button>
                )}
              </div>
            </footer>

            {/* Collapsible << / >> Handle */}
            <button
              type="button"
              onClick={() => setPaletteOpen((o) => !o)}
              title={paletteOpen ? 'Collapse Question Palette' : 'Expand Question Palette'}
              className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-[14px] h-[44px] bg-[#222222] hover:bg-[#3b82b6] text-white flex items-center justify-center rounded-l-[3px] cursor-pointer"
            >
              {paletteOpen ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* RIGHT: Authentic TCS iON Sky-Blue Palette Panel */}
          {paletteOpen && (
            <aside className="w-[252px] shrink-0 min-h-0 overflow-hidden bg-[#e5f0f9] border-l border-[#a3c2db] flex flex-col max-sm:absolute max-sm:inset-y-0 max-sm:right-0 max-sm:z-20 max-sm:shadow-xl">
              {/* Candidate Profile Bar */}
              <div className="shrink-0 bg-white border-b border-[#c5d7e6] p-2.5 flex items-center gap-2.5">
                <div className="w-[44px] h-[50px] bg-[#edf2f7] border border-[#b5c4d0] flex items-center justify-center shrink-0">
                  <User className="w-7 h-7 text-[#6b7f92]" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[13px] font-bold text-[#111] truncate">Candidate</div>
                  <div className="text-[11px] text-[#555] truncate">DAT Practice Lab</div>
                </div>
              </div>

              {/* Shaped Status Legend */}
              <div className="shrink-0 bg-[#f7fbff] border-b border-[#c5d7e6] p-2.5 grid grid-cols-2 gap-x-2 gap-y-2 text-[10.5px] leading-tight text-[#222]">
                <div className="flex items-center gap-1.5">
                  <TcsIonBadge status="answered" label={totalCounts.answered} size="sm" />
                  <span>Answered</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <TcsIonBadge status="not_answered" label={totalCounts.not_answered} size="sm" />
                  <span>Not Answered</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <TcsIonBadge status="not_visited" label={totalCounts.not_visited} size="sm" />
                  <span>Not Visited</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <TcsIonBadge status="marked" label={totalCounts.marked} size="sm" />
                  <span>Marked for Review</span>
                </div>
                <div className="col-span-2 flex items-center gap-1.5">
                  <TcsIonBadge status="answered_marked" label={totalCounts.answered_marked} size="sm" />
                  <span className="leading-[1.2]">
                    Answered &amp; Marked for Review (will be considered for evaluation)
                  </span>
                </div>
              </div>

              {/* Section Header Bar */}
              <div className="shrink-0 bg-[#4a8ec2] text-white px-3 py-1.5 flex items-center justify-between gap-2 text-[12px] font-bold">
                <span className="truncate">{showAllPalette ? 'All Sections' : activeSection}</span>
                <button
                  type="button"
                  onClick={() => setShowAllPalette((v) => !v)}
                  className="text-[10px] font-semibold underline text-white/90 hover:text-white shrink-0 cursor-pointer"
                >
                  {showAllPalette ? 'This Sec' : `All (${activePaper.questions.length})`}
                </button>
              </div>

              {/* Question Number Grid */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2.5 bg-[#e5f0f9]">
                <div className="text-[11.5px] font-bold text-[#1f3b54] mb-2">Choose a Question</div>
                <div className="grid grid-cols-4 gap-2.5 justify-items-center">
                  {paletteQuestions.map(({ q, idx }) => {
                    const st = getQuestionStatus(q);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => navigateToQuestion(idx)}
                        className="cursor-pointer transition-transform active:scale-95 focus:outline-none"
                        title={`Question ${idx + 1} (${q.question_type})`}
                      >
                        <TcsIonBadge status={st} label={idx + 1} active={idx === currentIdx} />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Submit Button Footer */}
              <div className="shrink-0 p-2.5 border-t border-[#a3c2db] bg-[#e5f0f9]">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(true)}
                  className="w-full py-2 bg-[#4a8ec2] hover:bg-[#387ab0] text-white text-[13px] font-bold rounded-[2px] border border-[#3472a3] cursor-pointer"
                >
                  Submit
                </button>
              </div>
            </aside>
          )}
        </div>

        {/* MODAL: Submit Confirmation with Authentic Exam Summary Table */}
        {confirmSubmitOpen && (
          <div
            className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4"
            onClick={() => setConfirmSubmitOpen(false)}
          >
            <div
              className="w-full max-w-2xl bg-white border border-[#999] rounded-[3px] shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[#367fa9] text-white px-4 py-2 flex items-center justify-between text-[13px] font-bold">
                <span>Exam Summary</span>
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="cursor-pointer hover:bg-white/20 p-0.5 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[12px] text-center">
                    <thead>
                      <tr className="bg-[#e8f1f8] text-[#1f3b54]">
                        <th className="border border-[#c5d7e6] px-2.5 py-2 text-left">Section Name</th>
                        <th className="border border-[#c5d7e6] px-2 py-2">No. of Questions</th>
                        <th className="border border-[#c5d7e6] px-2 py-2">Answered</th>
                        <th className="border border-[#c5d7e6] px-2 py-2">Not Answered</th>
                        <th className="border border-[#c5d7e6] px-2 py-2">Marked</th>
                        <th className="border border-[#c5d7e6] px-2 py-2">Answered &amp; Marked</th>
                        <th className="border border-[#c5d7e6] px-2 py-2">Not Visited</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sectionSummaries.map((s) => (
                        <tr key={s.section}>
                          <td className="border border-[#d4d4d4] px-2.5 py-1.5 text-left font-semibold">
                            {s.section}
                          </td>
                          <td className="border border-[#d4d4d4] px-2 py-1.5">{s.total}</td>
                          <td className="border border-[#d4d4d4] px-2 py-1.5 font-bold text-[#2b8a3e]">
                            {s.answered}
                          </td>
                          <td className="border border-[#d4d4d4] px-2 py-1.5 font-bold text-[#c92a2a]">
                            {s.not_answered}
                          </td>
                          <td className="border border-[#d4d4d4] px-2 py-1.5 font-bold text-[#5b4499]">
                            {s.marked}
                          </td>
                          <td className="border border-[#d4d4d4] px-2 py-1.5 font-bold text-[#5b4499]">
                            {s.answered_marked}
                          </td>
                          <td className="border border-[#d4d4d4] px-2 py-1.5 text-[#555]">{s.not_visited}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="text-[13px] text-center text-[#222] font-semibold">
                  Are you sure you want to submit for final marking?
                  <span className="block text-[11.5px] font-normal text-[#666] mt-0.5">
                    No changes will be allowed after submission.
                  </span>
                </p>

                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleSubmitExam}
                    className="px-6 py-1.5 bg-[#3b82b6] hover:bg-[#2c6da0] text-white text-[12.5px] font-bold rounded-[2px] border border-[#286090] cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSubmitOpen(false)}
                    className="px-6 py-1.5 bg-white hover:bg-[#f0f0f0] text-[#222] text-[12.5px] font-bold rounded-[2px] border border-[#aaa] cursor-pointer"
                  >
                    No
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MODAL: Question Paper Overview */}
        {questionPaperModalOpen && (
          <div
            className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4"
            onClick={() => setQuestionPaperModalOpen(false)}
          >
            <div
              className="w-full max-w-4xl max-h-[88vh] bg-white border border-[#999] rounded-[3px] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[#367fa9] text-white px-4 py-2 flex items-center justify-between text-[13px] font-bold shrink-0">
                <span>Question Paper — {activePaper.title}</span>
                <button
                  type="button"
                  onClick={() => setQuestionPaperModalOpen(false)}
                  className="cursor-pointer hover:bg-white/20 p-0.5 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 divide-y divide-[#dcdcdc]">
                {activePaper.questions.map((q, idx) => (
                  <div key={q.id} className="py-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#1f3b54]">Q.{idx + 1}</span>
                        <span className="px-1.5 py-0.5 bg-[#e8f1f8] border border-[#c5d7e6] text-[#1f3b54] font-bold text-[10.5px]">
                          {q.question_type}
                        </span>
                        <span className="text-[#666]">{q.section}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[#444]">
                          [+{q.marks} / -{q.negative_marks}]
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigateToQuestion(idx);
                            setQuestionPaperModalOpen(false);
                          }}
                          className="text-[#2c6da0] hover:underline font-bold cursor-pointer"
                        >
                          Jump to Q.{idx + 1}
                        </button>
                      </div>
                    </div>
                    {q.image_url ? (
                      <img
                        src={q.image_url}
                        alt={`Question ${idx + 1}`}
                        onClick={() => openImageZoom(q.image_url!, `Question No. ${idx + 1}`)}
                        className="max-w-full max-h-[360px] object-contain border border-[#e3e3e3] cursor-zoom-in"
                      />
                    ) : (
                      <QuestionPromptText
                        text={q.question_text}
                        compact
                        stemClassName="text-[13px] text-[#111] whitespace-pre-line"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MODAL: Official Instructions */}
        {instructionsModalOpen && (
          <div
            className="fixed inset-0 z-[70] bg-black/55 flex items-center justify-center p-4"
            onClick={() => setInstructionsModalOpen(false)}
          >
            <div
              className="w-full max-w-2xl max-h-[85vh] bg-white border border-[#999] rounded-[3px] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[#367fa9] text-white px-4 py-2 flex items-center justify-between text-[13px] font-bold shrink-0">
                <span>General Instructions — {activePaper.exam} Part A</span>
                <button
                  type="button"
                  onClick={() => setInstructionsModalOpen(false)}
                  className="cursor-pointer hover:bg-white/20 p-0.5 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[12.5px] leading-relaxed text-[#222]">
                <div>
                  <h3 className="font-bold text-[#1f3b54] mb-1">Exam Duration &amp; Marking</h3>
                  <p>
                    Total Duration: <strong>{activePaper.duration_minutes} minutes</strong> • Total Questions:{' '}
                    <strong>{activePaper.questions.length}</strong> • Maximum Marks:{' '}
                    <strong>{activePaper.total_marks}</strong>
                  </p>
                  <p className="mt-1 font-mono text-[12px] bg-[#f4f8fb] border border-[#c5d7e6] px-2.5 py-1.5">
                    {activePaper.marking_summary}
                  </p>
                </div>

                <div>
                  <h3 className="font-bold text-[#1f3b54] mb-2">Question Palette Symbols</h3>
                  <ul className="space-y-2.5">
                    <li className="flex items-center gap-3">
                      <TcsIonBadge status="not_visited" label="1" size="sm" />
                      <span>You have not visited the question yet.</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <TcsIonBadge status="not_answered" label="2" size="sm" />
                      <span>You have not answered the question.</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <TcsIonBadge status="answered" label="3" size="sm" />
                      <span>You have answered the question.</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <TcsIonBadge status="marked" label="4" size="sm" />
                      <span>You have NOT answered the question, but marked it for review.</span>
                    </li>
                    <li className="flex items-center gap-3">
                      <TcsIonBadge status="answered_marked" label="5" size="sm" />
                      <span>
                        Answered &amp; Marked for Review — <strong>will be considered for evaluation</strong>.
                      </span>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="font-bold text-[#1f3b54] mb-1">Navigating &amp; Answering</h3>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>
                      Click <strong>Save &amp; Next</strong> to save your answer for the current question and move to
                      the next question.
                    </li>
                    <li>
                      Click <strong>Mark for Review &amp; Next</strong> to flag a question for later review.
                    </li>
                    <li>
                      For <strong>NAT</strong> questions, use either the on-screen virtual numeric keypad or your
                      keyboard.
                    </li>
                    <li>
                      For <strong>MSQ</strong> questions, select all correct options. No partial marks are awarded.
                    </li>
                    <li>Click any official diagram image to open the high-resolution zoom viewer.</li>
                  </ul>
                </div>
              </div>
              <div className="shrink-0 bg-[#f4f4f4] border-t border-[#ccc] px-4 py-2 text-right">
                <button
                  type="button"
                  onClick={() => setInstructionsModalOpen(false)}
                  className="px-4 py-1.5 bg-[#3b82b6] text-white text-[12px] font-bold rounded-[2px] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {ZoomLightbox}
      </div>
    );
  }

  // ============================================================================
  // POST-EXAM SCOREBOARD & SOLUTION REVIEW
  // ============================================================================
  if (activePaper && examSubmitted) {
    const {
      correct,
      wrong,
      unattempted,
      droppedCount,
      totalScore,
      negDeducted,
      topicBreakdown,
      evaluated,
    } = evaluatePaperAttempt(activePaper, responses);

    const scoredCorrect = correct - droppedCount;
    const accuracy = scoredCorrect + wrong > 0 ? Math.round((scoredCorrect / (scoredCorrect + wrong)) * 100) : 0;

    const sortedTopics = Object.entries(topicBreakdown).sort(
      (a, b) => b[1].marks_lost - a[1].marks_lost
    );

    const filteredReview = evaluated.filter((item) => {
      const matchesStatus = reviewFilter === 'all' || item.status === reviewFilter;
      const itemTopic = item.q.category || item.q.section || 'General';
      const matchesTopic = reviewTopicFilter === 'all' || itemTopic === reviewTopicFilter;
      return matchesStatus && matchesTopic;
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActivePaper(null)}
            className="text-xs font-semibold text-[#111111] hover:underline cursor-pointer"
          >
            ← Back to Part A CBT Lobby
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {evaluated.some((it) => it.status === 'wrong' || it.status === 'unattempted') && (
              <button
                type="button"
                onClick={() => {
                  const missed = evaluated
                    .filter((it) => it.status === 'wrong' || it.status === 'unattempted')
                    .map((it) => it.q);
                  startStudyDrill(
                    `${activePaper.title} • Weak & Unattempted`,
                    0,
                    false,
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    missed
                  );
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg border border-[#dddddd] bg-white text-[#111111] hover:bg-stone-50 cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-[#df2924]" />
                Prep Weak &amp; Missed ({wrong + unattempted})
              </button>
            )}
            <button
              type="button"
              onClick={() => startCBTExam(activePaper)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg bg-[#111111] text-white hover:bg-[#222222] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retake Exam
            </button>
          </div>
        </div>

        {/* Score Summary Card */}
        <div className="bg-white border border-[#dddddd] rounded-xl p-6 space-y-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
              CBT Score Report • Official Answer Key
            </span>
            <h1 className="font-serif-editorial text-2xl font-medium text-[#111111] mt-1">
              {activePaper.title}
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-lg bg-[#111111]/5 border border-[#111111]/20">
              <div className="text-[11px] text-[#666666]">Net Score</div>
              <div className="font-mono-exam text-xl font-bold text-[#111111] mt-0.5">
                {totalScore} <span className="text-xs font-normal text-[#777777]">/ {activePaper.total_marks}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#f7f6f4] border border-[#dddddd]">
              <div className="text-[11px] text-[#666666]">Accuracy</div>
              <div className="font-mono-exam text-xl font-bold text-[#111111] mt-0.5">{accuracy}%</div>
            </div>
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] text-emerald-800">
                Correct{droppedCount > 0 ? ` (incl. ${droppedCount} drop)` : ''}
              </div>
              <div className="font-mono-exam text-xl font-bold text-emerald-800 mt-0.5">{correct}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200">
              <div className="text-[11px] text-rose-800">Wrong (-{Math.round(negDeducted * 100) / 100})</div>
              <div className="font-mono-exam text-xl font-bold text-rose-800 mt-0.5">{wrong}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-stone-100 border border-stone-200">
              <div className="text-[11px] text-stone-700">Unattempted</div>
              <div className="font-mono-exam text-xl font-bold text-stone-800 mt-0.5">{unattempted}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#f7f6f4] border border-[#dddddd]">
              <div className="text-[11px] text-[#666666]">Time Taken</div>
              <div className="font-mono-exam text-xl font-bold text-[#111111] mt-0.5">
                {formatDuration(elapsedSeconds)}
              </div>
            </div>
          </div>
        </div>

        {/* Topic-by-Topic Marks Lost Breakdown */}
        {sortedTopics.length > 0 && (
          <div className="bg-white border border-[#dddddd] rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif-editorial text-lg font-medium text-[#111111]">
                  Marks Lost &amp; Accuracy by Topic
                </h2>
                <p className="text-xs text-[#777777]">
                  Sorted by total marks missed (wrong + negative + unattempted). Click any topic to filter questions below.
                </p>
              </div>
              {reviewTopicFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setReviewTopicFilter('all')}
                  className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#111111]/10 text-[#111111] hover:bg-[#111111]/15 cursor-pointer"
                >
                  Topic: {reviewTopicFilter} ✕
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#dddddd] text-left text-[11px] uppercase tracking-wider text-[#777777]">
                    <th className="py-2 pr-3 font-semibold">Topic / Category</th>
                    <th className="py-2 px-2 font-semibold text-right">Attempted</th>
                    <th className="py-2 px-2 font-semibold text-right">Correct</th>
                    <th className="py-2 px-2 font-semibold text-right">Wrong</th>
                    <th className="py-2 px-2 font-semibold text-right">Accuracy</th>
                    <th className="py-2 px-2 font-semibold text-right">Score</th>
                    <th className="py-2 pl-2 font-semibold text-right">Marks Lost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6]">
                  {sortedTopics.map(([topic, st]) => {
                    const topicAcc = st.attempted > 0 ? Math.round((st.correct / st.attempted) * 100) : 0;
                    const isSelected = reviewTopicFilter === topic;
                    return (
                      <tr
                        key={topic}
                        onClick={() => setReviewTopicFilter(isSelected ? 'all' : topic)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#111111]/8' : 'hover:bg-[#f7f6f4]'
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-medium text-[#111111]">{topic}</td>
                        <td className="py-2.5 px-2 text-right font-mono-exam text-[#666666]">
                          {st.attempted}/{st.total}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-exam text-emerald-700 font-semibold">
                          {st.correct}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-exam text-rose-700 font-semibold">
                          {st.wrong}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-exam text-[#111111]">
                          {st.attempted > 0 ? `${topicAcc}%` : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-exam text-[#111111] font-semibold">
                          {st.score}/{st.max_score}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono-exam">
                          <span className="font-bold text-rose-700">-{st.marks_lost}</span>
                          {st.negative_deducted > 0 && (
                            <span className="ml-1 text-[10px] text-rose-600">
                              (-{st.negative_deducted} neg)
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Solution Review Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif-editorial text-xl font-medium">
            Question-by-Question Solution Review
            {reviewTopicFilter !== 'all' && (
              <span className="ml-2 text-xs font-sans font-semibold text-[#111111]">
                • {reviewTopicFilter} ({filteredReview.length})
              </span>
            )}
          </h2>
          <div className="flex gap-1.5">
            {(['all', 'wrong', 'correct', 'unattempted'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setReviewFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer border ${
                  reviewFilter === f
                    ? 'bg-[#111111] text-white border-[#111111]'
                    : 'bg-white text-[#444444] border-[#dddddd]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {filteredReview.map(({ q, idx, userAns, status, isDropped, delta }) => (
            <div key={q.id} className="bg-white border border-[#dddddd] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-exam text-xs font-bold px-2 py-0.5 rounded bg-stone-900 text-white">
                    Q{idx + 1}
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                    {q.question_type}
                  </span>
                  <span className="text-xs text-[#777777]">
                    {q.section} • {q.exam} {q.year}
                  </span>
                  {q.category && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#eef4fa] text-[#1e4d78] border border-[#c5d9ec]">
                      <Tag className="w-2.5 h-2.5" />
                      {q.category}
                      {q.subtopic ? ` · ${q.subtopic}` : ''}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleSavePartA(q.id)}
                    className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer transition-colors ${
                      savedPartAIds.has(q.id)
                        ? 'bg-[#111111] border-[#111111] text-white'
                        : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
                    }`}
                  >
                    {savedPartAIds.has(q.id) ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    {savedPartAIds.has(q.id) ? 'Saved' : 'Save'}
                  </button>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full ${
                      isDropped
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : status === 'correct'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : status === 'wrong'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : 'bg-stone-100 text-stone-700'
                    }`}
                  >
                  {status === 'correct' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : status === 'wrong' ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <HelpCircle className="w-3.5 h-3.5" />
                  )}
                  {isDropped
                    ? `Dropped (+${delta} to all)`
                    : status === 'correct'
                      ? `+${delta} marks`
                      : status === 'wrong'
                        ? `${delta} marks`
                        : 'Unattempted'}
                </span>
                </div>
              </div>

              {q.image_url ? (
                <div className="relative inline-block max-w-full">
                  <img
                    src={q.image_url}
                    alt={`Question ${idx + 1} diagram`}
                    onClick={() => openImageZoom(q.image_url!, `${q.exam} ${q.year} — Q${idx + 1}`)}
                    className="max-w-full max-h-[380px] object-contain border border-[#dddddd] rounded-md cursor-zoom-in bg-white"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/65 text-white text-[10px]">
                    <ZoomIn className="w-3 h-3" />
                    Zoom
                  </span>
                </div>
              ) : (
                <QuestionPromptText
                  text={q.question_text}
                  compact
                  stemClassName="text-sm text-[#111111] whitespace-pre-line leading-relaxed"
                />
              )}

              {!q.image_url && q.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {q.options.map((opt, oIdx) => {
                    const letter = String.fromCharCode(65 + oIdx);
                    const officialLetters = getOfficialOptionLetters(q.correct_answer);
                    const isOfficial = officialLetters.includes(letter);
                    const isUser = userAns.split(',').includes(letter);
                    return (
                      <div
                        key={letter}
                        className={`p-2.5 rounded-lg border ${
                          isOfficial
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium'
                            : isUser
                              ? 'bg-rose-50 border-rose-300 text-rose-950'
                              : 'bg-[#f7f6f4] border-[#dddddd] text-[#444444]'
                        }`}
                      >
                        <span className="font-mono-exam font-bold mr-1.5">({letter})</span>
                        {opt}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-lg bg-[#f7f6f4] border border-[#dddddd] p-3.5 text-xs space-y-1">
                <div className="flex flex-wrap gap-4 font-mono-exam">
                  <span>
                    Your Answer:{' '}
                    <strong className={status === 'correct' ? 'text-emerald-700' : 'text-rose-700'}>
                      {userAns || '—'}
                    </strong>
                  </span>
                  <span>
                    Official Key: <strong className="text-emerald-700">{q.correct_answer}</strong>
                  </span>
                </div>
                <p className="text-[#444444] leading-relaxed pt-1">{q.explanation}</p>
              </div>
            </div>
          ))}
        </div>

        {ZoomLightbox}
      </div>
    );
  }

  // ============================================================================
  // LOBBY + QUESTION PREP STUDIO
  // ============================================================================
  return (
    <div className="space-y-6">
      <header className="border-b border-[#dddddd] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-editorial text-3xl font-medium text-[#111111]">
            Part A CBT &amp; Topic Drills
          </h1>
          <p className="text-sm text-[#666666] mt-1">
            1-hour official CEED, UCEED &amp; NIFT CBT exams, or calm topic-by-topic practice.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex rounded-xl border border-[#dddddd] bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setTab('cbt')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'cbt' ? 'bg-[#111111] text-white' : 'text-[#444444] hover:bg-stone-50'
            }`}
          >
            <MonitorCheck className="w-3.5 h-3.5" />
            1-Hr CBT Mocks
          </button>
          <button
            type="button"
            onClick={() => setTab('prep')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'prep' ? 'bg-[#111111] text-white' : 'text-[#444444] hover:bg-stone-50'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Topic Prep ({allQuestions.length})
          </button>
        </div>
      </header>

      {resumablePaper && (
        <div className="juice-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#111111] truncate">
                Paused CBT Session: {resumablePaper.title}
              </div>
              <div className="text-[11px] text-[#666666]">
                Your question responses &amp; timer are preserved ({formatDuration(Math.max(0, resumablePaper.duration_minutes * 60 - getElapsedSeconds(`part_a:${resumablePaper.id}`)))} left).
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                clearTimer(`part_a:${resumablePaper.id}`);
                setPausedPaper(null);
              }}
              className="juice-btn juice-btn-white text-xs px-3 py-1.5"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={resumePausedCBT}
              className="juice-btn juice-btn-primary text-xs px-4 py-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Resume CBT
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-[#777777]">Loading Part A papers...</div>
      ) : tab === 'cbt' ? (
        <div className="space-y-8">
          {/* 2027 Predicted Practice Interface (CEED & NIFT) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#111111] inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                2027 Predicted Practice Interface (CEED &amp; NIFT)
              </h2>
              <span className="text-[11px] text-[#777777]">
                Instant 1-Hr Hybrid Mock or Fresh 15-Q AI Sprint
              </span>
            </div>

            {predictedError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-900">
                {predictedError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* CEED 2027 Predicted */}
              <div className="juice-featured-grid p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#777777]">
                    <span className="font-mono-exam font-semibold text-[#111111]">
                      60 min • 44 Qs • 150 Marks
                    </span>
                    <span>8 NAT • 10 MSQ • 26 MCQ</span>
                  </div>
                  <h3 className="text-xl font-medium tracking-[-0.015em] text-[#111111]">
                    CEED 2027 Predicted Part A
                  </h3>
                  <p className="text-xs text-[#666666]">
                    Exact IIT Bombay blueprint blending AI-modeled &amp; 2019–2026 patterns.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={launchingPredicted !== null || generatingSprint !== null}
                    onClick={() => launchInstantPredictedMock('CEED')}
                    className="flex-1 min-w-[160px] juice-btn juice-btn-primary !h-10 !text-xs"
                  >
                    {launchingPredicted === 'CEED' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Instant 1-Hr Mock
                  </button>
                  <button
                    type="button"
                    disabled={launchingPredicted !== null || generatingSprint !== null}
                    onClick={() => launchFreshPredictedSprint('CEED')}
                    className="juice-btn juice-btn-white !h-10 !px-3.5 !text-xs"
                  >
                    {generatingSprint === 'CEED' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Generating 15 Qs…
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Fresh 15-Q AI Sprint
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* NIFT 2027 Predicted */}
              <div className="juice-card p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#777777]">
                    <span className="font-mono-exam font-semibold text-[#111111]">
                      60 min • 40 Qs • 40 Marks
                    </span>
                    <span>Quant • Analyt • Eng • GK</span>
                  </div>
                  <h3 className="text-xl font-medium tracking-[-0.015em] text-[#111111]">
                    NIFT 2027 Predicted GAT
                  </h3>
                  <p className="text-xs text-[#666666]">
                    Balanced 4-section NTA NIFT GAT mock (+1 / -0.25) with fresh questions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={launchingPredicted !== null || generatingSprint !== null}
                    onClick={() => launchInstantPredictedMock('NIFT')}
                    className="flex-1 min-w-[160px] juice-btn juice-btn-primary !h-10 !text-xs"
                  >
                    {launchingPredicted === 'NIFT' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Instant 1-Hr Mock
                  </button>
                  <button
                    type="button"
                    disabled={launchingPredicted !== null || generatingSprint !== null}
                    onClick={() => launchFreshPredictedSprint('NIFT')}
                    className="juice-btn juice-btn-white !h-10 !px-3.5 !text-xs"
                  >
                    {generatingSprint === 'NIFT' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Generating 15 Qs…
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Fresh 15-Q AI Sprint
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Official Visual Diagram Papers (CEED 2026 / 2024 / 2023) */}
          {visualPapers.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#111111] inline-flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4" />
                  1-Hr Official CEED Papers (With Diagrams)
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {visualPapers.map((paper) => (
                  <div
                    key={paper.id}
                    className="juice-card hover:border-[#111111] p-5 flex flex-col justify-between space-y-5 transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-[#777777]">
                        <span className="font-mono-exam font-semibold text-[#111111]">
                          {paper.duration_minutes} min • {paper.questions.length} Qs
                        </span>
                        <span>{paper.total_marks} marks</span>
                      </div>
                      <h3 className="text-lg font-medium tracking-[-0.015em] text-[#111111] leading-snug">
                        {paper.title.replace(' (Complete with Diagrams)', '')}
                      </h3>
                      <p className="text-xs text-[#666666]">
                        Official cropped PDF diagrams • {paper.sections.join(' • ')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => startCBTExam(paper)}
                      className="w-full juice-btn juice-btn-white !h-10 !text-xs"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Launch 1-Hr CBT
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Collapsible Past Archives, NIFT GAT & Attempts */}
          <section className="bg-white border border-[#dddddd] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setArchivesOpen((o) => !o)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#f7f6f4]"
            >
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-[#111111]" />
                <span className="text-sm font-medium text-[#111111]">
                  UCEED Part A, NIFT GAT, CEED Archives &amp; Past Attempts
                </span>
                <span className="text-xs text-[#777777]">
                  ({archivePapers.length} papers • {attempts.length} logged)
                </span>
              </div>
              {archivesOpen ? (
                <ChevronDown className="w-4 h-4 text-[#777777]" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#777777]" />
              )}
            </button>

            {archivesOpen && (
              <div className="p-5 border-t border-[#dddddd] space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  {(['ALL', 'UCEED', 'NIFT', 'CEED'] as const).map((ex) => {
                    const cnt =
                      ex === 'ALL'
                        ? archivePapers.length
                        : archivePapers.filter((p) => p.exam === ex).length;
                    const active = archiveExamFilter === ex;
                    return (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => setArchiveExamFilter(ex)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#111111] text-white border-[#111111]'
                            : 'bg-[#f7f6f4] text-[#666666] border-[#dddddd] hover:bg-stone-100'
                        }`}
                      >
                        {ex === 'ALL' ? 'All Archives' : `${ex} Papers`} ({cnt})
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredArchivePapers.map((paper) => (
                    <div
                      key={paper.id}
                      className="bg-[#f7f6f4] border border-[#dddddd] rounded-xl p-4 flex flex-col justify-between space-y-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-[#777777]">
                          <span className="font-semibold text-[#111111]">{paper.exam}</span>
                          <span className="font-mono-exam">
                            {paper.duration_minutes}m • {paper.questions.length} Qs
                          </span>
                        </div>
                        <h3 className="font-serif-editorial text-base font-semibold text-[#111111]">
                          {paper.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => startCBTExam(paper)}
                        className="inline-flex items-center justify-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-lg bg-[#111111] text-white hover:bg-[#222222] cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Start CBT
                      </button>
                    </div>
                  ))}
                </div>

                {attempts.length > 0 && (() => {
                  const aggTopics: Record<string, PartATopicStats> = {};
                  for (const a of attempts) {
                    if (!a.topic_breakdown) continue;
                    for (const [topic, st] of Object.entries(a.topic_breakdown)) {
                      if (!aggTopics[topic]) {
                        aggTopics[topic] = {
                          total: 0,
                          attempted: 0,
                          correct: 0,
                          wrong: 0,
                          unattempted: 0,
                          score: 0,
                          max_score: 0,
                          negative_deducted: 0,
                          marks_lost: 0,
                        };
                      }
                      const t = aggTopics[topic];
                      t.total += st.total;
                      t.attempted += st.attempted;
                      t.correct += st.correct;
                      t.wrong += st.wrong;
                      t.unattempted += st.unattempted;
                      t.score = Math.round((t.score + st.score) * 100) / 100;
                      t.max_score = Math.round((t.max_score + st.max_score) * 100) / 100;
                      t.negative_deducted = Math.round((t.negative_deducted + st.negative_deducted) * 100) / 100;
                      t.marks_lost = Math.round((t.marks_lost + st.marks_lost) * 100) / 100;
                    }
                  }
                  const aggList = Object.entries(aggTopics).sort((a, b) => b[1].marks_lost - a[1].marks_lost);

                  return (
                    <div className="space-y-4 pt-3 border-t border-[#dddddd]">
                      {aggList.length > 0 && (
                        <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-3.5 space-y-2.5">
                          <div className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                            Topic-by-Topic Marks Lost (Across Logged Attempts)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {aggList.map(([topic, st]) => {
                              const acc = st.attempted > 0 ? Math.round((st.correct / st.attempted) * 100) : 0;
                              return (
                                <div
                                  key={topic}
                                  className="bg-white border border-[#dddddd] rounded-md p-2.5 text-xs space-y-1"
                                >
                                  <div className="font-semibold text-[#111111] truncate" title={topic}>
                                    {topic}
                                  </div>
                                  <div className="flex items-center justify-between font-mono-exam text-[11px]">
                                    <span className="text-[#666666]">
                                      {st.correct}/{st.attempted} acc ({st.attempted > 0 ? `${acc}%` : '—'})
                                    </span>
                                    <span className="font-bold text-rose-700">
                                      -{st.marks_lost} lost
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#666666]">
                          <History className="w-3.5 h-3.5 text-[#111111]" />
                          <span>Past CBT Attempts</span>
                        </div>
                        <div className="divide-y divide-[#dddddd]">
                          {attempts.map((a) => {
                            const isExp = expandedAttemptId === a.id;
                            const topicEntries = a.topic_breakdown
                              ? Object.entries(a.topic_breakdown).sort((x, y) => y[1].marks_lost - x[1].marks_lost)
                              : [];
                            return (
                              <div key={a.id} className="py-2.5 space-y-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => setExpandedAttemptId(isExp ? null : a.id)}
                                  className="w-full flex flex-wrap items-center justify-between gap-4 text-left cursor-pointer"
                                >
                                  <div>
                                    <div className="font-medium text-[#111111]">{a.paper_title}</div>
                                    <div className="text-[#777777]">
                                      {a.correct_count}/{a.total_questions} correct • {a.wrong_count} wrong
                                      {topicEntries.length > 0 && ' • Click for topic breakdown'}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3 font-mono-exam">
                                    <span className="font-bold text-[#111111]">
                                      {a.score} / {a.max_score}
                                    </span>
                                    <span className="text-[#777777]">{formatDuration(a.time_spent_seconds)}</span>
                                    {papers.some((p) => p.id === a.paper_id) && (
                                      <span
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const match = papers.find((p) => p.id === a.paper_id);
                                          if (match) startCBTExam(match);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            const match = papers.find((p) => p.id === a.paper_id);
                                            if (match) startCBTExam(match);
                                          }
                                        }}
                                        className="font-sans text-[11px] font-semibold px-2 py-0.5 rounded border border-[#dddddd] bg-white hover:border-[#111111] text-[#111111] cursor-pointer"
                                      >
                                        Retake
                                      </span>
                                    )}
                                    {isExp ? (
                                      <ChevronDown className="w-3.5 h-3.5 text-[#777777]" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5 text-[#777777]" />
                                    )}
                                  </div>
                                </button>

                                {isExp && (
                                  <div className="pl-2 pr-1 pt-1">
                                    {topicEntries.length > 0 ? (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-[#f7f6f4] border border-[#dddddd] rounded-md p-2.5">
                                        {topicEntries.map(([topic, st]) => (
                                          <div key={topic} className="flex items-center justify-between gap-2 text-[11px]">
                                            <span className="text-[#111111] truncate">{topic}</span>
                                            <span className="font-mono-exam shrink-0">
                                              <span className="text-emerald-700">{st.correct}✓</span>{' '}
                                              <span className="text-rose-700">{st.wrong}✗</span>{' '}
                                              <span className="text-[#666666]">({st.score}/{st.max_score})</span>
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <div className="text-[11px] text-[#777777] bg-[#f7f6f4] border border-[#dddddd] rounded-md p-2.5">
                                        Section summary:{' '}
                                        {Object.entries(a.section_breakdown || {})
                                          .map(([sec, s]) => `${sec}: ${s.correct}✓ / ${s.wrong}✗ (${s.score}m)`)
                                          .join(' • ')}{' '}
                                        (logged before per-topic tracking was enabled)
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* TAB 2: QUESTION PREP & STUDY LAB */
        <div className="space-y-6">
          {/* Collapsible Cheat Sheets */}
          <div className="bg-white border border-[#dddddd] rounded-xl p-4 space-y-3">
            <button
              type="button"
              onClick={() => setNotesOpen((o) => !o)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#111111]">
                <Award className="w-4 h-4" />
                High-Yield Part A Formulas, Design History &amp; Shortcut Notes ({studyNotes.length} Guides)
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#777777]">
                {notesOpen ? 'Hide' : 'Expand'}
                {notesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </span>
            </button>

            {notesOpen && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {studyNotes.map((note) => (
                  <div key={note.id} className="rounded-lg border border-[#dddddd] bg-[#f7f6f4] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#111111]">{note.title}</h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-[#dddddd] text-[#111111]">
                        {note.badge}
                      </span>
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-[#444444] leading-relaxed">
                      {note.key_concepts.map((c, ci) => (
                        <li key={ci}>{c}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Dedicated Weak Areas & Unattempted Questions Prep Section */}
          {(() => {
            const scoped = allQuestions.filter((q) => {
              if (prepExam !== 'ALL' && q.exam !== prepExam) return false;
              if (prepCategory !== 'ALL' && q.category !== prepCategory) return false;
              return true;
            });
            const wrongList = scoped.filter((q) => questionProgress[q.id]?.status === 'wrong');
            const unattemptedList = scoped.filter((q) => !questionProgress[q.id]);
            const weakAndLeftCount = wrongList.length + unattemptedList.length;
            const scopeLabel =
              prepCategory !== 'ALL'
                ? prepCategory
                : prepExam !== 'ALL'
                  ? `${prepExam} All Topics`
                  : 'All Topics & Exams';

            return (
              <section className="juice-featured-grid p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#df2924]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Weak &amp; Unattempted Focus
                    </span>
                    <span className="text-[11px] font-mono-exam px-2 py-0.5 rounded bg-white border border-[#dddddd] text-[#111111]">
                      Scope: {scopeLabel}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#111111]">
                    Prep Only Wrong or Unattempted Questions
                  </h2>
                  <p className="text-xs text-[#555555]">
                    Continuous drill with instant solutions, <strong className="text-[#111111]">+ Load 10 More Qs</strong>, and an <strong className="text-[#111111]">End Session</strong> result report.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 font-mono-exam text-[11px]">
                    <span className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-900 font-semibold">
                      {wrongList.length} Wrong (Weak)
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-white border border-[#dddddd] text-[#111111] font-semibold">
                      {unattemptedList.length} Unattempted
                    </span>
                    <span className="px-2.5 py-1 rounded-md bg-[#111111] text-white font-semibold">
                      {weakAndLeftCount} Remaining to Master
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={weakAndLeftCount === 0}
                    onClick={() =>
                      startWeakOrUnattemptedDrill('weak_and_unattempted', prepCategory, prepExam)
                    }
                    className="juice-btn juice-btn-primary !h-10 !px-4 !text-xs disabled:opacity-45"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Prep Weak &amp; Unattempted ({weakAndLeftCount})
                  </button>
                  <button
                    type="button"
                    disabled={wrongList.length === 0}
                    onClick={() => startWeakOrUnattemptedDrill('wrong_only', prepCategory, prepExam)}
                    className="juice-btn juice-btn-white !h-10 !px-3.5 !text-xs disabled:opacity-45"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Wrong Only ({wrongList.length})
                  </button>
                </div>
              </section>
            );
          })()}

          {/* Category Segregation Overview Cards */}
          {categorySummaries.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[#111111] inline-flex items-center gap-1.5">
                  <Tag className="w-4 h-4" />
                  Practice Segregated by Category ({allQuestions.length} Questions • 10 Topics)
                </h2>
                {prepCategory !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setPrepCategory('ALL')}
                    className="text-[11px] font-semibold text-[#2c5d8a] hover:underline cursor-pointer"
                  >
                    Clear category filter
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {categorySummaries.map((cs) => {
                  const isSelected = prepCategory === cs.category;
                  let catCorrect = 0;
                  let catWrong = 0;
                  let catRevealed = 0;
                  for (const item of allQuestions) {
                    if (item.category !== cs.category) continue;
                    const p = questionProgress[item.id];
                    if (p?.status === 'correct') catCorrect += 1;
                    else if (p?.status === 'wrong') catWrong += 1;
                    else if (p?.status === 'revealed') catRevealed += 1;
                  }
                  const catPracticed = catCorrect + catWrong + catRevealed;
                  const catUnattempted = Math.max(0, cs.total - catPracticed);
                  const pctCorrect = cs.total > 0 ? (catCorrect / cs.total) * 100 : 0;
                  const pctWrong = cs.total > 0 ? (catWrong / cs.total) * 100 : 0;

                  return (
                    <div
                      key={cs.category}
                      className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${
                        isSelected
                          ? 'bg-[#e8f2fa] border-[#2c5d8a] shadow-xs'
                          : 'bg-white border-[#dddddd] hover:border-[#367fa9]/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setPrepCategory(isSelected ? 'ALL' : cs.category)}
                        className="text-left space-y-1.5 cursor-pointer w-full"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-[#111111] leading-snug">
                            {cs.category}
                          </span>
                          <span className="font-mono-exam text-xs font-bold px-1.5 py-0.5 rounded bg-[#111111]/10 text-[#111111] shrink-0">
                            {cs.total}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px] font-medium text-[#666666]">
                          {cs.ceed > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                              CEED {cs.ceed}
                            </span>
                          )}
                          {(cs.uceed ?? 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-900 border border-violet-200">
                              UCEED {cs.uceed}
                            </span>
                          )}
                          {cs.nift > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                              NIFT {cs.nift}
                            </span>
                          )}
                          {cs.with_diagrams > 0 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#f0f6fb] text-[#1e4d78] border border-[#c5d9ec]">
                              <ImageIcon className="w-2.5 h-2.5" />
                              {cs.with_diagrams}
                            </span>
                          )}
                        </div>

                        {/* Correct / Incorrect / Unattempted Retention Bar */}
                        <div className="pt-1 space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden flex">
                            {pctCorrect > 0 && (
                              <div className="bg-emerald-500 h-full" style={{ width: `${pctCorrect}%` }} />
                            )}
                            {pctWrong > 0 && (
                              <div className="bg-rose-500 h-full" style={{ width: `${pctWrong}%` }} />
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 text-[10px] font-mono-exam">
                            <span className="text-emerald-700 font-semibold">{catCorrect}✓</span>
                            <span className="text-rose-700 font-semibold">{catWrong}✗</span>
                            <span className="text-[#777777]">{catUnattempted} left</span>
                          </div>
                        </div>
                      </button>

                      <div className="pt-2 border-t border-[#dddddd] flex flex-wrap items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => startStudyDrill(cs.category, 0)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-md bg-[#111111] text-white hover:bg-[#222222] whitespace-nowrap cursor-pointer"
                          title="Practice continuously with step-by-step solutions and End Session result"
                        >
                          <BookOpen className="w-3 h-3" />
                          Practice Qs
                        </button>
                        {catWrong + catUnattempted > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              startWeakOrUnattemptedDrill('weak_and_unattempted', cs.category, 'ALL')
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-900 hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                            title="Drill only wrong and unattempted questions in this category"
                          >
                            Weak &amp; Left ({catWrong + catUnattempted})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startStudyDrill(cs.category, 0, true, 10)}
                          className="juice-chip text-[11px] font-semibold px-2.5 py-1 whitespace-nowrap cursor-pointer"
                          title="Strict 10 non-2027 past-paper Qs under 10 mins + detailed analysis"
                        >
                          10m Calibrate
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Bar */}
          <div className="bg-white border border-[#dddddd] rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#777777]">
              <Filter className="w-3.5 h-3.5" />
              Filter:
            </div>

            <select
              aria-label="Filter by category"
              value={prepCategory}
              onChange={(e) => setPrepCategory(e.target.value)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#dddddd] bg-white font-medium max-w-[240px]"
            >
              <option value="ALL">All Categories ({categorySummaries.length || 10})</option>
              {categorySummaries.map((cs) => (
                <option key={cs.category} value={cs.category}>
                  {cs.category} ({cs.total})
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by exam"
              value={prepExam}
              onChange={(e) => {
                setPrepExam(e.target.value as 'ALL' | 'CEED' | 'UCEED' | 'NIFT');
                setPrepSection('ALL');
              }}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#dddddd] bg-white font-medium"
            >
              <option value="ALL">All Exams (CEED, UCEED &amp; NIFT)</option>
              <option value="CEED">CEED Part A Only</option>
              <option value="UCEED">UCEED Part A Only</option>
              <option value="NIFT">NIFT GAT Only</option>
            </select>

            <select
              aria-label="Filter by section"
              value={prepSection}
              onChange={(e) => setPrepSection(e.target.value)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#dddddd] bg-white font-medium"
            >
              <option value="ALL">All Sections</option>
              {prepSections.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by question type"
              value={prepType}
              onChange={(e) => setPrepType(e.target.value)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#dddddd] bg-white font-medium"
            >
              <option value="ALL">All Types (NAT / MSQ / MCQ)</option>
              <option value="NAT">NAT (Numerical)</option>
              <option value="MSQ">MSQ (Multiple Select)</option>
              <option value="MCQ">MCQ (Single Choice)</option>
            </select>

            <select
              aria-label="Filter by progress status"
              value={prepStatusFilter}
              onChange={(e) => setPrepStatusFilter(e.target.value as 'ALL' | 'UNATTEMPTED' | 'WRONG' | 'CORRECT')}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#dddddd] bg-white font-medium"
            >
              <option value="ALL">All Progress Status</option>
              <option value="UNATTEMPTED">Unattempted Only</option>
              <option value="WRONG">Incorrect Only</option>
              <option value="CORRECT">Correct Only</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111111] bg-[#eef4fa] border border-[#bfd5ea] px-2.5 py-1.5 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={prepVisualOnly}
                onChange={(e) => setPrepVisualOnly(e.target.checked)}
                className="accent-[#2c5d8a] cursor-pointer"
              />
              <ImageIcon className="w-3.5 h-3.5" />
              With Diagrams ({visualCount})
            </label>

            <button
              type="button"
              onClick={() => setPrepSavedOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                prepSavedOnly
                  ? 'bg-[#111111] border-[#111111] text-white'
                  : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
              }`}
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              Saved Only ({savedPartAIds.size})
            </button>

            {aiGeneratedCount > 0 && (
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prepAIOnly}
                  onChange={(e) => setPrepAIOnly(e.target.checked)}
                  className="accent-emerald-700 cursor-pointer"
                />
                <Sparkles className="w-3.5 h-3.5" />
                AI-Modeled ({aiGeneratedCount})
              </label>
            )}

            <button
              type="button"
              disabled={generatingAI}
              onClick={handleGeneratePartA}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#111111] text-white hover:bg-[#222222] disabled:opacity-60 cursor-pointer"
              title="Generate 5 brand-new questions modeled on real past examples in this category"
            >
              {generatingAI ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Generating 5 Qs…
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  + Generate 5 New Qs (AI)
                </>
              )}
            </button>

            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs font-mono-exam text-[#777777]">
                {filteredPrepQuestions.length} Qs
              </span>
              <div className="inline-flex rounded-lg border border-[#dddddd] bg-[#f7f6f4] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPrepFocusMode(true)}
                  className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                    prepFocusMode ? 'bg-white text-[#111111] shadow-2xs' : 'text-[#666666]'
                  }`}
                >
                  1-by-1
                </button>
                <button
                  type="button"
                  onClick={() => setPrepFocusMode(false)}
                  className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                    !prepFocusMode ? 'bg-white text-[#111111] shadow-2xs' : 'text-[#666666]'
                  }`}
                >
                  List
                </button>
              </div>
            </div>
          </div>

          {/* 1-by-1 Focus Navigation Bar */}
          {aiError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              {aiError}
            </div>
          )}

          {prepFocusMode && filteredPrepQuestions.length > 0 && (
            <div className="flex items-center justify-between bg-white border border-[#dddddd] rounded-xl px-4 py-2.5">
              <button
                type="button"
                disabled={prepFocusIdx === 0}
                onClick={() => setPrepFocusIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#dddddd] bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <span className="font-mono-exam text-xs font-semibold text-[#111111]">
                Question {Math.min(prepFocusIdx + 1, filteredPrepQuestions.length)} of {filteredPrepQuestions.length}
              </span>
              <button
                type="button"
                disabled={prepFocusIdx >= filteredPrepQuestions.length - 1}
                onClick={() => setPrepFocusIdx((i) => Math.min(filteredPrepQuestions.length - 1, i + 1))}
                className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#111111] text-white hover:bg-[#222222] disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* List View Top Pagination Bar */}
          {!prepFocusMode && filteredPrepQuestions.length > PREP_PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#dddddd] rounded-xl px-4 py-2.5">
              <button
                type="button"
                disabled={safePrepPage <= 1}
                onClick={() => setPrepListPage((p) => Math.max(1, p - 1))}
                className="juice-btn juice-btn-white text-xs px-3 py-1.5 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <span className="font-mono-exam text-xs font-semibold text-[#111111]">
                Page {safePrepPage} of {prepTotalPages} • Showing {(safePrepPage - 1) * PREP_PAGE_SIZE + 1}–
                {Math.min(safePrepPage * PREP_PAGE_SIZE, filteredPrepQuestions.length)} of{' '}
                {filteredPrepQuestions.length}
              </span>
              <button
                type="button"
                disabled={safePrepPage >= prepTotalPages}
                onClick={() => setPrepListPage((p) => Math.min(prepTotalPages, p + 1))}
                className="juice-btn juice-btn-white text-xs px-3 py-1.5 disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Interactive Practice Cards */}
          <div className="space-y-4">
            {displayedPrepQuestions.map(({ q, idx }) => {
              const userAns = prepResponses[q.id] || '';
              const checked = Boolean(prepChecked[q.id]);
              const correct = checked && isAnswerCorrect(q, userAns);
              const isImgOptOnly = Boolean(
                q.image_url &&
                  q.options.length > 0 &&
                  q.options.every((opt) => /^[A-D]$/i.test(opt.trim()))
              );

              return (
                <div key={q.id} className="bg-white border border-[#dddddd] rounded-xl p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-exam text-xs font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                        {q.exam} {q.year}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                        {q.question_type}
                      </span>
                      {q.category && (
                        <button
                          type="button"
                          onClick={() => setPrepCategory(q.category!)}
                          className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded bg-[#eef4fa] text-[#1e4d78] border border-[#c5d9ec] hover:bg-[#dceaf6] cursor-pointer"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          {q.category}
                        </button>
                      )}
                      {q.subtopic && (
                        <span className="text-[11px] font-medium text-[#666666]">• {q.subtopic}</span>
                      )}
                      {q.is_ai_generated && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <Sparkles className="w-2.5 h-2.5" />
                          AI-Modeled
                        </span>
                      )}
                      {q.image_url && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#e8f2fa] text-[#1e4d78] border border-[#b6d3ec]">
                          <ImageIcon className="w-3 h-3" />
                          Diagram
                        </span>
                      )}
                      {questionProgress[q.id] && (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            questionProgress[q.id].status === 'correct'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : questionProgress[q.id].status === 'wrong'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-stone-100 text-stone-700 border-stone-200'
                          }`}
                        >
                          {questionProgress[q.id].status === 'correct'
                            ? '✓ Practiced (Correct)'
                            : questionProgress[q.id].status === 'wrong'
                              ? '✗ Practiced (Wrong)'
                              : '👁 Practiced'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-exam text-xs text-[#777777]">
                        +{q.marks} / -{q.negative_marks}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSavePartA(q.id)}
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer transition-colors ${
                          savedPartAIds.has(q.id)
                            ? 'bg-[#111111] border-[#111111] text-white'
                            : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
                        }`}
                      >
                        {savedPartAIds.has(q.id) ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        {savedPartAIds.has(q.id) ? 'Saved' : 'Save'}
                      </button>
                    </div>
                  </div>

                  {(!q.image_url || q.is_ai_generated || q.image_url.endsWith('.svg') || q.image_url.startsWith('data:image/svg+xml') || q.image_url.includes('/nift_')) && (
                    <QuestionPromptText
                      text={q.question_text}
                      compact
                      stemClassName="text-sm text-[#111111] whitespace-pre-line leading-relaxed font-medium"
                    />
                  )}

                  {q.image_url && (
                    <div className="relative inline-block max-w-full">
                      <img
                        src={q.image_url}
                        alt={`${q.exam} ${q.year} question diagram`}
                        loading="lazy"
                        onClick={() => openImageZoom(q.image_url!, `${q.exam} ${q.year} — #${idx + 1}`)}
                        className="max-w-full max-h-[420px] object-contain border border-[#dddddd] rounded-md cursor-zoom-in bg-white"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/65 text-white text-[10px]">
                        <ZoomIn className="w-3 h-3" />
                        Zoom
                      </span>
                    </div>
                  )}

                  {q.question_type === 'NAT' ? (
                    <div className="block">
                      <input
                        type="text"
                        value={userAns}
                        disabled={checked}
                        onChange={(e) =>
                          setPrepResponses((prev) => ({
                            ...prev,
                            [q.id]: e.target.value.replace(/[^0-9.\-]/g, ''),
                          }))
                        }
                        placeholder="Enter numerical answer..."
                        className="w-60 font-mono-exam text-sm px-3 py-2 rounded-lg border border-[#dddddd] bg-[#f7f6f4]"
                      />
                    </div>
                  ) : (
                    <div
                      className={
                        isImgOptOnly ? 'flex flex-wrap gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'
                      }
                    >
                      {q.options.map((opt, oIdx) => {
                        const letter = isImgOptOnly
                          ? opt.trim().toUpperCase() || String.fromCharCode(65 + oIdx)
                          : String.fromCharCode(65 + oIdx);
                        const isSelected =
                          q.question_type === 'MSQ'
                            ? userAns
                                .split(',')
                                .map((x) => x.trim())
                                .includes(letter)
                            : userAns === letter;
                        const officialLetters = getOfficialOptionLetters(q.correct_answer);
                        const isOfficial = officialLetters.includes(letter);

                        return (
                          <button
                            key={letter}
                            type="button"
                            disabled={checked}
                            onClick={() => {
                              if (q.question_type === 'MSQ') {
                                const cur = userAns
                                  .split(',')
                                  .map((x) => x.trim())
                                  .filter(Boolean);
                                const next = cur.includes(letter)
                                  ? cur.filter((x) => x !== letter)
                                  : [...cur, letter].sort();
                                setPrepResponses((prev) => ({ ...prev, [q.id]: next.join(',') }));
                              } else {
                                setPrepResponses((prev) => ({ ...prev, [q.id]: letter }));
                              }
                            }}
                            className={`text-left rounded-lg border text-xs flex items-start gap-2 cursor-pointer transition-colors ${
                              isImgOptOnly ? 'px-4 py-2 font-bold' : 'p-2.5'
                            } ${
                              checked && isOfficial
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                                : checked && isSelected && !isOfficial
                                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                                  : isSelected
                                    ? 'bg-[#111111]/10 border-[#111111] text-[#111111] font-medium'
                                    : 'bg-[#f7f6f4] border-[#dddddd] hover:bg-stone-100'
                            }`}
                          >
                            {isImgOptOnly ? (
                              <span>{letter}</span>
                            ) : (
                              <>
                                <span className="font-mono-exam font-bold text-[#111111]">({letter})</span>
                                <span>{stripOptionPrefix(opt)}</span>
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {!checked ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPrepChecked((prev) => ({ ...prev, [q.id]: true }));
                          const st: 'correct' | 'wrong' | 'revealed' =
                            userAns.trim().length > 0
                              ? isAnswerCorrect(q, userAns)
                                ? 'correct'
                                : 'wrong'
                              : 'revealed';
                          void recordQuestionProgress({
                            question_id: q.id,
                            category: q.category || 'General',
                            status: st,
                            last_answer: userAns,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[#111111] text-white hover:bg-[#222222] cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Check Answer &amp; View Explanation
                      </button>
                    ) : (
                      <div className="w-full rounded-lg border p-3.5 text-xs space-y-1.5 bg-[#f7f6f4] border-[#dddddd]">
                        <div className="flex items-center justify-between">
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              q.is_dropped
                                ? 'text-amber-800'
                                : correct
                                  ? 'text-emerald-700'
                                  : 'text-rose-700'
                            }`}
                          >
                            {correct ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                            {q.is_dropped
                              ? `Officially Dropped (+${q.marks} awarded to all)`
                              : correct
                                ? 'Correct!'
                                : `Incorrect (Official Key: ${q.correct_answer})`}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPrepChecked((prev) => ({ ...prev, [q.id]: false }));
                              setPrepResponses((prev) => ({ ...prev, [q.id]: '' }));
                            }}
                            className="text-[#111111] hover:underline font-medium cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                        <p className="text-[#444444] leading-relaxed">{q.explanation}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* List View Bottom Pagination Bar */}
          {!prepFocusMode && filteredPrepQuestions.length > PREP_PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#dddddd] rounded-xl px-4 py-2.5">
              <button
                type="button"
                disabled={safePrepPage <= 1}
                onClick={() => {
                  setPrepListPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="juice-btn juice-btn-white text-xs px-3 py-1.5 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <span className="font-mono-exam text-xs font-semibold text-[#111111]">
                Page {safePrepPage} of {prepTotalPages} • Showing {(safePrepPage - 1) * PREP_PAGE_SIZE + 1}–
                {Math.min(safePrepPage * PREP_PAGE_SIZE, filteredPrepQuestions.length)} of{' '}
                {filteredPrepQuestions.length}
              </span>
              <button
                type="button"
                disabled={safePrepPage >= prepTotalPages}
                onClick={() => {
                  setPrepListPage((p) => Math.min(prepTotalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="juice-btn juice-btn-white text-xs px-3 py-1.5 disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {ZoomLightbox}
    </div>
  );
};
