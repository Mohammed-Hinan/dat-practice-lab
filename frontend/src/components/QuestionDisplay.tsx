import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Lock,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { api, formatDuration } from '../api';
import type { GeneratedQuestion } from '../types';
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
  onRegenerate,
  regenerating = false,
  examMode = false,
  externalRubricUnlocked = false,
  externalElapsedSeconds,
}) => {
  const allocatedSeconds = question.time_minutes * 60;
  const timerKey = `q:${question.id}`;
  const timerTab = question.generation_mode === 'forecast_2027' ? 'forecast_2027' : 'generate';
  const [isSaved, setIsSaved] = useState(question.is_saved);
  const [savingBookmark, setSavingBookmark] = useState(false);
  const [rubricRevealed, setRubricRevealed] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [visualRefOpen, setVisualRefOpen] = useState(false);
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
    setRubricRevealed(false);
    setDetailsOpen(false);
    setVisualRefOpen(false);
    setSelectedOptByPart({});
    setCopiedKey(null);
  }, [question.id, question.is_saved]);

  // Keep label/duration metadata fresh if questionNumber or allocation changes
  useEffect(() => {
    if (examMode || !practiceStarted) return;
    updateTimerMeta(timerKey, {
      label: `Q${questionNumber} • ${question.time_minutes}M`,
      totalSeconds: allocatedSeconds,
    });
  }, [examMode, practiceStarted, timerKey, questionNumber, question.time_minutes, allocatedSeconds, updateTimerMeta]);

  const effectiveElapsed = examMode && externalElapsedSeconds !== undefined ? externalElapsedSeconds : elapsedSeconds;
  const remainingSeconds = Math.max(0, allocatedSeconds - effectiveElapsed);
  const isOvertime = effectiveElapsed > allocatedSeconds;
  const progressPct = Math.min(100, (effectiveElapsed / Math.max(1, allocatedSeconds)) * 100);

  const canRevealRubric = !examMode || externalRubricUnlocked;

  const handleStartPractice = () => {
    startOrResumeTimer(timerKey, {
      label: `Q${questionNumber} • ${question.time_minutes}M`,
      totalSeconds: allocatedSeconds,
      tabSection: timerTab,
    });
  };

  const handleToggleBookmark = async () => {
    setSavingBookmark(true);
    try {
      const updated = await api.toggleSaveQuestion(question.id, !isSaved);
      setIsSaved(updated.is_saved);
      onSaveToggle?.(updated);
    } catch {
      // handled quietly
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
    <article className="bg-white border border-[#E4E1DA] rounded-xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
      {/* Examination Paper Header Strip */}
      <div className="border-b border-[#E4E1DA] bg-[#FAF9F6] px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-exam text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded bg-[#1E3A5F] text-white">
            Q{questionNumber}
            {totalInBatch ? ` / ${totalInBatch}` : ''}
          </span>
          {question.exam_tag && (
            <span
              className={`text-[11px] font-bold px-2.5 py-0.5 rounded border ${
                question.source_type === 'past_paper'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : 'bg-violet-50 text-violet-900 border-violet-200'
              }`}
            >
              {question.exam_tag}
            </span>
          )}
          <span className="text-xs font-medium text-[#57534E]">
            {question.category}
          </span>
          <span className="font-mono-exam text-xs text-[#78716C]">
            • {question.time_minutes} min
          </span>
        </div>

        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleToggleBookmark}
            disabled={savingBookmark}
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
              isSaved
                ? 'bg-[#1E3A5F]/10 border-[#1E3A5F]/30 text-[#1E3A5F]'
                : 'bg-white border-[#D8D4CB] text-[#44403C] hover:bg-stone-50'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            {isSaved ? 'Saved' : 'Save Question'}
          </button>
        </div>
      </div>

      {/* Standalone Question Timer Bar (hidden in Exam Mode where paper-level timer runs) */}
      {!examMode && (
        <div className="border-b border-[#E4E1DA] bg-white px-6 py-3 flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-4">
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
              externalLabel={`Q${questionNumber} • ${question.time_minutes}M`}
              isOvertime={isOvertime}
              onClockClick={() => {
                if (!practiceStarted) {
                  handleStartPractice();
                } else {
                  toggleTimer(timerKey, {
                    label: `Q${questionNumber} • ${question.time_minutes}M`,
                    totalSeconds: allocatedSeconds,
                    tabSection: timerTab,
                  });
                }
              }}
            />
            <span className="text-xs text-[#78716C]">
              {isOvertime
                ? `+${formatDuration(effectiveElapsed - allocatedSeconds)} over allocated time`
                : `elapsed ${formatDuration(effectiveElapsed)}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!practiceStarted ? (
              <button
                type="button"
                onClick={handleStartPractice}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] transition-colors cursor-pointer"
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
                      label: `Q${questionNumber} • ${question.time_minutes}M`,
                      totalSeconds: allocatedSeconds,
                      tabSection: timerTab,
                    })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white text-[#18181B] hover:bg-stone-50 cursor-pointer"
                >
                  {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {timerRunning ? 'Pause Timer' : 'Resume Timer'}
                </button>
                <button
                  type="button"
                  onClick={() => resetTimer(timerKey, allocatedSeconds)}
                  className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-[#E4E1DA] text-[#57534E] hover:bg-stone-50 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white text-[#44403C] hover:bg-stone-50 disabled:opacity-50 cursor-pointer shadow-xs transition-colors"
                title="Generate another question for this category"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                {regenerating ? 'Generating...' : 'Different Question'}
              </button>
            )}
          </div>

          {/* Subtle linear progress indicator */}
          <div className="w-full h-1 bg-stone-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${isOvertime ? 'bg-rose-500' : 'bg-[#1E3A5F]'}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}


      {/* Main Examination Prompt Body */}
      <div className="px-6 sm:px-8 py-6 space-y-6">
        {question.forecast_meta && (
          <section className="rounded-lg border border-[#1E3A5F]/20 bg-[#F7F9FC] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#1E3A5F]">
                {question.forecast_meta.pattern_label}
              </span>
              <span className="font-mono-exam text-[11px] px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                Novelty {question.forecast_meta.novelty_score.toFixed(0)}% • Checked vs {question.forecast_meta.similarity_checked_against} prompts
              </span>
            </div>
            <p className="text-xs text-[#44403C] leading-relaxed">
              <strong>2026 Pattern Anchor:</strong> {question.forecast_meta.inspired_by_2026}
            </p>
            {question.forecast_meta.why_asked_in_2027 && (
              <p className="text-xs text-[#57534E] leading-relaxed">
                <strong>2027 Relevance:</strong> {question.forecast_meta.why_asked_in_2027}
              </p>
            )}
          </section>
        )}

        {/* 2027 Exam Essence / Past Paper Anchor */}
        {!question.forecast_meta && question.essence_note && (
          <section className="rounded-lg border border-[#1E3A5F]/15 bg-[#F7F9FC] px-4 py-2.5 text-xs text-[#44403C] leading-relaxed">
            <span className="font-semibold text-[#1E3A5F] uppercase tracking-wider text-[10px] mr-2">
              {question.source_type === 'past_paper' ? 'Official Past Benchmark' : '2027 Core Essence'}
            </span>
            {question.essence_note}
          </section>
        )}

        {/* Scenario */}
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C]">
            Context & Scenario
          </h3>
          <p className="text-[15px] leading-relaxed text-[#27272A] whitespace-pre-line">
            {question.scenario}
          </p>
          {question.image_url && (
            <div className="pt-2">
              <div className="inline-block rounded-lg border border-[#E4E1DA] bg-white p-3 space-y-1.5 max-w-full">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[#78716C]">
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
          <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C]">
            Examination Tasks
          </h3>
          <div className="divide-y divide-[#E4E1DA] border border-[#E4E1DA] rounded-lg bg-[#FCFBF9]">
            {question.subquestions.map((sq, idx) => (
              <div key={`${sq.label}-${idx}`} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="font-mono-exam text-xs font-semibold w-6 h-6 rounded bg-[#18181B] text-white flex items-center justify-center shrink-0 mt-0.5">
                      {sq.label}
                    </span>
                    <p className="text-sm text-[#18181B] leading-relaxed">{sq.instruction}</p>
                  </div>
                  <span className="font-mono-exam text-xs font-medium text-[#57534E] shrink-0">
                    [{sq.marks} marks]
                  </span>
                </div>
                {sq.deliverables.length > 0 && (
                  <div className="pl-9 flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] uppercase tracking-wider text-[#78716C] mr-1">
                      Deliverables:
                    </span>
                    {sq.deliverables.map((d, di) => (
                      <span
                        key={di}
                        className="text-xs px-2 py-0.5 rounded bg-white border border-[#E4E1DA] text-[#44403C]"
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
        <div className="border border-[#E4E1DA] rounded-lg bg-[#FAF9F6]/60 overflow-hidden">
          <button
            type="button"
            onClick={() => setDetailsOpen((o) => !o)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAF9F6]"
          >
            <span className="text-xs font-semibold text-[#57534E] inline-flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5 text-[#1E3A5F]" />
              Constraints &amp; Drawing Guidelines ({question.constraints.length + question.sketching_requirements.length})
            </span>
            {detailsOpen ? (
              <ChevronDown className="w-4 h-4 text-[#78716C]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#78716C]" />
            )}
          </button>

          {detailsOpen && (
            <div className="p-4 pt-1 grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#E4E1DA] bg-white">
              <div className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-[#1E3A5F]" />
                  Constraints
                </h3>
                {question.constraints.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#27272A]">
                    {question.constraints.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#78716C] italic">No additional rigid constraints specified.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C] flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-[#1E3A5F]" />
                  Drawing Guidelines
                </h3>
                {question.sketching_requirements.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#27272A]">
                    {question.sketching_requirements.map((req, i) => (
                      <li key={i}>{req}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#78716C] italic">
                    Written reasoning primary; annotated diagrams optional.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Evaluation Rubric */}
        <section className="border-t border-[#E4E1DA] pt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C] flex items-center gap-1.5">
              {canRevealRubric ? <Sparkles className="w-3.5 h-3.5 text-[#1E3A5F]" /> : <Lock className="w-3.5 h-3.5" />}
              Evaluation Rubric ({question.total_marks} Marks)
            </h3>

            {canRevealRubric ? (
              <button
                type="button"
                onClick={() => setRubricRevealed((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[#1E3A5F]/30 text-[#1E3A5F] bg-[#1E3A5F]/5 hover:bg-[#1E3A5F]/10 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                {rubricRevealed ? 'Hide Evaluation Criteria' : 'Reveal Evaluation Criteria'}
              </button>
            ) : (
              <span className="text-xs text-[#78716C]">
                Evaluation criteria unlock when the examination paper is submitted.
              </span>
            )}
          </div>

          {canRevealRubric && rubricRevealed && (
            <div className="border border-[#E4E1DA] rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF9F6] text-left text-xs uppercase tracking-wider text-[#57534E]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Evaluation Criterion</th>
                    <th className="px-4 py-2.5 font-semibold text-right w-28">Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E1DA]">
                  {question.evaluation_rubric.map((r, i) => (
                    <tr key={i} className="bg-white">
                      <td className="px-4 py-2.5 text-[#18181B]">{r.criterion}</td>
                      <td className="px-4 py-2.5 text-right font-mono-exam text-[#44403C]">{r.marks} marks</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Visual Reference Solution (Google Gemini) — Collapsible */}
        <section className="border-t border-[#E4E1DA] pt-4 space-y-3 no-print">
          <button
            type="button"
            onClick={() => setVisualRefOpen((o) => !o)}
            aria-expanded={visualRefOpen}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
          >
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C] group-hover:text-[#18181B] flex items-center gap-1.5 transition-colors">
              <ImageIcon className="w-3.5 h-3.5 text-[#1E3A5F]" />
              {question.forecast_meta?.answer_prompts?.length
                ? 'Topper-Inspired Answer Guide & Sheet Prompts (AIR-2 Style)'
                : 'Visual Reference Solution (Google Gemini)'}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#78716C] group-hover:text-[#18181B] transition-colors">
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
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E] bg-[#FAF9F6] border border-[#E4E1DA] rounded-lg px-3.5 py-2.5">
                  <span>
                    Tailor-made topper-inspired answer approaches and sheet prompts for each part of this question.
                  </span>
                  <a
                    href="https://gemini.google.com/app"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A5F] px-2.5 py-1 rounded-lg border border-[#D8D4CB] bg-white hover:bg-stone-50 shrink-0"
                  >
                    Open Gemini
                    <ExternalLink className="w-3 h-3 text-[#78716C]" />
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
                        className="border border-[#E4E1DA] rounded-lg bg-[#FAF9F6] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E1DA] pb-2.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-exam text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#1E3A5F] text-white">
                                {grp.partLabel}
                              </span>
                              {activeOpt.option_title && (
                                <span className="text-xs font-semibold text-[#18181B]">
                                  {activeOpt.option_title}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#57534E]">
                              {activeOpt.sheet_archetype}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopyCustomPrompt(activeOpt.copyable_prompt, copyId)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#1E3A5F]/30 bg-white text-[#1E3A5F] hover:bg-[#EEF2F8] cursor-pointer transition-colors"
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
                                <Copy className="w-3.5 h-3.5 text-[#1E3A5F]" />
                                <span>Copy {grp.partLabel} Prompt</span>
                              </>
                            )}
                          </button>
                        </div>

                        {grp.options.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-[#78716C] mr-1">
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
                                      ? 'bg-[#18181B] text-white border-[#18181B] font-medium'
                                      : 'bg-white text-[#44403C] border-[#D8D4CB] hover:bg-stone-50'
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
                          <div className="bg-white border border-[#E4E1DA] rounded p-3 space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                              Key Written Points / List for {grp.partLabel}
                            </div>
                            <ul className="list-disc pl-4 space-y-0.5 text-xs text-[#27272A]">
                              {activeOpt.written_points.map((pt, pi) => (
                                <li key={pi}>{pt}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="bg-white border border-[#E4E1DA] rounded p-2.5 space-y-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                              Sketchbook Layout & Craft
                            </div>
                            <p className="text-[#27272A] leading-snug">{activeOpt.layout_grammar}</p>
                            <p className="text-[11px] text-[#57534E] pt-0.5">
                              <strong>Medium:</strong> {activeOpt.accent_palette}
                            </p>
                          </div>
                          <div className="bg-white border border-[#E4E1DA] rounded p-2.5 space-y-1">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                              Answer Approach
                            </div>
                            <p className="text-[#27272A] leading-snug">{activeOpt.answer_direction}</p>
                          </div>
                        </div>

                        <pre className="bg-white border border-[#E4E1DA] rounded p-3 font-mono-exam text-[11px] text-[#27272A] leading-relaxed whitespace-pre-wrap">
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#1E3A5F]/30 bg-[#F7F9FC] text-[#1E3A5F] hover:bg-[#EEF2F8] cursor-pointer shadow-xs transition-colors"
                    title="Copy formatted NID Master Prompt to paste into free Google Gemini (gemini.google.com)"
                  >
                    {copiedGeminiPrompt ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700 font-semibold">✓ Copied for Google Gemini!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#1E3A5F]" />
                        <span>Copy Prompt for Google Gemini</span>
                      </>
                    )}
                  </button>

                  <a
                    href="https://gemini.google.com/app"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A5F] px-2.5 py-1.5 rounded-lg border border-[#D8D4CB] bg-white hover:bg-stone-50 cursor-pointer"
                    title="Open Google Gemini in a new browser tab"
                  >
                    Open Gemini
                    <ExternalLink className="w-3 h-3 text-[#78716C]" />
                  </a>
                </div>

                <div className="p-4 bg-[#FAF9F6] border border-[#E4E1DA] rounded-lg space-y-2 text-xs text-[#57534E]">
                  <p className="leading-relaxed">
                    <strong>Master Visual Prompt:</strong> Click <em>&ldquo;Copy Prompt for Google Gemini&rdquo;</em> and paste it into{' '}
                    <a href="https://gemini.google.com/app" target="_blank" rel="noreferrer" className="text-[#1E3A5F] font-semibold underline">
                      gemini.google.com
                    </a>{' '}
                    to generate an authentic design presentation sheet with 2-point perspective, exploded mechanism assembly, and annotations.
                  </p>
                  {question.visual_sketch_prompt && (
                    <div className="bg-white border border-[#E4E1DA] rounded p-2.5 font-mono-exam text-[11px] text-[#27272A] leading-normal">
                      {question.visual_sketch_prompt}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </section>


      </div>
    </article>
  );
};
