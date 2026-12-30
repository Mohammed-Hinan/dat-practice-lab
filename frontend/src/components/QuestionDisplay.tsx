import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Loader2,
  Lock,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api, formatDuration, getActiveProfileCode, syncLocalSavedPrompt } from '../api';
import { formatBytesCompact, saveSketchToIndexedDB } from '../utils/sketchStorage';
import type { GeneratedQuestion, SelfDifficulty } from '../types';
import { FrostedDigitalClock } from './ui/frosted-digital-clock';
import { useActiveTimer } from '../context/ActiveTimerContext';

interface QuestionDisplayProps {
  question: GeneratedQuestion;
  questionNumber?: number;
  totalInBatch?: number;
  onSaveToggle?: (updated: GeneratedQuestion) => void;
  onAttemptSaved?: (questionId: string) => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
  initialAttempted?: boolean;
  examMode?: boolean;
  externalRubricUnlocked?: boolean;
  externalElapsedSeconds?: number;
}

export const QuestionDisplay: React.FC<QuestionDisplayProps> = ({
  question,
  questionNumber = 1,
  totalInBatch,
  onSaveToggle,
  onAttemptSaved,
  onRegenerate,
  regenerating = false,
  examMode = false,
  externalRubricUnlocked = false,
  externalElapsedSeconds,
}) => {
  const [editedMinutes, setEditedMinutes] = useState(question.time_minutes);
  const [editingSketchTimer, setEditingSketchTimer] = useState(false);
  const [sketchTimerDraft, setSketchTimerDraft] = useState(String(question.time_minutes));
  const allocatedSeconds = editedMinutes * 60;
  const timerKey = `q:${question.id}`;
  const timerTab = question.generation_mode === 'forecast_2027' ? 'forecast_2027' : 'generate';
  const [isSaved, setIsSaved] = useState(question.is_saved);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [rubricRevealed, setRubricRevealed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [visualRefOpen, setVisualRefOpen] = useState(false);

  // Sketch upload & attempt log state
  const [attemptDifficulty, setAttemptDifficulty] = useState<SelfDifficulty>('Medium');
  const [attemptNotes, setAttemptNotes] = useState('');
  const [loggingAttempt, setLoggingAttempt] = useState(false);
  const [loggedAttemptMsg, setLoggedAttemptMsg] = useState<string | null>(null);
  const [uploadedThumbUrl, setUploadedThumbUrl] = useState<string | null>(null);
  const sketchFileRef = useRef<HTMLInputElement>(null);
  const {
    getTimer,
    getElapsedSeconds,
    startOrResumeTimer,
    toggleTimer,
    resetTimer,
    updateTimerMeta,
  } = useActiveTimer();

  const timerEntry = !examMode ? getTimer(timerKey) : undefined;
  const practiceStarted = Boolean(timerEntry && timerEntry.status !== 'off');
  const timerRunning = timerEntry?.status === 'running';
  const elapsedSeconds = !examMode ? getElapsedSeconds(timerKey) : 0;

  // Reset non-timer per-question UI state when question changes
  useEffect(() => {
    setIsSaved(question.is_saved);
    setEditedMinutes(question.time_minutes);
    setSketchTimerDraft(String(question.time_minutes));
    setEditingSketchTimer(false);
    setSaveNote(null);
    setRubricRevealed(false);
    setDetailsOpen(false);
    setVisualRefOpen(false);
    setSelectedOptByPart({});
    setCopiedKey(null);
    setLoggedAttemptMsg(null);
    setAttemptNotes('');
    setUploadedThumbUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [question.id, question.is_saved]);

  useEffect(() => {
    return () => {
      if (uploadedThumbUrl) URL.revokeObjectURL(uploadedThumbUrl);
    };
  }, [uploadedThumbUrl]);

  const handleLogSketchAttempt = async (file?: File | null) => {
    setLoggingAttempt(true);
    setLoggedAttemptMsg(null);
    try {
      const spentSec = Math.max(60, effectiveElapsed || question.time_minutes * 60);
      const attempt = await api.createAttempt({
        question_id: question.id,
        question_title: question.title,
        category: question.category,
        programme_tags: question.programme_tags || [],
        exam_paper_id: question.exam_paper_id || null,
        time_allocated_minutes: question.time_minutes,
        time_spent_seconds: spentSec,
        self_difficulty: attemptDifficulty,
        status: 'completed',
        notes: attemptNotes.trim(),
        rubric_revealed: rubricRevealed,
      });

      if (file) {
        const rec = await saveSketchToIndexedDB(file, {
          profile_code: getActiveProfileCode(),
          attempt_id: attempt.id,
          question_id: question.id,
          question_title: question.title,
          category: question.category,
          exam_tag: question.exam_tag || '',
          time_spent_seconds: spentSec,
          self_difficulty: attemptDifficulty,
          notes: attemptNotes.trim(),
        });
        const nextUrl = URL.createObjectURL(rec.thumb_blob);
        setUploadedThumbUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
        setLoggedAttemptMsg(
          `Sketch compressed (${formatBytesCompact(rec.size_bytes)}) & saved to My Sketchbook + Attempt Log!`
        );
      } else {
        setLoggedAttemptMsg('Marked completed & added to My Log.');
      }
      onAttemptSaved?.(question.id);
    } catch (err) {
      setLoggedAttemptMsg(
        err instanceof Error ? err.message : 'Could not save sketch log.'
      );
    } finally {
      setLoggingAttempt(false);
    }
  };

  // Keep label/duration metadata fresh if questionNumber or allocation changes
  useEffect(() => {
    if (examMode || !practiceStarted) return;
    updateTimerMeta(timerKey, {
      label: `Q${questionNumber} • ${editedMinutes}M`,
      totalSeconds: allocatedSeconds,
    });
  }, [examMode, practiceStarted, timerKey, questionNumber, editedMinutes, allocatedSeconds, updateTimerMeta]);

  const effectiveElapsed = examMode && externalElapsedSeconds !== undefined ? externalElapsedSeconds : elapsedSeconds;
  const remainingSeconds = Math.max(0, allocatedSeconds - effectiveElapsed);
  const isOvertime = effectiveElapsed > allocatedSeconds;
  const progressPct = Math.min(100, (effectiveElapsed / Math.max(1, allocatedSeconds)) * 100);

  const canRevealRubric = !examMode || externalRubricUnlocked;

  const handleStartPractice = () => {
    startOrResumeTimer(timerKey, {
      label: `Q${questionNumber} • ${editedMinutes}M`,
      totalSeconds: allocatedSeconds,
      tabSection: timerTab,
    });
  };

  const handleToggleBookmark = async () => {
    const nextSaved = !isSaved;
    setSavingBookmark(true);
    setSaveNote(null);
    try {
      const updated = await api.toggleSaveQuestion(question.id, nextSaved, question);
      setIsSaved(updated.is_saved);
      syncLocalSavedPrompt(updated);
      onSaveToggle?.(updated);
    } catch {
      const fallback: GeneratedQuestion = { ...question, is_saved: nextSaved };
      setIsSaved(nextSaved);
      syncLocalSavedPrompt(fallback);
      onSaveToggle?.(fallback);
      setSaveNote(nextSaved ? 'Saved on this device' : 'Removed on this device');
    } finally {
      setSavingBookmark(false);
    }
  };

  const [copiedGeminiPrompt, setCopiedGeminiPrompt] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedOptByPart, setSelectedOptByPart] = useState<Record<string, number>>({});

  const handleCopyCustomPrompt = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 3500);
  };

  const handleCopyGeminiPrompt = () => {
    const lines = [
      'Act as a master NID / CEED industrial designer and technical illustrator.',
      'Generate an authentic design examination presentation sheet on clean off-white paper for the following question:',
      '',
      `"${question.title}"`,
      `Context & Scenario: ${question.scenario}`,
      '',
      'Deliverables & Examination Tasks:',
      ...question.subquestions.map((sq) => `- ${sq.label}) ${sq.instruction} (${sq.marks} marks)`),
      '',
      'Constraints:',
      ...question.constraints.map((c) => `- ${c}`),
      '',
      'Drawing & Visual Presentation Requirements on the Sheet:',
      '- Centered hero 3/4 isometric perspective view of the practical intervention/solution',
      '- Exploded isometric assembly drawing showing materials, parts, and joinery mechanisms',
      '- Circular detail zoom bubbles with leader lines explaining key functional features',
      '- Expressive human figure/hand vignette showing the solution in actual use',
      '- Neat hand-lettered English technical callouts and leader lines pointing to mechanisms',
      '- Medium: Confident black fineliner ink outlines, Copic warm-grey marker shading, clean white negative space',
      '- Exclusions: No photorealism, no 3D CGI, no glossy commercial photo, no messy dark background.',
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedGeminiPrompt(true);
    setTimeout(() => setCopiedGeminiPrompt(false), 3500);
  };

  return (
    <article className="bg-white border border-[#dddddd] rounded-[18px] overflow-hidden">
      {/* Examination Paper Header Strip */}
      <div className="border-b border-[#dddddd] bg-[#f7f6f4] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-exam text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-[8px] bg-[#111111] text-white">
            Q{questionNumber}
            {totalInBatch ? ` / ${totalInBatch}` : ''}
          </span>
          {question.exam_tag && (
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-[8px] border ${
                question.source_type === 'past_paper'
                  ? 'bg-[#faf9f7] text-[#111111] border-[#111111]/25'
                  : 'bg-[#df2924]/10 text-[#df2924] border-[#df2924]/30'
              }`}
            >
              {question.exam_tag}
            </span>
          )}
          <span className="text-xs font-medium text-[#555555]">
            {question.category}
          </span>
          {!examMode && editingSketchTimer ? (
            <span className="inline-flex items-center gap-1 bg-white border border-[#111111] rounded-[7px] px-1.5 py-0.5">
              <Clock className="w-3 h-3 text-[#df2924]" />
              <input
                type="number"
                min={1}
                max={240}
                autoFocus
                aria-label="Edit sketch timer in minutes"
                value={sketchTimerDraft}
                onChange={(e) => setSketchTimerDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const nextM = Math.max(1, Math.min(240, Math.round(Number(sketchTimerDraft) || question.time_minutes)));
                    setEditedMinutes(nextM);
                    setEditingSketchTimer(false);
                  } else if (e.key === 'Escape') {
                    setEditingSketchTimer(false);
                  }
                }}
                className="w-11 h-5 font-mono-exam text-xs font-bold text-center bg-transparent focus:outline-none"
              />
              <span className="font-mono-exam text-[11px] text-[#666666]">min</span>
              <button
                type="button"
                onClick={() => {
                  const nextM = Math.max(1, Math.min(240, Math.round(Number(sketchTimerDraft) || question.time_minutes)));
                  setEditedMinutes(nextM);
                  setEditingSketchTimer(false);
                }}
                aria-label="Save sketch timer"
                className="w-5 h-5 rounded bg-[#2f6e49] text-white inline-flex items-center justify-center cursor-pointer"
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </button>
              <button
                type="button"
                onClick={() => setEditingSketchTimer(false)}
                aria-label="Cancel sketch timer edit"
                className="w-5 h-5 rounded text-[#666666] hover:text-[#111111] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ) : !examMode ? (
            <button
              type="button"
              onClick={() => {
                setSketchTimerDraft(String(editedMinutes));
                setEditingSketchTimer(true);
              }}
              title="Click to edit timer duration"
              aria-label={`Edit timer duration (${editedMinutes} minutes)`}
              className="inline-flex items-center gap-1 font-mono-exam text-xs text-[#555555] hover:text-[#111111] px-1.5 py-0.5 rounded border border-dashed border-transparent hover:border-[#111111] cursor-pointer transition-colors"
            >
              <span>• {editedMinutes} min</span>
              <Edit3 className="w-3 h-3 opacity-60" />
            </button>
          ) : (
            <span className="font-mono-exam text-xs text-[#777777]">
              • {editedMinutes} min
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 no-print">
          {saveNote && (
            <span className="text-[11px] font-medium text-[#777777]">{saveNote}</span>
          )}
          <button
            type="button"
            onClick={handleToggleBookmark}
            disabled={savingBookmark}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-[10px] border transition-colors cursor-pointer ${
              isSaved
                ? 'bg-[#111111] border-[#111111] text-white'
                : 'bg-white border-[#dddddd] text-[#111111] hover:border-[#111111]'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            {isSaved ? 'Saved' : 'Save Question'}
          </button>
        </div>
      </div>

      {/* Standalone Question Timer Bar (hidden in Exam Mode where paper-level timer runs) */}
      {!examMode && (
        <div className="border-b border-[#dddddd] bg-white px-6 py-3 flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-4">
            <div className="w-[185px] shrink-0">
              <FrostedDigitalClock
                width={185}
                compact
                backgroundColor="transparent"
                frost={0.7}
                showFrostControl={false}
                showFocus={false}
                shadow={false}
                externalRemainingSeconds={isOvertime ? effectiveElapsed - allocatedSeconds : remainingSeconds}
                externalTotalSeconds={allocatedSeconds}
                externalFocusState={
                  !practiceStarted ? 'off' : timerRunning ? 'running' : 'paused'
                }
                externalLabel={`Q${questionNumber} • ${editedMinutes}M`}
                isOvertime={isOvertime}
                onClockClick={() => {
                  if (!practiceStarted) {
                    handleStartPractice();
                  } else {
                    toggleTimer(timerKey, {
                      label: `Q${questionNumber} • ${editedMinutes}M`,
                      totalSeconds: allocatedSeconds,
                      tabSection: timerTab,
                    });
                  }
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[#777777]">
                {isOvertime
                  ? `+${formatDuration(effectiveElapsed - allocatedSeconds)} over allocated time`
                  : `elapsed ${formatDuration(effectiveElapsed)}`}
              </span>
              {editingSketchTimer ? (
                <span className="inline-flex items-center gap-1 bg-white border border-[#111111] rounded-[8px] px-2 py-1 shadow-xs">
                  <Clock className="w-3.5 h-3.5 text-[#df2924]" />
                  <input
                    type="number"
                    min={1}
                    max={240}
                    autoFocus
                    aria-label="Set practice timer minutes"
                    value={sketchTimerDraft}
                    onChange={(e) => setSketchTimerDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const nextM = Math.max(
                          1,
                          Math.min(240, Math.round(Number(sketchTimerDraft) || editedMinutes))
                        );
                        setEditedMinutes(nextM);
                        setEditingSketchTimer(false);
                      } else if (e.key === 'Escape') {
                        setEditingSketchTimer(false);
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
                        Math.min(240, Math.round(Number(sketchTimerDraft) || editedMinutes))
                      );
                      setEditedMinutes(nextM);
                      setEditingSketchTimer(false);
                    }}
                    aria-label="Apply practice timer"
                    className="w-5 h-5 rounded bg-[#2f6e49] text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSketchTimer(false)}
                    aria-label="Cancel practice timer edit"
                    className="w-5 h-5 rounded text-[#666666] hover:text-[#111111] inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSketchTimerDraft(String(editedMinutes));
                    setEditingSketchTimer(true);
                  }}
                  title="Edit countdown timer duration"
                  aria-label={`Edit timer (${editedMinutes} minutes)`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border border-dashed border-[#cccccc] bg-[#faf9f7] hover:bg-white hover:border-[#111111] font-mono-exam text-xs font-semibold text-[#333333] hover:text-[#111111] cursor-pointer transition-colors"
                >
                  <Edit3 className="w-3 h-3 text-[#777777]" />
                  <span>{editedMinutes} min</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!practiceStarted ? (
              <button
                type="button"
                onClick={handleStartPractice}
                className="juice-btn juice-btn-primary !h-9 !px-4 !text-xs"
              >
                <Play className="w-3.5 h-3.5" />
                Start Practice
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    toggleTimer(timerKey, {
                      label: `Q${questionNumber} • ${editedMinutes}M`,
                      totalSeconds: allocatedSeconds,
                      tabSection: timerTab,
                    })
                  }
                  className="juice-btn juice-btn-white !h-9 !px-3.5 !text-xs"
                >
                  {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {timerRunning ? 'Pause Timer' : 'Resume Timer'}
                </button>
                <button
                  type="button"
                  onClick={() => resetTimer(timerKey, allocatedSeconds)}
                  className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-[10px] border border-[#dddddd] text-[#555555] hover:border-[#111111] hover:text-[#111111] cursor-pointer"
                  title="Reset timer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              </>
            )}


            {onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                disabled={regenerating}
                className="juice-btn juice-btn-white !h-9 !px-3.5 !text-xs disabled:opacity-50"
                title="Generate another question for this category"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                {regenerating ? 'Generating...' : 'Different Question'}
              </button>
            )}
          </div>

          {/* Subtle linear progress indicator */}
          <div className="w-full h-1 bg-[#f5f4f2] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${isOvertime ? 'bg-[#df2924]' : 'bg-[#111111]'}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}


      {/* Main Examination Prompt Body */}
      <div className="px-6 sm:px-8 py-6 space-y-6">
        {question.forecast_meta && (
          <section className="rounded-lg border border-[#111111]/20 bg-[#f5f4f2] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#111111]">
                {question.forecast_meta.pattern_label}
              </span>
              <span className="font-mono-exam text-[11px] px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                Novelty {question.forecast_meta.novelty_score.toFixed(0)}% • Checked vs {question.forecast_meta.similarity_checked_against} prompts
              </span>
            </div>
            <p className="text-xs text-[#444444] leading-relaxed">
              <strong>2026 Pattern Anchor:</strong> {question.forecast_meta.inspired_by_2026}
            </p>
            {question.forecast_meta.why_asked_in_2027 && (
              <p className="text-xs text-[#666666] leading-relaxed">
                <strong>2027 Relevance:</strong> {question.forecast_meta.why_asked_in_2027}
              </p>
            )}
          </section>
        )}

        {/* 2027 Exam Essence / Past Paper Anchor */}
        {!question.forecast_meta && question.essence_note && (
          <section className="rounded-lg border border-[#111111]/15 bg-[#f5f4f2] px-4 py-2.5 text-xs text-[#444444] leading-relaxed">
            <span className="font-semibold text-[#111111] uppercase tracking-wider text-[10px] mr-2">
              {question.source_type === 'past_paper' ? 'Official Past Benchmark' : '2027 Core Essence'}
            </span>
            {question.essence_note}
          </section>
        )}

        {/* Scenario */}
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#777777]">
            Context & Scenario
          </h3>
          <p className="text-[15px] leading-relaxed text-[#111111] whitespace-pre-line">
            {question.scenario}
          </p>
          {question.image_url && (
            <div className="pt-2">
              <div className="inline-block rounded-lg border border-[#dddddd] bg-white p-3 space-y-1.5 max-w-full">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#777777]">
                  Official Reference Stimulus
                </div>
                <img
                  src={question.image_url}
                  alt={question.title}
                  className="max-w-full max-h-[360px] object-contain rounded"
                />
              </div>
            </div>
          )}
        </section>

        {/* Subquestions / Tasks */}
        <section className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#777777]">
            Examination Tasks
          </h3>
          <div className="divide-y divide-[#dddddd] border border-[#dddddd] rounded-lg bg-[#fafaf8]">
            {question.subquestions.map((sq, idx) => (
              <div key={`${sq.label}-${idx}`} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="font-mono-exam text-xs font-semibold min-w-[24px] h-6 px-2 rounded-[6px] bg-[#111111] text-white flex items-center justify-center shrink-0 mt-0.5">
                      {sq.label}
                    </span>
                    <p className="text-sm text-[#111111] leading-relaxed">{sq.instruction}</p>
                  </div>
                  <span className="font-mono-exam text-xs font-medium text-[#666666] shrink-0">
                    [{sq.marks} marks]
                  </span>
                </div>
                {sq.deliverables.length > 0 && (
                  <div className="pl-9 flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] uppercase tracking-wider text-[#777777] mr-1">
                      Deliverables:
                    </span>
                    {sq.deliverables.map((d, di) => (
                      <span
                        key={di}
                        className="text-xs px-2 py-0.5 rounded bg-white border border-[#dddddd] text-[#444444]"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Collapsible Constraints & Drawing Guidelines */}
        <div className="border border-[#dddddd] rounded-lg bg-[#f7f6f4]/60 overflow-hidden">
          <button
            type="button"
            onClick={() => setDetailsOpen((o) => !o)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-left cursor-pointer hover:bg-[#f7f6f4]"
          >
            <span className="text-xs font-semibold text-[#666666] inline-flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-[#111111]" />
              Constraints &amp; Drawing Guidelines ({question.constraints.length + question.sketching_requirements.length})
            </span>
            {detailsOpen ? (
              <ChevronDown className="w-4 h-4 text-[#777777]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#777777]" />
            )}
          </button>

          {detailsOpen && (
            <div className="p-4 pt-1 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#dddddd] bg-white">
              <div className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#777777] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-[#111111]" />
                  Constraints
                </h3>
                {question.constraints.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#111111]">
                    {question.constraints.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#777777] italic">No additional rigid constraints specified.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#777777] flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-[#111111]" />
                  Drawing Guidelines
                </h3>
                {question.sketching_requirements.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#111111]">
                    {question.sketching_requirements.map((req, i) => (
                      <li key={i}>{req}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#777777] italic">
                    Written reasoning primary; annotated diagrams optional.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Evaluation Rubric */}
        <section className="border-t border-[#dddddd] pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#777777] flex items-center gap-1.5">
              {canRevealRubric ? <Sparkles className="w-3.5 h-3.5 text-[#111111]" /> : <Lock className="w-3.5 h-3.5" />}
              Evaluation Rubric ({question.total_marks} Marks)
            </h3>

            {canRevealRubric ? (
              <button
                type="button"
                onClick={() => setRubricRevealed((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[#111111]/30 text-[#111111] bg-[#111111]/5 hover:bg-[#111111]/10 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                {rubricRevealed ? 'Hide Evaluation Criteria' : 'Reveal Evaluation Criteria'}
              </button>
            ) : (
              <span className="text-xs text-[#777777]">
                Evaluation criteria unlock when the examination paper is submitted.
              </span>
            )}
          </div>

          {canRevealRubric && rubricRevealed && (
            <div className="border border-[#dddddd] rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[#f7f6f4] text-left text-xs uppercase tracking-wider text-[#666666]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Evaluation Criterion</th>
                    <th className="px-4 py-2.5 font-semibold text-right w-28">Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dddddd]">
                  {question.evaluation_rubric.map((r, i) => (
                    <tr key={i} className="bg-white">
                      <td className="px-4 py-2.5 text-[#111111]">{r.criterion}</td>
                      <td className="px-4 py-2.5 text-right font-mono-exam text-[#444444]">{r.marks} marks</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Visual Reference Solution (Google Gemini) — Collapsible */}
        <section className="border-t border-[#dddddd] pt-4 space-y-3 no-print">
          <button
            type="button"
            onClick={() => setVisualRefOpen((o) => !o)}
            aria-expanded={visualRefOpen}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
          >
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#777777] group-hover:text-[#111111] flex items-center gap-1.5 transition-colors">
              <ImageIcon className="w-3.5 h-3.5 text-[#111111]" />
              {question.forecast_meta?.answer_prompts?.length
                ? 'Topper-Inspired Answer Guide & Sheet Prompts (AIR-2 Style)'
                : 'Visual Reference Solution (Google Gemini)'}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#777777] group-hover:text-[#111111] transition-colors">
              <span>{visualRefOpen ? 'Hide' : 'Expand'}</span>
              {visualRefOpen ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </span>
          </button>

          {visualRefOpen && (
            question.forecast_meta?.answer_prompts?.length ? (
              <div className="space-y-5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#666666] bg-[#f7f6f4] border border-[#dddddd] rounded-lg px-3.5 py-2.5">
                  <span>
                    Tailor-made topper-inspired answer approaches and sheet prompts for each part of this question.
                  </span>
                  <a
                    href="https://gemini.google.com/app"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#111111] px-2.5 py-1 rounded-lg border border-[#dddddd] bg-white hover:bg-stone-50 shrink-0"
                  >
                    Open Gemini
                    <ExternalLink className="w-3 h-3 text-[#777777]" />
                  </a>
                </div>

                {(() => {
                  const grouped: { partLabel: string; options: typeof question.forecast_meta.answer_prompts }[] = [];
                  const seenParts: Record<string, number> = {};
                  for (const item of question.forecast_meta.answer_prompts) {
                    const pKey = item.part_label || 'Answer Sheet';
                    if (seenParts[pKey] === undefined) {
                      seenParts[pKey] = grouped.length;
                      grouped.push({ partLabel: pKey, options: [item] });
                    } else {
                      grouped[seenParts[pKey]].options.push(item);
                    }
                  }

                  return grouped.map((grp) => {
                    const selIdx = selectedOptByPart[grp.partLabel] ?? 0;
                    const activeOpt = grp.options[selIdx] || grp.options[0];
                    const copyId = `${grp.partLabel}-${selIdx}`;
                    const isCopied = copiedKey === copyId;

                    return (
                      <div
                        key={grp.partLabel}
                        className="border border-[#dddddd] rounded-lg bg-[#f7f6f4] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dddddd] pb-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-exam text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#111111] text-white">
                                {grp.partLabel}
                              </span>
                              {activeOpt.option_title && (
                                <span className="text-xs font-semibold text-[#111111]">
                                  {activeOpt.option_title}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#666666]">
                              {activeOpt.sheet_archetype}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopyCustomPrompt(activeOpt.copyable_prompt, copyId)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#111111]/30 bg-white text-[#111111] hover:bg-[#e1dfd9] cursor-pointer transition-colors"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-700">
                                  Copied {grp.partLabel} {activeOpt.option_label || ''}!
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-[#111111]" />
                                <span>Copy {grp.partLabel} Prompt</span>
                              </>
                            )}
                          </button>
                        </div>

                        {grp.options.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-[#777777] mr-1">
                              Prompt Options:
                            </span>
                            {grp.options.map((opt, oIdx) => {
                              const active = oIdx === selIdx;
                              return (
                                <button
                                  key={`${grp.partLabel}-opt-${oIdx}`}
                                  type="button"
                                  onClick={() =>
                                    setSelectedOptByPart((prev) => ({ ...prev, [grp.partLabel]: oIdx }))
                                  }
                                  className={`text-xs px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#111111] text-white border-[#111111] font-medium'
                                      : 'bg-white text-[#444444] border-[#dddddd] hover:bg-stone-50'
                                  }`}
                                >
                                  {opt.option_label || `Option ${oIdx + 1}`}
                                  {opt.option_title ? `: ${opt.option_title}` : ''}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {activeOpt.written_points && activeOpt.written_points.length > 0 && (
                          <div className="bg-white border border-[#dddddd] rounded p-3 space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#777777]">
                              Key Written Points / List for {grp.partLabel}
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-xs text-[#111111]">
                              {activeOpt.written_points.map((pt, pi) => (
                                <li key={pi}>{pt}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="bg-white border border-[#dddddd] rounded p-2.5 space-y-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#777777]">
                              Sketchbook Layout & Craft
                            </div>
                            <p className="text-[#111111] leading-snug">{activeOpt.layout_grammar}</p>
                            <p className="text-[11px] text-[#666666] pt-0.5">
                              <strong>Medium:</strong> {activeOpt.accent_palette}
                            </p>
                          </div>
                          <div className="bg-white border border-[#dddddd] rounded p-2.5 space-y-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#777777]">
                              Answer Approach
                            </div>
                            <p className="text-[#111111] leading-snug">{activeOpt.answer_direction}</p>
                          </div>
                        </div>

                        <pre className="bg-white border border-[#dddddd] rounded p-3 font-mono-exam text-[11px] text-[#111111] leading-relaxed whitespace-pre-wrap">
                          {activeOpt.copyable_prompt}
                        </pre>
                      </div>
                    );
                  });
                })()}
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyGeminiPrompt}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#111111]/30 bg-[#f5f4f2] text-[#111111] hover:bg-[#e1dfd9] cursor-pointer shadow-xs transition-colors"
                    title="Copy formatted NID Master Prompt to paste into free Google Gemini (gemini.google.com)"
                  >
                    {copiedGeminiPrompt ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700 font-semibold">✓ Copied for Google Gemini!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#111111]" />
                        <span>Copy Prompt for Google Gemini</span>
                      </>
                    )}
                  </button>

                  <a
                    href="https://gemini.google.com/app"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#111111] px-2.5 py-1.5 rounded-lg border border-[#dddddd] bg-white hover:bg-stone-50 cursor-pointer"
                    title="Open Google Gemini in a new browser tab"
                  >
                    Open Gemini
                    <ExternalLink className="w-3 h-3 text-[#777777]" />
                  </a>
                </div>

                <div className="p-4 bg-[#f7f6f4] border border-[#dddddd] rounded-lg space-y-2 text-xs text-[#666666]">
                  <p className="leading-relaxed">
                    <strong>Master Visual Prompt:</strong> Click <em>&ldquo;Copy Prompt for Google Gemini&rdquo;</em> and paste it into{' '}
                    <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="text-[#111111] font-semibold underline">
                      gemini.google.com
                    </a>{' '}
                    to generate an authentic design presentation sheet with 2-point perspective, exploded mechanism assembly, and annotations.
                  </p>
                  {question.visual_sketch_prompt && (
                    <div className="bg-white border border-[#dddddd] rounded p-2.5 font-mono-exam text-[11px] text-[#111111] leading-normal">
                      {question.visual_sketch_prompt}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </section>

        {/* Finish & Upload Your Paper Sketch */}
        <section className="border-t border-[#dddddd] pt-5 space-y-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#111111] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#df2924]" />
                Log Completed Sketch &amp; Save Photo
              </h3>
              <p className="text-xs text-[#666666] mt-0.5">
                Done drawing on paper? Upload a photo (auto-compressed ~75 KB on your device) to track your sketchbook &amp; update Today&apos;s readiness.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <select
              aria-label="Self difficulty rating"
              value={attemptDifficulty}
              onChange={(e) => setAttemptDifficulty(e.target.value as SelfDifficulty)}
              className="sm:col-span-3 h-10 px-3 rounded-[10px] border border-[#dddddd] bg-white text-xs font-medium"
            >
              <option value="Easy">Difficulty: Easy</option>
              <option value="Medium">Difficulty: Medium</option>
              <option value="Hard">Difficulty: Hard</option>
              <option value="Very Hard">Difficulty: Very Hard</option>
            </select>

            <input
              type="text"
              value={attemptNotes}
              onChange={(e) => setAttemptNotes(e.target.value)}
              placeholder="Quick reflection (e.g., struggled with ellipse shading)..."
              className="sm:col-span-5 h-10 px-3 rounded-[10px] border border-[#dddddd] bg-white text-xs"
            />

            <div className="sm:col-span-4 flex flex-wrap items-center gap-2 sm:justify-end">
              <input
                ref={sketchFileRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleLogSketchAttempt(f);
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={loggingAttempt}
                onClick={() => sketchFileRef.current?.click()}
                className="juice-btn juice-btn-primary !h-10 !px-3.5 !text-xs"
              >
                {loggingAttempt ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                Upload Sketch Photo
              </button>
              <button
                type="button"
                disabled={loggingAttempt}
                onClick={() => void handleLogSketchAttempt(null)}
                className="juice-btn juice-btn-white !h-10 !px-3 !text-xs"
                title="Log as completed in My Log without uploading a photo"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Done
              </button>
            </div>
          </div>

          {loggedAttemptMsg && (
            <div className="rounded-[10px] border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 flex items-center gap-3 text-xs text-emerald-900">
              {uploadedThumbUrl && (
                <img
                  src={uploadedThumbUrl}
                  alt="Uploaded sketch preview"
                  className="w-12 h-12 rounded border border-emerald-300 object-cover bg-white shrink-0"
                />
              )}
              <span className="font-medium">{loggedAttemptMsg}</span>
            </div>
          )}
        </section>

      </div>
    </article>
  );
};
