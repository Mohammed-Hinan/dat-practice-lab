import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  HelpCircle,
  Layers,
  Loader2,
  Pause,
  PenTool,
  Play,
  Printer,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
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
}

export const ExamSimulator: React.FC<ExamSimulatorProps> = ({
  taxonomy,
  settings,
  llmConnected,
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

  // Active exam runner state
  const [activePaper, setActivePaper] = useState<ExamPaperRecord | null>(null);
  const [activeQIndex, setActiveQIndex] = useState(0);
  const [examFinished, setExamFinished] = useState(false);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [checkedSubtasks, setCheckedSubtasks] = useState<Record<string, boolean>>({});
  const {
    getTimer,
    getElapsedSeconds,
    toggleTimer,
    pauseTimer,
    finishTimer,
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
      const list = await api.listExamPapers();
      setPapers(list);
    } catch {
      // ignore
    } finally {
      setLoadingPapers(false);
    }
  };

  useEffect(() => {
    loadPapers();
  }, []);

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
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A5F] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Exam Simulator
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-1.5 rounded-lg border border-[#D8D4CB] bg-white text-[#44403C] hover:bg-stone-50 cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Full Paper (All Questions)
            </button>
          </div>
        </div>

        {/* Sticky Exam Control Header */}
        <div className="bg-white border border-[#E4E1DA] rounded-xl p-5 shadow-xs space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#1E3A5F]/10 text-[#1E3A5F]">
                  Authentic CAT / DAT Format
                </span>
                <span className="text-xs text-[#78716C]">
                  {activePaper.questions.length} Questions • {totalPaperMarks} Marks Total
                </span>
              </div>
              <h1 className="font-serif-editorial text-2xl font-medium text-[#18181B] mt-1">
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

              {!examFinished ? (
                <>
                  <button
                    type="button"
                    onClick={handleStartOrPause}
                    className={`inline-flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg cursor-pointer transition-colors shadow-xs ${
                      examRunning
                        ? 'bg-amber-600 text-white hover:bg-amber-700'
                        : 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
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
                <span className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 shadow-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Examination Completed • Rubrics Unlocked
                </span>
              )}
            </div>
          </div>

          {activePaper.warnings.length > 0 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{activePaper.warnings.join(' ')}</span>
            </div>
          )}

          {/* Question Stepper Strip */}
          <div className="pt-2 border-t border-[#E4E1DA]">
            <div className="flex items-center justify-between text-xs text-[#78716C] mb-2 font-medium">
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
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] shadow-sm ring-2 ring-[#1E3A5F]/20'
                        : isAllSubtasksChecked
                          ? 'bg-emerald-50/60 text-[#18181B] border-emerald-300 hover:bg-emerald-50'
                          : 'bg-[#FAF9F6] text-[#27272A] border-[#E4E1DA] hover:bg-stone-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="font-mono-exam text-xs font-bold">Q{idx + 1}</span>
                      <span
                        className={`text-[10px] font-mono-exam font-semibold px-1 py-0.2 rounded ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-stone-200/80 text-[#57534E]'
                        }`}
                      >
                        {q.total_marks}m
                      </span>
                    </div>
                    <div
                      className={`text-[11px] truncate font-medium ${
                        isActive ? 'text-sky-100' : 'text-[#57534E]'
                      }`}
                      title={q.title}
                    >
                      {q.title}
                    </div>
                    <div
                      className={`text-[10px] ${
                        isActive ? 'text-sky-200' : 'text-[#78716C]'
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
            />

            {/* Question Navigation Stepper Footer */}
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-4 flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={activeQIndex === 0}
                onClick={() => setActiveQIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg border border-[#D8D4CB] text-[#18181B] hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                Previous Question (Q{activeQIndex})
              </button>

              <span className="text-xs font-medium text-[#78716C]">
                Question {activeQIndex + 1} of {activePaper.questions.length}
              </span>

              <button
                type="button"
                disabled={activeQIndex >= activePaper.questions.length - 1}
                onClick={() => setActiveQIndex((i) => Math.min(activePaper.questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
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
  // Exam Simulator Dashboard View (1-Hr Mocks First + Collapsible 3h/5h)
  // ============================================================================
  const oneHourPapers = papers.filter((p) => p.total_time_minutes <= 60);
  const fullPapers = papers.filter((p) => p.total_time_minutes > 60);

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
      setError(err instanceof Error ? err.message : 'Failed to generate 1-hour mock paper.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <header className="border-b border-[#E4E1DA] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif-editorial text-3xl font-medium text-[#18181B]">
            1-Hour Mock Exams
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Short, focused 60-minute drawing mocks — 3 questions at 20 minutes each.
          </p>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={handleQuick1HrGenerate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-semibold hover:bg-[#162C49] disabled:opacity-60 cursor-pointer transition-colors"
        >
          {generating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Drafting 1-Hr Mock… {genElapsedSec}s
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              New 1-Hr Mock (AI)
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

      {/* Featured 1-Hour Mini-Mocks */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#78716C]">
          Ready-to-Start 1-Hour Mocks
        </h2>
        {loadingPapers ? (
          <div className="py-10 text-center text-xs text-[#78716C]">Loading mock papers...</div>
        ) : oneHourPapers.length === 0 ? (
          <div className="bg-white border border-[#E4E1DA] rounded-xl p-8 text-center text-sm text-[#57534E]">
            Click &ldquo;New 1-Hr Mock (AI)&rdquo; above to start your first 60-minute drawing mock.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {oneHourPapers.map((paper) => (
              <div
                key={paper.id}
                className="bg-white border border-[#E4E1DA] hover:border-[#1E3A5F]/50 rounded-xl p-6 flex flex-col justify-between space-y-5 shadow-xs transition-all"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#78716C]">
                    <span className="font-mono-exam font-semibold text-[#1E3A5F]">
                      {paper.total_time_minutes} min • {paper.questions.length} Qs
                    </span>
                    <span className="capitalize">{paper.status.replace('_', ' ')}</span>
                  </div>
                  <h3 className="font-serif-editorial text-xl font-medium text-[#18181B]">
                    {paper.title}
                  </h3>
                  <p className="text-xs text-[#57534E] line-clamp-2">
                    {paper.questions.map((q) => q.category).join(' • ')}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#ECEAE4]">
                  <button
                    type="button"
                    onClick={() => openPaper(paper)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start 1-Hr Mock
                  </button>
                  {paper.id !== 'cat-1hr-mini-mock-001' && paper.id !== 'cat-1hr-mini-mock-002' && (
                    <button
                      type="button"
                      onClick={() => handleDeletePaper(paper.id)}
                      className="p-1.5 rounded text-[#78716C] hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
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
      <section className="bg-white border border-[#E4E1DA] rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAF9F6]"
        >
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-[#1E3A5F]" />
            <span className="text-sm font-medium text-[#18181B]">
              Full 3-Hr / 5-Hr Papers &amp; Custom Generator
            </span>
            <span className="text-xs text-[#78716C]">
              ({fullPapers.length} full-length papers)
            </span>
          </div>
          {advancedOpen ? (
            <ChevronDown className="w-4 h-4 text-[#78716C]" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[#78716C]" />
          )}
        </button>

        {advancedOpen && (
          <div className="p-5 sm:p-6 border-t border-[#E4E1DA] grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Custom Paper Builder Form */}
            <form
              onSubmit={handleGeneratePaper}
              className="xl:col-span-6 bg-[#FAF9F6] border border-[#E4E1DA] rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif-editorial text-lg font-medium text-[#18181B]">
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
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                        : 'bg-white border-[#D8D4CB] text-[#44403C]'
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
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                        : 'bg-white border-[#D8D4CB] text-[#44403C]'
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
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                        : 'bg-white border-[#D8D4CB] text-[#44403C]'
                    }`}
                  >
                    5h (8Q)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-[#E4E1DA] bg-white px-3 py-2">
                  <div className="text-[10px] text-[#78716C]">Questions</div>
                  <div className="font-mono-exam text-sm font-semibold">{numQuestions}</div>
                </div>
                <div className="rounded-lg border border-[#E4E1DA] bg-white px-3 py-2">
                  <div className="text-[10px] text-[#78716C]">Total Time</div>
                  <div className="font-mono-exam text-sm font-semibold">{totalTime} min</div>
                </div>
                <div className="rounded-lg border border-[#E4E1DA] bg-white px-3 py-2">
                  <div className="text-[10px] text-[#78716C]">Difficulty</div>
                  <div className="text-sm font-semibold">Mixed</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">Paper Strategy</label>
                  <select
                    value={paperStrategy}
                    onChange={(e) =>
                      setPaperStrategy(e.target.value as 'random' | 'prediction_oriented' | 'authentic_cat_paper')
                    }
                    className="w-full text-xs px-3 py-2 rounded-lg border border-[#D8D4CB] bg-white"
                  >
                    <option value="authentic_cat_paper">Authentic CAT / NID Pattern</option>
                    <option value="prediction_oriented">Prediction Oriented</option>
                    <option value="random">Random &amp; Diverse</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">Historical Relevance</label>
                  <select
                    value={historicalRelevance}
                    onChange={(e) => setHistoricalRelevance(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-[#D8D4CB] bg-white"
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
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A5F] text-white text-xs font-semibold hover:bg-[#162C49] disabled:opacity-60 cursor-pointer"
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
              <h3 className="font-serif-editorial text-lg font-medium text-[#18181B]">
                3-Hour &amp; 5-Hour Archive
              </h3>
              <div className="divide-y divide-[#ECEAE4] max-h-[420px] overflow-y-auto pr-1">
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
                          className="text-left text-xs font-semibold text-[#18181B] hover:text-[#1E3A5F] cursor-pointer truncate block max-w-full"
                        >
                          {paper.title}
                        </button>
                        <div className="text-[11px] text-[#78716C] mt-0.5">
                          {paper.questions.length} Qs • {paper.total_time_minutes} min • {paper.status.replace('_', ' ')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openPaper(paper)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#D8D4CB] text-[#1E3A5F] bg-white hover:bg-[#1E3A5F]/5 cursor-pointer"
                        >
                          Open
                        </button>
                        {!is5hr && !is3hr && !is3hrDiverse && (
                          <button
                            type="button"
                            onClick={() => handleDeletePaper(paper.id)}
                            className="p-1.5 rounded text-[#78716C] hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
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
