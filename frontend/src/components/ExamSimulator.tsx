import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Edit3,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Pause,
  PenTool,
  Play,
  Printer,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { api, formatDuration } from '../api';
import type { AppSettings, ExamPaperRecord, TaxonomyData } from '../types';
import { QuestionDisplay } from './QuestionDisplay';
import { FrostedDigitalClock } from './ui/frosted-digital-clock';
import { useActiveTimer } from '../context/ActiveTimerContext';

interface ExamSimulatorProps {
  taxonomy: TaxonomyData;
  settings: AppSettings;
  llmConnected: boolean;
  onAttemptLogged?: () => void;
  onLaunchPartACbtPaper?: (paperId: string, exam: 'CEED' | 'NIFT' | 'UCEED') => void;
}

export const ExamSimulator: React.FC<ExamSimulatorProps> = ({
  taxonomy,
  settings,
  llmConnected,
  onAttemptLogged,
  onLaunchPartACbtPaper,
}) => {
  // Paper configuration (defaults to authentic 5-hour CAT test preset)
  const [title, setTitle] = useState('');
  const [numQuestions, setNumQuestions] = useState(3);
  const [totalTime, setTotalTime] = useState(60);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard' | 'Mixed'>('Mixed');
  const [categoryDistribution, setCategoryDistribution] = useState<'balanced' | 'profile_weighted' | 'custom'>('balanced');
  const [customCategories, setCustomCategories] = useState<string[]>([
    'Problem identification',
    'Storyboard',
    'Drawing',
    'Creativity',
    'Composition',
    'Logos, Symbols & Signs',
  ]);
  const [programmeFocus, setProgrammeFocus] = useState<string[]>([]);
  const [paperStrategy, setPaperStrategy] = useState<'random' | 'prediction_oriented' | 'authentic_cat_paper'>('authentic_cat_paper');
  const [historicalRelevance, setHistoricalRelevance] = useState<'low' | 'medium' | 'high'>('high');

  const [generating, setGenerating] = useState(false);
  const [genElapsedSec, setGenElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!generating) {
      setGenElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setGenElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [generating]);

  const [papers, setPapers] = useState<ExamPaperRecord[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(true);
  const [yearCatalog, setYearCatalog] = useState<import('../types').ExamYearCatalogResponse | null>(null);
  const [selectedExam, setSelectedExam] = useState<'NIFT' | 'CEED' | 'UCEED' | 'NID'>('NIFT');
  const [selectedYear, setSelectedYear] = useState<number | 'ALL'>('ALL');
  const [openingYearPaperKey, setOpeningYearPaperKey] = useState<string | null>(null);

  // Active exam runner state
  const [activePaper, setActivePaper] = useState<ExamPaperRecord | null>(null);
  const [activeQIndex, setActiveQIndex] = useState(0);
  const [examFinished, setExamFinished] = useState(false);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [checkedSubtasks, setCheckedSubtasks] = useState<Record<string, boolean>>({});
  const [editingExamTimer, setEditingExamTimer] = useState(false);
  const [examTimerDraft, setExamTimerDraft] = useState('60');
  const {
    getTimer,
    getElapsedSeconds,
    toggleTimer,
    pauseTimer,
    finishTimer,
    resetTimer,
    seedTimerIfAbsent,
    updateTimerMeta,
  } = useActiveTimer();

  const examTimerKey = activePaper ? `exam:${activePaper.id}` : '';
  const examEntry = examTimerKey ? getTimer(examTimerKey) : undefined;
  const examRunning = examEntry?.status === 'running';
  const elapsedSeconds = examTimerKey ? getElapsedSeconds(examTimerKey) : 0;

  const loadPapers = async () => {
    setLoadingPapers(true);
    try {
      const [list, cat] = await Promise.all([
        api.listExamPapers(),
        api.getExamYearCatalog().catch(() => null),
      ]);
      setPapers(list);
      if (cat) setYearCatalog(cat);
    } catch {
      // ignore
    } finally {
      setLoadingPapers(false);
    }
  };

  useEffect(() => {
    loadPapers();
  }, []);

  const handleOpenPartBYearPaper = async (exam: 'CEED' | 'NIFT', year: number) => {
    const key = `${exam}-${year}`;
    setOpeningYearPaperKey(key);
    setError(null);
    try {
      const paper = await api.openYearExamPaper(exam, year);
      await loadPapers();
      openPaper(paper);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not open ${exam} ${year} paper.`);
    } finally {
      setOpeningYearPaperKey(null);
    }
  };

  // Keep active question label synchronized in background sidebar clock
  useEffect(() => {
    if (!activePaper || !examTimerKey) return;
    updateTimerMeta(examTimerKey, {
      label: `Q${activeQIndex + 1}/${activePaper.questions.length} • ${activePaper.total_time_minutes}M`,
      totalSeconds: activePaper.total_time_minutes * 60,
    });
  }, [activePaper, activeQIndex, examTimerKey, updateTimerMeta]);

  const applyPreset = (qCount: number, mins: number) => {
    setNumQuestions(qCount);
    setTotalTime(mins);
  };

  const toggleCustomCat = (cat: string) => {
    setCustomCategories((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat]
    );
  };

  const handleGeneratePaper = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      const paper = await api.generateExamPaper({
        title: title.trim() || undefined,
        num_questions: numQuestions,
        total_time_minutes: totalTime,
        difficulty,
        category_distribution: categoryDistribution,
        custom_categories: categoryDistribution === 'custom' ? customCategories : [],
        programme_focus: programmeFocus,
        active_profiles: programmeFocus.length > 0 ? settings.active_profiles : ['general_nid_mdes'],
        paper_strategy: paperStrategy,
        historical_relevance: historicalRelevance,
      });
      await loadPapers();
      openPaper(paper);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate mock examination paper.');
    } finally {
      setGenerating(false);
    }
  };

  const openPaper = (paper: ExamPaperRecord) => {
    setActivePaper(paper);
    setActiveQIndex(0);
    setExamFinished(paper.status === 'completed');
    setCheckedSubtasks({});
    setEditingExamTimer(false);
    setExamTimerDraft(String(paper.total_time_minutes));
    seedTimerIfAbsent(`exam:${paper.id}`, {
      label: `Q1/${paper.questions.length} • ${paper.total_time_minutes}M`,
      totalSeconds: paper.total_time_minutes * 60,
      initialElapsedSeconds: paper.elapsed_seconds || 0,
      status: paper.status === 'completed' ? 'done' : paper.elapsed_seconds > 0 ? 'paused' : 'off',
      tabSection: 'simulator',
    });
  };

  const handleStartOrPause = async () => {
    if (!activePaper) return;
    const key = `exam:${activePaper.id}`;
    const currentElapsed = getElapsedSeconds(key);
    toggleTimer(key, {
      label: `Q${activeQIndex + 1}/${activePaper.questions.length} • ${activePaper.total_time_minutes}M`,
      totalSeconds: activePaper.total_time_minutes * 60,
      initialElapsedSeconds: activePaper.elapsed_seconds || 0,
      tabSection: 'simulator',
    });
    try {
      const updated = await api.updateExamPaperState(activePaper.id, {
        status: 'in_progress',
        elapsed_seconds: currentElapsed,
      });
      setActivePaper(updated);
    } catch {
      // non-fatal
    }
  };

  const handleFinishExam = async () => {
    if (!activePaper) return;
    const key = `exam:${activePaper.id}`;
    const finalElapsed = getElapsedSeconds(key);
    finishTimer(key);
    setSubmittingExam(true);
    try {
      const updated = await api.updateExamPaperState(activePaper.id, {
        status: 'completed',
        elapsed_seconds: finalElapsed,
      });
      setActivePaper(updated);
      setExamFinished(true);
      // Record attempts for all questions in this paper
      const perQuestionSeconds = Math.round(finalElapsed / Math.max(1, activePaper.questions.length));
      for (const q of activePaper.questions) {
        await api.createAttempt({
          question_id: q.id,
          question_title: q.title,
          category: q.category,
          programme_tags: q.programme_tags,
          exam_paper_id: activePaper.id,
          time_allocated_minutes: q.time_minutes,
          time_spent_seconds: perQuestionSeconds,
          self_difficulty: 'Medium',
          status: 'completed',
          notes: `Completed as part of mock paper: ${activePaper.title}`,
          rubric_revealed: true,
        });
      }
      await loadPapers();
      onAttemptLogged?.();
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleDeletePaper = async (id: string) => {
    await api.deleteExamPaper(id);
    if (activePaper?.id === id) setActivePaper(null);
    loadPapers();
  };

  const toggleSubtaskCheck = (subtaskId: string) => {
    setCheckedSubtasks((prev) => ({
      ...prev,
      [subtaskId]: !prev[subtaskId],
    }));
  };

  // ============================================================================
  // Active Mock Paper Runner View
  // ============================================================================
  if (activePaper) {
    const totalAllocated = activePaper.total_time_minutes * 60;
    const remaining = Math.max(0, totalAllocated - elapsedSeconds);
    const isOvertime = elapsedSeconds > totalAllocated;
    const currentQ = activePaper.questions[activeQIndex];
    const totalPaperMarks = activePaper.questions.reduce((sum, q) => sum + (q.total_marks || 0), 0);

    return (
      <div className="space-y-6">
        {/* Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => {
              if (activePaper) {
                const key = `exam:${activePaper.id}`;
                const cur = getElapsedSeconds(key);
                pauseTimer(key);
                api.updateExamPaperState(activePaper.id, { elapsed_seconds: cur }).catch(() => {});
              }
              setActivePaper(null);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111111] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Mock Test
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-1.5 rounded-lg border border-[#dddddd] bg-white text-[#444444] hover:bg-stone-50 cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Full Paper (All Questions)
            </button>
          </div>
        </div>

        {/* Sticky Exam Control Header */}
        <div className="bg-white border border-[#dddddd] rounded-xl p-5 shadow-xs space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#111111]/10 text-[#111111]">
                  Authentic CAT / DAT Format
                </span>
                <span className="text-xs text-[#777777]">
                  {activePaper.questions.length} Questions • {totalPaperMarks} Marks Total
                </span>
              </div>
              <h1 className="font-serif-editorial text-2xl font-medium text-[#111111] mt-1">
                {activePaper.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Frosted Digital Clock Countdown */}
              <FrostedDigitalClock
                width={215}
                compact
                backgroundColor="transparent"
                frost={0.7}
                showFrostControl={false}
                showFocus={false}
                shadow={false}
                externalRemainingSeconds={isOvertime ? elapsedSeconds - totalAllocated : remaining}
                externalTotalSeconds={totalAllocated}
                externalFocusState={
                  examFinished ? 'done' : examRunning ? 'running' : elapsedSeconds > 0 ? 'paused' : 'off'
                }
                externalLabel={`EXAM • ${activePaper.total_time_minutes}M`}
                isOvertime={isOvertime}
                onClockClick={examFinished ? undefined : handleStartOrPause}
              />

              {!examFinished &&
                (editingExamTimer ? (
                  <span className="inline-flex items-center gap-1 bg-white border border-[#111111] rounded-lg px-2 py-1.5 shadow-xs">
                    <Clock className="w-3.5 h-3.5 text-[#df2924]" />
                    <input
                      type="number"
                      min={1}
                      max={300}
                      autoFocus
                      aria-label="Set mock exam timer in minutes"
                      value={examTimerDraft}
                      onChange={(e) => setExamTimerDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const nextM = Math.max(
                            1,
                            Math.min(300, Math.round(Number(examTimerDraft) || activePaper.total_time_minutes))
                          );
                          setActivePaper({ ...activePaper, total_time_minutes: nextM });
                          updateTimerMeta(`exam:${activePaper.id}`, {
                            label: `Q${activeQIndex + 1}/${activePaper.questions.length} • ${nextM}M`,
                            totalSeconds: nextM * 60,
                          });
                          setEditingExamTimer(false);
                        } else if (e.key === 'Escape') {
                          setEditingExamTimer(false);
                        }
                      }}
                      className="w-12 h-5 font-mono-exam text-xs font-bold text-center bg-transparent focus:outline-none"
                    />
                    <span className="font-mono-exam text-[11px] text-[#666666]">min</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextM = Math.max(
                          1,
                          Math.min(300, Math.round(Number(examTimerDraft) || activePaper.total_time_minutes))
                        );
                        setActivePaper({ ...activePaper, total_time_minutes: nextM });
                        updateTimerMeta(`exam:${activePaper.id}`, {
                          label: `Q${activeQIndex + 1}/${activePaper.questions.length} • ${nextM}M`,
                          totalSeconds: nextM * 60,
                        });
                        setEditingExamTimer(false);
                      }}
                      aria-label="Apply mock exam timer"
                      className="w-5 h-5 rounded bg-[#2f6e49] text-white inline-flex items-center justify-center cursor-pointer"
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingExamTimer(false)}
                      aria-label="Cancel mock exam timer edit"
                      className="w-5 h-5 rounded text-[#666666] hover:text-[#111111] inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setExamTimerDraft(String(activePaper.total_time_minutes));
                      setEditingExamTimer(true);
                    }}
                    title="Edit exam timer duration"
                    aria-label={`Edit exam timer (${activePaper.total_time_minutes} minutes)`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-dashed border-[#cccccc] bg-[#faf9f7] hover:bg-white hover:border-[#111111] font-mono-exam text-xs font-semibold text-[#333333] hover:text-[#111111] cursor-pointer transition-colors"
                  >
                    <Edit3 className="w-3 h-3 text-[#777777]" />
                    <span>{activePaper.total_time_minutes} min</span>
                  </button>
                ))}

              {!examFinished ? (
                <>
                  <button
                    type="button"
                    onClick={handleStartOrPause}
                    className={`inline-flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg cursor-pointer transition-colors shadow-xs ${
                      examRunning
                        ? 'bg-amber-600 text-white hover:bg-amber-700'
                        : 'bg-[#111111] text-white hover:bg-[#222222]'
                    }`}
                  >
                    {examRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {examRunning ? 'Pause Exam' : elapsedSeconds > 0 ? 'Resume Exam' : 'Start Exam'}
                  </button>
                  <button
                    type="button"
                    onClick={handleFinishExam}
                    disabled={submittingExam}
                    className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg border border-emerald-700 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 cursor-pointer disabled:opacity-50 transition-colors shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submittingExam ? 'Saving Attempt...' : 'Finish & Reveal Rubrics'}
                  </button>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 shadow-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Attempt Logged • Rubrics Unlocked
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const key = `exam:${activePaper.id}`;
                      const totalSec = activePaper.total_time_minutes * 60;
                      resetTimer(key, totalSec);
                      setActiveQIndex(0);
                      setExamFinished(false);
                      setCheckedSubtasks({});
                      setActivePaper({ ...activePaper, status: 'not_started', elapsed_seconds: 0 });
                      api.updateExamPaperState(activePaper.id, { status: 'not_started', elapsed_seconds: 0 }).catch(() => {});
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-lg bg-[#111111] text-white hover:bg-[#222222] cursor-pointer shadow-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retake Mock
                  </button>
                </div>
              )}
            </div>
          </div>

          {examFinished && (
            <div className="rounded-xl bg-[#f7f6f4] border border-[#dddddd] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-[#777777]">Attempt Status</div>
                <div className="font-bold text-emerald-800 mt-0.5">Completed &amp; Saved</div>
              </div>
              <div>
                <div className="text-[#777777]">Questions Attempted</div>
                <div className="font-mono-exam font-bold text-[#111111] mt-0.5">
                  {activePaper.questions.length} Qs
                </div>
              </div>
              <div>
                <div className="text-[#777777]">Total Paper Marks</div>
                <div className="font-mono-exam font-bold text-[#111111] mt-0.5">
                  {totalPaperMarks} marks
                </div>
              </div>
              <div>
                <div className="text-[#777777]">Time Spent</div>
                <div className="font-mono-exam font-bold text-[#111111] mt-0.5">
                  {formatDuration(elapsedSeconds)}
                </div>
              </div>
            </div>
          )}

          {activePaper.warnings.length > 0 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{activePaper.warnings.join(' ')}</span>
            </div>
          )}

          {/* Question Stepper Strip */}
          <div className="pt-2 border-t border-[#dddddd]">
            <div className="flex items-center justify-between text-xs text-[#777777] mb-2 font-medium">
              <span>Paper Questions Navigation</span>
              <span>
                Active: Question {activeQIndex + 1} of {activePaper.questions.length} (
                {currentQ?.time_minutes || 0} min suggested • {currentQ?.total_marks || 0} marks)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {activePaper.questions.map((q, idx) => {
                const isActive = idx === activeQIndex;
                const isAllSubtasksChecked = q.subquestions.every(
                  (_, sIdx) => checkedSubtasks[`${q.id}_${sIdx}`]
                );

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveQIndex(idx)}
                    className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer relative ${
                      isActive
                        ? 'bg-[#111111] text-white border-[#111111] shadow-sm ring-2 ring-[#111111]/20'
                        : isAllSubtasksChecked
                          ? 'bg-emerald-50/60 text-[#111111] border-emerald-300 hover:bg-emerald-50'
                          : 'bg-[#f7f6f4] text-[#111111] border-[#dddddd] hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="font-mono-exam text-xs font-bold">Q{idx + 1}</span>
                      <span
                        className={`text-[10px] font-mono-exam font-semibold px-1 py-0.2 rounded ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-stone-200/80 text-[#666666]'
                        }`}
                      >
                        {q.total_marks}m
                      </span>
                    </div>
                    <div
                      className={`text-[11px] truncate font-medium ${
                        isActive ? 'text-sky-100' : 'text-[#666666]'
                      }`}
                      title={q.title}
                    >
                      {q.title}
                    </div>
                    <div
                      className={`text-[10px] ${
                        isActive ? 'text-sky-200' : 'text-[#777777]'
                      }`}
                    >
                      {q.time_minutes}m allocated
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Current Question Runner View */}
        {currentQ && (
          <div className="space-y-4 no-print">
            {/* Question Display Component */}
            <QuestionDisplay
              question={currentQ}
              questionNumber={activeQIndex + 1}
              totalInBatch={activePaper.questions.length}
              examMode
              externalRubricUnlocked={examFinished}
              externalElapsedSeconds={elapsedSeconds}
              onSaveToggle={(updated) => {
                setActivePaper((prev) =>
                  prev
                    ? {
                        ...prev,
                        questions: prev.questions.map((item) =>
                          item.id === updated.id ? updated : item
                        ),
                      }
                    : prev
                );
              }}
            />

            {/* Question Navigation Stepper Footer */}
            <div className="bg-white border border-[#dddddd] rounded-xl p-4 flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={activeQIndex === 0}
                onClick={() => setActiveQIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg border border-[#dddddd] text-[#111111] hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous Question (Q{activeQIndex})
              </button>

              <span className="text-xs font-medium text-[#777777]">
                Question {activeQIndex + 1} of {activePaper.questions.length}
              </span>

              <button
                type="button"
                disabled={activeQIndex >= activePaper.questions.length - 1}
                onClick={() => setActiveQIndex((i) => Math.min(activePaper.questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-[#111111] text-white hover:bg-[#222222] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next Question (Q{activeQIndex + 2})
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* Printable Examination Paper View (Hidden on screen, Active in Print) */}
        {/* ==================================================================== */}
        <div className="hidden print:block text-black bg-white space-y-6 p-4">
          <div className="border-b-2 border-black pb-4 text-center space-y-1">
            <h1 className="text-xl font-bold uppercase tracking-wider">
              NATIONAL INSTITUTE OF DESIGN / CEED — CREATIVE ABILITY TEST (CAT)
            </h1>
            <h2 className="text-lg font-semibold">{activePaper.title}</h2>
            <div className="flex justify-between text-xs font-mono pt-2">
              <span>Total Questions: {activePaper.questions.length}</span>
              <span>Total Duration: {activePaper.total_time_minutes} Minutes ({activePaper.total_time_minutes / 60} Hours)</span>
              <span>Maximum Marks: {totalPaperMarks}</span>
            </div>
          </div>

          <div className="text-xs border border-black p-3 space-y-1 bg-stone-50">
            <p className="font-bold uppercase tracking-wider">Instructions to Candidates:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              <li>Read each question carefully before beginning your drawings.</li>
              <li>Maintain clarity, proportions, perspective convergence, and functional ergonomics in all sketches.</li>
              <li>Write legible, concise English annotations and leader lines where requested.</li>
              <li>Strictly adhere to the allocated time for each question.</li>
            </ul>
          </div>

          <div className="space-y-8 divide-y divide-black pt-4">
            {activePaper.questions.map((q, idx) => (
              <div key={q.id} className="pt-6 space-y-3 page-break-inside-avoid">
                <div className="flex justify-between items-baseline border-b border-stone-400 pb-1">
                  <h3 className="text-base font-bold">
                    Question {idx + 1}: {q.title}
                  </h3>
                  <span className="font-mono font-bold text-sm">
                    [{q.total_marks} Marks • {q.time_minutes} min]
                  </span>
                </div>

                <div className="space-y-2 text-sm leading-relaxed">
                  <p>
                    <span className="font-semibold">Context / Scenario: </span>
                    {q.scenario}
                  </p>

                  <div className="space-y-2 pt-2">
                    <p className="font-semibold">Tasks & Questions:</p>
                    {q.subquestions.map((sq) => (
                      <div key={sq.label} className="pl-4 flex items-start justify-between gap-4">
                        <p>
                          <span className="font-bold">({sq.label}) </span>
                          {sq.instruction}
                        </p>
                        <span className="font-mono font-semibold shrink-0">[{sq.marks} marks]</span>
                      </div>
                    ))}
                  </div>

                  {q.constraints.length > 0 && (
                    <div className="pt-2 text-xs">
                      <span className="font-semibold">Specific Constraints: </span>
                      {q.constraints.join(' • ')}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // Mock Test Dashboard View (Exam & Year Paper Selector + Quick & Custom Mocks)
  // ============================================================================
  const oneHourPapers = papers.filter((p) => p.total_time_minutes <= 60);
  const fullPapers = papers.filter((p) => p.total_time_minutes > 60);
  const activeExamMeta = yearCatalog?.exams.find((e) => e.id === selectedExam);
  const availableYears = activeExamMeta?.years || [];
  const filteredPartAYears = (yearCatalog?.part_a_year_papers || []).filter(
    (p) => p.exam === selectedExam && (selectedYear === 'ALL' || p.year === selectedYear)
  );
  const filteredPartBYears = (yearCatalog?.part_b_year_papers || []).filter(
    (p) => p.exam === selectedExam && (selectedYear === 'ALL' || p.year === selectedYear)
  );

  const handleQuick1HrGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const paper = await api.generateExamPaper({
        num_questions: 3,
        total_time_minutes: 60,
        difficulty: 'Mixed',
        category_distribution: 'balanced',
        custom_categories: [],
        programme_focus: [],
        active_profiles: ['general_nid_mdes'],
        paper_strategy: 'authentic_cat_paper',
        historical_relevance: 'high',
      });
      await loadPapers();
      openPaper(paper);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate mock test paper.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <header className="border-b border-[#dddddd] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-editorial text-3xl font-medium text-[#111111]">
            Mock Test
          </h1>
          <p className="text-sm text-[#666666] mt-1">
            Choose the exam you are appearing and pick a past year paper or timed mock simulation — all attempts reflect in Insights.
          </p>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={handleQuick1HrGenerate}
          className="juice-btn juice-btn-primary !h-10 !px-4 !text-xs"
        >
          {generating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Drafting Mock Test… {genElapsedSec}s
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              New Quick Mock (AI)
            </>
          )}
        </button>
      </header>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Exam & Year Question Paper Picker */}
      <section className="juice-card p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Step 1: Select Exam Appearing */}
          <div className="md:col-span-7 space-y-2">
            <label className="text-xs font-bold uppercase tracking-[0.1em] text-[#111111] block">
              1. Which Exam Are You Appearing?
            </label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'NIFT', label: 'NIFT (GAT + CAT)' },
                  { id: 'CEED', label: 'CEED (Part A + Part B)' },
                  { id: 'UCEED', label: 'UCEED (Part A CBT)' },
                  { id: 'NID', label: 'NID DAT / CAT' },
                ] as const
              ).map((ex) => {
                const active = selectedExam === ex.id;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      setSelectedExam(ex.id);
                      setSelectedYear('ALL');
                    }}
                    className={`juice-chip !px-3.5 !py-2 text-xs font-semibold ${active ? 'active' : ''}`}
                  >
                    {ex.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Select Question Paper Year */}
          <div className="md:col-span-5 space-y-2">
            <label htmlFor="mock-year-select" className="text-xs font-bold uppercase tracking-[0.1em] text-[#111111] block">
              2. Which Year Question Paper?
            </label>
            {selectedExam === 'NID' ? (
              <div className="h-10 px-3 rounded-[10px] border border-[#dddddd] bg-[#faf9f7] flex items-center text-xs text-[#666666]">
                Curated NID / CAT 1-Hr, 3-Hr &amp; 5-Hr Papers
              </div>
            ) : (
              <select
                id="mock-year-select"
                value={String(selectedYear)}
                onChange={(e) =>
                  setSelectedYear(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
                className="w-full h-10 px-3 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white text-xs font-semibold text-[#111111]"
              >
                <option value="ALL">All Available Years ({availableYears.length})</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {selectedExam} {yr} Question Paper
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Year Filter Pills */}
        {selectedExam !== 'NID' && availableYears.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setSelectedYear('ALL')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono-exam font-semibold border cursor-pointer ${
                selectedYear === 'ALL'
                  ? 'bg-[#111111] text-white border-[#111111]'
                  : 'bg-[#faf9f7] text-[#555555] border-[#dddddd] hover:border-[#111111]'
              }`}
            >
              All Years
            </button>
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono-exam font-semibold border cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-[#111111] text-white border-[#111111]'
                    : 'bg-[#faf9f7] text-[#555555] border-[#dddddd] hover:border-[#111111]'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        )}

        {/* Matching Question Papers Grid */}
        {selectedExam === 'NID' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {papers.map((paper) => (
              <div
                key={paper.id}
                className="bg-[#faf9f7] border border-[#dddddd] hover:border-[#111111] rounded-xl p-5 flex flex-col justify-between gap-4 transition-all"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#777777]">
                    <span className="font-mono-exam font-semibold text-[#111111]">
                      {paper.total_time_minutes} min • {paper.questions.length} Qs
                    </span>
                    <span className="capitalize">{paper.status.replace('_', ' ')}</span>
                  </div>
                  <h3 className="text-base font-bold text-[#111111]">{paper.title}</h3>
                  <p className="text-xs text-[#666666] line-clamp-2">
                    {paper.questions.map((q) => q.category).join(' • ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openPaper(paper)}
                  className="juice-btn juice-btn-primary !h-9 !text-xs w-full"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start NID CAT Mock Test
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-5 pt-2">
            {filteredPartAYears.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                  {selectedExam} Part A / GAT Official CBT Papers ({filteredPartAYears.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredPartAYears.map((p) => (
                    <div
                      key={p.paper_id}
                      className="bg-[#faf9f7] border border-[#dddddd] hover:border-[#111111] rounded-xl p-4 flex flex-col justify-between gap-3 transition-all"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono-exam">
                          <span className="px-2 py-0.5 rounded bg-[#111111] text-white font-bold">
                            {p.exam} {p.year} • Part A / GAT
                          </span>
                          <span className="text-[#555555]">
                            {p.duration_minutes}m • {p.question_count} Qs
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-[#111111] pt-1">{p.title}</h3>
                        <p className="text-[11px] text-[#666666]">
                          {p.total_marks} marks{p.has_diagrams ? ' • Official Diagrams' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onLaunchPartACbtPaper?.(p.paper_id, p.exam)}
                        className="juice-btn juice-btn-primary !h-9 !text-xs w-full"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Start {p.exam} {p.year} CBT
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filteredPartBYears.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#666666]">
                  {selectedExam} Part B / CAT Official Sketch Papers ({filteredPartBYears.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredPartBYears.map((pb) => {
                    const key = `${pb.exam}-${pb.year}`;
                    const opening = openingYearPaperKey === key;
                    return (
                      <div
                        key={key}
                        className="bg-white border border-[#dddddd] hover:border-[#111111] rounded-xl p-4 flex flex-col justify-between gap-3 transition-all"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono-exam">
                            <span className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-[#df2924] font-bold">
                              {pb.exam} {pb.year} • {pb.exam === 'CEED' ? 'Part B' : 'CAT'}
                            </span>
                            <span className="text-[#555555]">
                              {pb.duration_minutes}m • {pb.question_count} Qs
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-[#111111] pt-1">{pb.title}</h3>
                          <p className="text-[11px] text-[#666666] line-clamp-1">
                            {pb.total_marks} marks • {pb.categories.join(' • ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={opening}
                          onClick={() => handleOpenPartBYearPaper(pb.exam, pb.year)}
                          className="juice-btn juice-btn-white !h-9 !text-xs w-full"
                        >
                          {opening ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          Start {pb.exam} {pb.year} Drawing Paper
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Quick Mock Tests */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#777777]">
          Quick Focused Mock Tests
        </h2>
        {loadingPapers ? (
          <div className="py-10 text-center text-xs text-[#777777]">Loading mock papers...</div>
        ) : oneHourPapers.length === 0 ? (
          <div className="bg-white border border-[#dddddd] rounded-xl p-8 text-center text-sm text-[#666666]">
            Click &ldquo;New Quick Mock (AI)&rdquo; above to draft a focused 60-minute drawing mock test.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {oneHourPapers.map((paper) => (
              <div
                key={paper.id}
                className="bg-white border border-[#dddddd] hover:border-[#111111]/50 rounded-xl p-6 flex flex-col justify-between space-y-5 shadow-xs transition-all"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#777777]">
                    <span className="font-mono-exam font-semibold text-[#111111]">
                      {paper.total_time_minutes} min • {paper.questions.length} Qs
                    </span>
                    <span className="capitalize">{paper.status.replace('_', ' ')}</span>
                  </div>
                  <h3 className="font-serif-editorial text-xl font-medium text-[#111111]">
                    {paper.title}
                  </h3>
                  <p className="text-xs text-[#666666] line-clamp-2">
                    {paper.questions.map((q) => q.category).join(' • ')}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#dddddd]">
                  <button
                    type="button"
                    onClick={() => openPaper(paper)}
                    className="juice-btn juice-btn-white !h-10 !px-4 !text-xs"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start Mock Test
                  </button>
                  {paper.id !== 'cat-1hr-mini-mock-001' && paper.id !== 'cat-1hr-mini-mock-002' && (
                    <button
                      type="button"
                      onClick={() => handleDeletePaper(paper.id)}
                      className="p-1.5 rounded text-[#777777] hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                      title="Delete paper"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Collapsible Full-Length 3h/5h Exams & Custom Generator */}
      <section className="bg-white border border-[#dddddd] rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#f7f6f4]"
        >
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-[#111111]" />
            <span className="text-sm font-medium text-[#111111]">
              Full 3-Hr / 5-Hr Papers &amp; Custom Generator
            </span>
            <span className="text-xs text-[#777777]">
              ({fullPapers.length} full-length papers)
            </span>
          </div>
          {advancedOpen ? (
            <ChevronDown className="w-4 h-4 text-[#777777]" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#777777]" />
          )}
        </button>

        {advancedOpen && (
          <div className="p-5 sm:p-6 border-t border-[#dddddd] grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Custom Paper Builder Form */}
            <form
              onSubmit={handleGeneratePaper}
              className="xl:col-span-6 bg-[#f7f6f4] border border-[#dddddd] rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif-editorial text-lg font-medium text-[#111111]">
                  Custom Mock Generator
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNumQuestions(3);
                      setTotalTime(60);
                    }}
                    className={`text-[11px] px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                      numQuestions === 3 && totalTime === 60
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-white border-[#dddddd] text-[#444444]'
                    }`}
                  >
                    1h (3Q)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNumQuestions(6);
                      setTotalTime(180);
                    }}
                    className={`text-[11px] px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                      numQuestions === 6 && totalTime === 180
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-white border-[#dddddd] text-[#444444]'
                    }`}
                  >
                    3h (6Q)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNumQuestions(8);
                      setTotalTime(300);
                    }}
                    className={`text-[11px] px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                      numQuestions === 8 && totalTime === 300
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-white border-[#dddddd] text-[#444444]'
                    }`}
                  >
                    5h (8Q)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-[#dddddd] bg-white px-3 py-2">
                  <div className="text-[10px] text-[#777777]">Questions</div>
                  <div className="font-mono-exam text-sm font-semibold">{numQuestions}</div>
                </div>
                <div className="rounded-lg border border-[#dddddd] bg-white px-3 py-2">
                  <div className="text-[10px] text-[#777777]">Total Time</div>
                  <div className="font-mono-exam text-sm font-semibold">{totalTime} min</div>
                </div>
                <div className="rounded-lg border border-[#dddddd] bg-white px-3 py-2">
                  <div className="text-[10px] text-[#777777]">Difficulty</div>
                  <div className="text-sm font-semibold">Mixed</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#444444] mb-1">Paper Strategy</label>
                  <select
                    value={paperStrategy}
                    onChange={(e) =>
                      setPaperStrategy(e.target.value as 'random' | 'prediction_oriented' | 'authentic_cat_paper')
                    }
                    className="w-full text-xs px-3 py-2 rounded-lg border border-[#dddddd] bg-white"
                  >
                    <option value="authentic_cat_paper">Authentic CAT / NID Pattern</option>
                    <option value="prediction_oriented">Prediction Oriented</option>
                    <option value="random">Random &amp; Diverse</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#444444] mb-1">Historical Relevance</label>
                  <select
                    value={historicalRelevance}
                    onChange={(e) => setHistoricalRelevance(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-[#dddddd] bg-white"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={generating}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#111111] text-white text-xs font-semibold hover:bg-[#222222] disabled:opacity-60 cursor-pointer"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Assembling… {genElapsedSec}s
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5" />
                    Generate {numQuestions}-Question Paper ({totalTime}m)
                  </>
                )}
              </button>
            </form>

            {/* Full-Length Saved Papers List */}
            <div className="xl:col-span-6 space-y-3">
              <h3 className="font-serif-editorial text-lg font-medium text-[#111111]">
                3-Hour &amp; 5-Hour Archive
              </h3>
              <div className="divide-y divide-[#dddddd] max-h-[420px] overflow-y-auto pr-1">
                {fullPapers.map((paper) => {
                  const is5hr = paper.id === 'cat-5hr-official-exam-001';
                  const is3hr = paper.id === 'cat-3hr-official-exam-002';
                  const is3hrDiverse = paper.id === 'cat-3hr-diverse-exam-003';
                  return (
                    <div key={paper.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openPaper(paper)}
                          className="text-left text-xs font-semibold text-[#111111] hover:text-[#111111] cursor-pointer truncate block max-w-full"
                        >
                          {paper.title}
                        </button>
                        <div className="text-[11px] text-[#777777] mt-0.5">
                          {paper.questions.length} Qs • {paper.total_time_minutes} min • {paper.status.replace('_', ' ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openPaper(paper)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#dddddd] text-[#111111] bg-white hover:bg-[#111111]/5 cursor-pointer"
                        >
                          Open
                        </button>
                        {!is5hr && !is3hr && !is3hrDiverse && (
                          <button
                            type="button"
                            onClick={() => handleDeletePaper(paper.id)}
                            className="p-1.5 rounded text-[#777777] hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="Delete paper"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
