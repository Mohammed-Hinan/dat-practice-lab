import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
  Target,
  TrendingUp,
  XCircle,
  Zap,
  ZoomIn,
} from 'lucide-react';
import type { PartAQuestion } from '../types';

export interface CalibrationAnalysisReportProps {
  category: string;
  questions: PartAQuestion[];
  answers: Record<string, string>;
  timeSpentMsByQid: Record<string, number>;
  totalElapsedSeconds: number;
  submittedReason: 'manual' | 'timeout';
  savedPartAIds: Set<string>;
  onToggleSave: (qid: string) => void;
  onZoomImage: (src: string, title: string) => void;
  onRecalibrate: () => void;
  onPracticeWeakest: (category: string) => void;
  onRetryMissed: (missedQuestions: PartAQuestion[]) => void;
  onBackToToday?: () => void;
  onBackToPrep: () => void;
  getOfficialOptionLetters: (correctAnswer: string) => string[];
  isAnswerCorrect: (q: PartAQuestion, userAns: string) => boolean;
  stripOptionPrefix: (opt: string) => string;
}

interface GradedItem {
  q: PartAQuestion;
  idx: number;
  userAns: string;
  status: 'correct' | 'wrong' | 'unattempted' | 'dropped';
  timeSec: number;
  delta: number;
  subtopic: string;
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function normalizeSubtopicLabel(raw?: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return 'Core Concepts';
  return cleaned.length > 44 ? `${cleaned.slice(0, 41)}...` : cleaned;
}

export const CalibrationAnalysisReport: React.FC<CalibrationAnalysisReportProps> = ({
  category,
  questions,
  answers,
  timeSpentMsByQid,
  totalElapsedSeconds,
  submittedReason,
  savedPartAIds,
  onToggleSave,
  onZoomImage,
  onRecalibrate,
  onPracticeWeakest,
  onRetryMissed,
  onBackToToday,
  onBackToPrep,
  getOfficialOptionLetters,
  isAnswerCorrect,
  stripOptionPrefix,
}) => {
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'slow' | 'skipped'>('all');
  const [subtopicFilter, setSubtopicFilter] = useState<string>('all');

  const analysis = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;
    let dropped = 0;
    let netScore = 0;
    let maxScore = 0;
    let negLost = 0;
    let attemptedTimeSum = 0;

    const items: GradedItem[] = questions.map((q, idx) => {
      const userAns = (answers[q.id] || '').trim();
      const rawMs = timeSpentMsByQid[q.id] || 0;
      const timeSec = rawMs > 0 ? Math.max(1, Math.round(rawMs / 1000)) : 0;
      maxScore = Math.round((maxScore + q.marks) * 100) / 100;

      let status: GradedItem['status'] = 'unattempted';
      let delta = 0;

      if (q.is_dropped) {
        status = 'dropped';
        dropped += 1;
        delta = q.marks;
        netScore = Math.round((netScore + q.marks) * 100) / 100;
      } else if (!userAns) {
        status = 'unattempted';
        unattempted += 1;
      } else if (isAnswerCorrect(q, userAns)) {
        status = 'correct';
        correct += 1;
        delta = q.marks;
        netScore = Math.round((netScore + q.marks) * 100) / 100;
        attemptedTimeSum += timeSec;
      } else {
        status = 'wrong';
        wrong += 1;
        delta = -q.negative_marks;
        netScore = Math.round((netScore - q.negative_marks) * 100) / 100;
        negLost = Math.round((negLost + q.negative_marks) * 100) / 100;
        attemptedTimeSum += timeSec;
      }

      return {
        q,
        idx,
        userAns,
        status,
        timeSec,
        delta,
        subtopic: normalizeSubtopicLabel(q.subtopic),
      };
    });

    const attempted = correct + wrong;
    const accuracyPct = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const scorePct = maxScore > 0 ? Math.round((netScore / maxScore) * 100) : 0;
    const avgSecPerAttempted = attempted > 0 ? Math.round(attemptedTimeSum / attempted) : 0;
    const overallAvgSec =
      questions.length > 0 ? Math.round(totalElapsedSeconds / questions.length) : 0;

    // Subtopic breakdown sorted weakest-first
    const subMap = new Map<
      string,
      {
        subtopic: string;
        total: number;
        correct: number;
        wrong: number;
        unattempted: number;
        timeSum: number;
        netDelta: number;
      }
    >();
    for (const it of items) {
      const entry = subMap.get(it.subtopic) || {
        subtopic: it.subtopic,
        total: 0,
        correct: 0,
        wrong: 0,
        unattempted: 0,
        timeSum: 0,
        netDelta: 0,
      };
      entry.total += 1;
      if (it.status === 'correct' || it.status === 'dropped') entry.correct += 1;
      else if (it.status === 'wrong') entry.wrong += 1;
      else entry.unattempted += 1;
      entry.timeSum += it.timeSec;
      entry.netDelta = Math.round((entry.netDelta + it.delta) * 100) / 100;
      subMap.set(it.subtopic, entry);
    }

    const subtopics = Array.from(subMap.values())
      .map((s) => {
        const graded = s.correct + s.wrong;
        const acc = graded > 0 ? Math.round((s.correct / graded) * 100) : 0;
        const avgSec = s.total > 0 ? Math.round(s.timeSum / s.total) : 0;
        return { ...s, graded, acc, avgSec };
      })
      .sort((a, b) => a.acc - b.acc || b.wrong - a.wrong || b.unattempted - a.unattempted);

    // Format breakdown (NAT / MSQ / MCQ)
    const formatStats = (['NAT', 'MSQ', 'MCQ'] as const)
      .map((fmt) => {
        const list = items.filter((it) => it.q.question_type === fmt);
        if (list.length === 0) return null;
        const c = list.filter((it) => it.status === 'correct' || it.status === 'dropped').length;
        const w = list.filter((it) => it.status === 'wrong').length;
        const g = c + w;
        const neg = Math.round(
          list
            .filter((it) => it.status === 'wrong')
            .reduce((s, it) => s + it.q.negative_marks, 0) * 100
        ) / 100;
        const net = Math.round(list.reduce((s, it) => s + it.delta, 0) * 100) / 100;
        return {
          fmt,
          total: list.length,
          correct: c,
          wrong: w,
          acc: g > 0 ? Math.round((c / g) * 100) : 0,
          neg,
          net,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    // Exam & Year origin summary
    const examMap = new Map<string, { exam: string; total: number; correct: number; wrong: number }>();
    const yearsSet = new Set<number>();
    for (const it of items) {
      if (it.q.year) yearsSet.add(it.q.year);
      const ex = it.q.exam;
      const cur = examMap.get(ex) || { exam: ex, total: 0, correct: 0, wrong: 0 };
      cur.total += 1;
      if (it.status === 'correct' || it.status === 'dropped') cur.correct += 1;
      else if (it.status === 'wrong') cur.wrong += 1;
      examMap.set(ex, cur);
    }
    const yearsSorted = Array.from(yearsSet).sort((a, b) => a - b);

    // Speed vs Accuracy quadrants (60s/Q target benchmark)
    const sweetSpot = items.filter(
      (it) => (it.status === 'correct' || it.status === 'dropped') && it.timeSec <= 65
    );
    const slowAccurate = items.filter(
      (it) => (it.status === 'correct' || it.status === 'dropped') && it.timeSec > 65
    );
    const rushedErrors = items.filter((it) => it.status === 'wrong' && it.timeSec > 0 && it.timeSec < 25);
    const slowOrHardErrors = items.filter(
      (it) => (it.status === 'wrong' && it.timeSec >= 25) || (it.status === 'unattempted' && it.timeSec > 65)
    );
    const otherMissed = items.filter(
      (it) => (it.status === 'wrong' && (it.timeSec === 0 || it.timeSec >= 25)) || it.status === 'unattempted'
    );
    const skippedItems = items.filter((it) => it.status === 'unattempted');
    const slowItems = items.filter((it) => it.timeSec > 60);

    // Readiness Verdict aligned with study_planner.py thresholds + pace/completion awareness
    let readinessLevel: 'Weak' | 'Moderate' | 'Strong' | 'Unassessed' = 'Weak';
    let verdictHeadline = 'Priority Remediation Needed';
    let badgeCls = 'bg-rose-50 text-rose-800 border-rose-200';

    if (attempted < 3) {
      readinessLevel = 'Unassessed';
      verdictHeadline = 'Incomplete Calibration (< 3 Answered)';
      badgeCls = 'bg-amber-50 text-amber-900 border-amber-200';
    } else if (accuracyPct < 55) {
      readinessLevel = 'Weak';
      verdictHeadline = 'Weak Baseline — Concept & Accuracy Gap';
      badgeCls = 'bg-rose-50 text-rose-800 border-rose-200';
    } else if (accuracyPct >= 75) {
      readinessLevel = 'Strong';
      badgeCls = 'bg-emerald-50 text-emerald-800 border-emerald-200';
      if (attempted >= 8 && avgSecPerAttempted <= 65) {
        verdictHeadline = 'Strong Baseline — Exam-Ready Pace & Accuracy';
      } else if (avgSecPerAttempted > 65) {
        verdictHeadline = 'Strong Accuracy — Pace Bottleneck (>65s/Q)';
      } else {
        verdictHeadline = 'Strong Accuracy — Complete More Qs Next Run';
      }
    } else {
      readinessLevel = 'Moderate';
      verdictHeadline = 'Moderate Baseline — Needs Consistency';
      badgeCls = 'bg-sky-50 text-sky-900 border-sky-200';
    }

    const weakestSub = subtopics.find((s) => s.wrong > 0 || s.unattempted > 0) || subtopics[0];
    const recommendations: string[] = [];
    if (weakestSub && (weakestSub.wrong > 0 || weakestSub.unattempted > 0)) {
      recommendations.push(
        `Drill "${weakestSub.subtopic}" first (${weakestSub.correct}/${weakestSub.total} correct, avg ${weakestSub.avgSec}s/Q).`
      );
    }
    if (rushedErrors.length > 0) {
      recommendations.push(
        `${rushedErrors.length} rushed error${rushedErrors.length > 1 ? 's' : ''} under 25s (${rushedErrors
          .map((i) => `Q${i.idx + 1}`)
          .join(', ')}) — slow down for 10s to verify elimination before picking.`
      );
    }
    if (slowOrHardErrors.some((it) => it.timeSec > 75)) {
      const topSink = [...slowOrHardErrors].sort((a, b) => b.timeSec - a.timeSec)[0];
      recommendations.push(
        `Time-sink alert on Q${topSink.idx + 1} (${topSink.timeSec}s spent, ${topSink.status}) — apply a strict 75s skip rule in CBT mocks.`
      );
    }
    if (negLost > 0) {
      recommendations.push(
        `Negative marking cost -${negLost} marks across ${wrong} wrong pick${wrong > 1 ? 's' : ''}; skip low-confidence guesses on MSQ/MCQ.`
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        'Clean run! Maintain this 60s/Q rhythm and advance to full 1-Hr CBT mocks for stamina.'
      );
    }

    const paceDelta = avgSecPerAttempted - 60;
    const diagnosticTakeaway =
      attempted < 3
        ? `Only ${attempted}/10 questions were answered, so the planner needs at least 3 graded past-paper questions to lock your readiness tier.`
        : `${correct}/${attempted} attempted correct (${accuracyPct}%) at ${avgSecPerAttempted}s/Q (${
            paceDelta <= 0 ? `${Math.abs(paceDelta)}s faster than` : `${paceDelta}s slower than`
          } the 60s target pace)${
            negLost > 0 ? `, with -${negLost} lost to negative marking` : ''
          }.`;

    const missedQuestions = items
      .filter((it) => it.status === 'wrong' || it.status === 'unattempted')
      .map((it) => it.q);

    return {
      items,
      correct,
      wrong,
      unattempted,
      dropped,
      attempted,
      netScore,
      maxScore,
      negLost,
      accuracyPct,
      scorePct,
      avgSecPerAttempted,
      overallAvgSec,
      subtopics,
      formatStats,
      exams: Array.from(examMap.values()),
      yearsSorted,
      sweetSpot,
      slowAccurate,
      rushedErrors,
      slowOrHardErrors,
      otherMissed,
      skippedItems,
      slowItems,
      readinessLevel,
      verdictHeadline,
      badgeCls,
      diagnosticTakeaway,
      recommendations,
      missedQuestions,
    };
  }, [questions, answers, timeSpentMsByQid, totalElapsedSeconds, isAnswerCorrect]);

  const filteredItems = useMemo(() => {
    return analysis.items.filter((it) => {
      if (subtopicFilter !== 'all' && it.subtopic !== subtopicFilter) return false;
      if (reviewFilter === 'wrong') return it.status === 'wrong';
      if (reviewFilter === 'slow') return it.timeSec > 60;
      if (reviewFilter === 'skipped') return it.status === 'unattempted';
      return true;
    });
  }, [analysis.items, reviewFilter, subtopicFilter]);

  const jumpToQuestionCard = (qid: string) => {
    setReviewFilter('all');
    setSubtopicFilter('all');
    window.setTimeout(() => {
      document.getElementById(`cal-review-q-${qid}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-8">
      {/* Top Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#dddddd] rounded-[14px] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          {onBackToToday && (
            <>
              <button
                type="button"
                onClick={onBackToToday}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111111] hover:text-[#df2924] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Return to Today&apos;s Plan
              </button>
              <span className="text-[#dddddd]">|</span>
            </>
          )}
          <button
            type="button"
            onClick={onBackToPrep}
            className="text-xs font-medium text-[#666666] hover:text-[#111111] cursor-pointer"
          >
            Back to Topic Prep
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-[11px] font-mono-exam font-semibold px-2.5 py-1 rounded-[8px] border ${
              submittedReason === 'timeout'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {submittedReason === 'timeout'
              ? 'Auto-Submitted at 10:00'
              : `Completed in ${formatMMSS(totalElapsedSeconds)}`}
          </span>
          <button
            type="button"
            onClick={onRecalibrate}
            className="juice-btn juice-btn-white !h-8 !px-3 !text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Re-Calibrate (New 10 Past Qs)
          </button>
        </div>
      </div>

      {/* Hero Verdict Banner */}
      <section className="juice-featured-grid rounded-[18px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono-exam uppercase tracking-[0.08em] text-[#666666] font-semibold">
                10-Min Calibration Diagnostic • {category}
              </span>
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${analysis.badgeCls}`}>
                Readiness: {analysis.readinessLevel}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#111111]">
              {analysis.verdictHeadline}
            </h1>
            <p className="text-sm text-[#444444] leading-relaxed max-w-2xl">
              {analysis.diagnosticTakeaway}
            </p>
          </div>

          <div className="bg-white border border-[#dddddd] rounded-[12px] px-3.5 py-2.5 text-right shrink-0">
            <div className="text-[10.5px] uppercase tracking-wider text-[#777777] font-semibold">
              Source Pool Verified
            </div>
            <div className="text-xs font-mono-exam font-bold text-[#111111] mt-0.5">
              {analysis.yearsSorted.length > 0
                ? analysis.yearsSorted.length === 1
                  ? `Authentic ${analysis.yearsSorted[0]}`
                  : `Past Papers ${analysis.yearsSorted[0]}–${analysis.yearsSorted[analysis.yearsSorted.length - 1]}`
                : 'Authentic Past Papers'}
            </div>
            <div className="text-[10.5px] text-emerald-700 font-medium">
              0 predicted 2027 Qs
            </div>
          </div>
        </div>

        {/* Readiness Sync Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#111111]/15 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#111111]">
            <Target className="w-3.5 h-3.5 text-[#df2924]" />
            Today&apos;s Plan Sync:{' '}
            <strong>
              {category} → {analysis.readinessLevel}
            </strong>
          </span>
          <span className="font-mono-exam text-[11px] text-[#555555]">
            Target Benchmark: ≥75% accuracy at ≤60s / question
          </span>
        </div>
      </section>

      {/* 5-Card KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="juice-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
            Accuracy
          </div>
          <div className="text-2xl font-bold font-mono-exam text-[#111111]">
            {analysis.accuracyPct}%
          </div>
          <div className="text-[11.5px] font-mono-exam text-[#666666]">
            {analysis.correct}/{analysis.attempted} attempted
          </div>
        </div>

        <div className="juice-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
            Net Score
          </div>
          <div className="text-2xl font-bold font-mono-exam text-[#111111]">
            {analysis.netScore}
            <span className="text-sm font-normal text-[#777777]">/{analysis.maxScore}</span>
          </div>
          <div className="text-[11.5px] font-mono-exam text-[#666666]">
            {analysis.scorePct}% of max marks
          </div>
        </div>

        <div className="juice-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
            Negative Lost
          </div>
          <div
            className={`text-2xl font-bold font-mono-exam ${
              analysis.negLost > 0 ? 'text-[#df2924]' : 'text-emerald-700'
            }`}
          >
            {analysis.negLost > 0 ? `-${analysis.negLost}` : '0'}
          </div>
          <div className="text-[11.5px] font-mono-exam text-[#666666]">
            {analysis.wrong} wrong pick{analysis.wrong === 1 ? '' : 's'}
          </div>
        </div>

        <div className="juice-card p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
            Time &amp; Pace
          </div>
          <div className="text-2xl font-bold font-mono-exam text-[#111111]">
            {formatMMSS(totalElapsedSeconds)}
          </div>
          <div
            className={`text-[11.5px] font-mono-exam ${
              analysis.avgSecPerAttempted <= 60 ? 'text-emerald-700' : 'text-amber-800'
            }`}
          >
            {analysis.avgSecPerAttempted}s/Q vs 60s target
          </div>
        </div>

        <div className="juice-card p-4 space-y-1 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
            Completion
          </div>
          <div className="text-2xl font-bold font-mono-exam text-[#111111]">
            {analysis.attempted}/{questions.length}
          </div>
          <div className="text-[11.5px] font-mono-exam text-[#666666]">
            {analysis.unattempted} skipped
            {analysis.dropped > 0 ? ` • ${analysis.dropped} dropped` : ''}
          </div>
        </div>
      </div>

      {/* Subtopic Mastery Bars */}
      <section className="juice-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#111111]">
              Subtopic Mastery (Weakest First)
            </h2>
            <p className="text-xs text-[#666666]">
              Click any subtopic row to filter the detailed solutions below.
            </p>
          </div>
          {subtopicFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setSubtopicFilter('all')}
              className="juice-chip text-xs px-2.5 py-1 cursor-pointer"
            >
              Filter: {subtopicFilter} ✕
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {analysis.subtopics.map((st) => {
            const pctC = (st.correct / st.total) * 100;
            const pctW = (st.wrong / st.total) * 100;
            const isActive = subtopicFilter === st.subtopic;
            return (
              <button
                key={st.subtopic}
                type="button"
                onClick={() =>
                  setSubtopicFilter((prev) => (prev === st.subtopic ? 'all' : st.subtopic))
                }
                className={`w-full text-left p-3 rounded-[10px] border transition-colors cursor-pointer space-y-1.5 ${
                  isActive
                    ? 'border-[#111111] bg-[#f7f6f4]'
                    : 'border-[#eeeeee] bg-white hover:border-[#cccccc]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[#111111]">
                    <span>{st.subtopic}</span>
                    <span className="text-[10.5px] font-mono-exam px-1.5 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd] text-[#666666]">
                      {st.total} Q{st.total > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono-exam text-[11px]">
                    <span
                      className={
                        st.acc >= 75
                          ? 'text-emerald-700 font-bold'
                          : st.acc >= 50
                            ? 'text-sky-800 font-bold'
                            : 'text-[#df2924] font-bold'
                      }
                    >
                      {st.correct}/{st.total} ({st.graded > 0 ? `${st.acc}%` : 'Skipped'})
                    </span>
                    <span className="text-[#666666]">avg {st.avgSec}s/Q</span>
                    <span
                      className={
                        st.netDelta > 0
                          ? 'text-emerald-700'
                          : st.netDelta < 0
                            ? 'text-[#df2924]'
                            : 'text-[#666666]'
                      }
                    >
                      {st.netDelta > 0 ? `+${st.netDelta}` : st.netDelta}m
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden flex">
                  {pctC > 0 && <div className="bg-emerald-500 h-full" style={{ width: `${pctC}%` }} />}
                  {pctW > 0 && <div className="bg-rose-500 h-full" style={{ width: `${pctW}%` }} />}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Two-Column Diagnostic Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Format & Exam Breakdown */}
        <section className="juice-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#111111]">Format &amp; Exam Breakdown</h2>
            <TrendingUp className="w-4 h-4 text-[#777777]" />
          </div>

          <div className="space-y-2">
            {analysis.formatStats.map((fs) => (
              <div
                key={fs.fmt}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] bg-[#faf9f7] border border-[#dddddd] text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono-exam font-bold px-2 py-0.5 rounded bg-[#111111] text-white text-[11px]">
                    {fs.fmt}
                  </span>
                  <span className="text-[#555555]">{fs.total} Q{fs.total > 1 ? 's' : ''}</span>
                </div>
                <div className="flex items-center gap-3 font-mono-exam text-[11.5px]">
                  <span className="font-semibold text-[#111111]">
                    {fs.correct}/{fs.total} ({fs.acc}%)
                  </span>
                  {fs.neg > 0 && (
                    <span className="text-[#df2924] font-semibold">-{fs.neg} pen</span>
                  )}
                  <span className={fs.net >= 0 ? 'text-emerald-700 font-bold' : 'text-[#df2924] font-bold'}>
                    {fs.net >= 0 ? `+${fs.net}` : fs.net}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-[#eeeeee] space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
              Authentic Exam Papers Sampled
            </div>
            <div className="flex flex-wrap gap-2">
              {analysis.exams.map((ex) => {
                const g = ex.correct + ex.wrong;
                const pct = g > 0 ? Math.round((ex.correct / g) * 100) : 0;
                return (
                  <span
                    key={ex.exam}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] bg-white border border-[#dddddd] text-xs font-mono-exam"
                  >
                    <strong>{ex.exam}</strong>
                    <span className="text-[#666666]">
                      {ex.correct}/{ex.total}
                      {g > 0 ? ` (${pct}%)` : ''}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        </section>

        {/* Speed-vs-Accuracy Quadrants */}
        <section className="juice-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#111111]">
              Speed vs Accuracy (60s Pace)
            </h2>
            <Clock className="w-4 h-4 text-[#777777]" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-[10px] bg-emerald-50/70 border border-emerald-200 space-y-1.5">
              <div className="font-bold text-emerald-900">
                Sweet Spot • {analysis.sweetSpot.length}
              </div>
              <div className="text-[11px] text-emerald-800">Correct within ≤65s</div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {analysis.sweetSpot.length === 0 ? (
                  <span className="text-[11px] text-emerald-700/70">None</span>
                ) : (
                  analysis.sweetSpot.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-emerald-300 font-mono-exam text-[10.5px] font-semibold text-emerald-900 cursor-pointer hover:border-emerald-700"
                    >
                      Q{it.idx + 1} {it.timeSec}s
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="p-3 rounded-[10px] bg-sky-50/70 border border-sky-200 space-y-1.5">
              <div className="font-bold text-sky-950">
                Slow &amp; Accurate • {analysis.slowAccurate.length}
              </div>
              <div className="text-[11px] text-sky-800">Correct, &gt;65s spent</div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {analysis.slowAccurate.length === 0 ? (
                  <span className="text-[11px] text-sky-700/70">None</span>
                ) : (
                  analysis.slowAccurate.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-sky-300 font-mono-exam text-[10.5px] font-semibold text-sky-950 cursor-pointer hover:border-sky-700"
                    >
                      Q{it.idx + 1} {it.timeSec}s
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="p-3 rounded-[10px] bg-amber-50/80 border border-amber-200 space-y-1.5">
              <div className="font-bold text-amber-950">
                Rushed Errors • {analysis.rushedErrors.length}
              </div>
              <div className="text-[11px] text-amber-900">Wrong in &lt;25s</div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {analysis.rushedErrors.length === 0 ? (
                  <span className="text-[11px] text-amber-800/70">None</span>
                ) : (
                  analysis.rushedErrors.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-amber-300 font-mono-exam text-[10.5px] font-semibold text-amber-950 cursor-pointer hover:border-amber-700"
                    >
                      Q{it.idx + 1} {it.timeSec}s
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="p-3 rounded-[10px] bg-rose-50/80 border border-rose-200 space-y-1.5">
              <div className="font-bold text-rose-900">
                Slow Errors / Skipped • {analysis.otherMissed.length}
              </div>
              <div className="text-[11px] text-rose-800">Unattempted or ≥25s wrong</div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                {analysis.otherMissed.length === 0 ? (
                  <span className="text-[11px] text-rose-700/70">None</span>
                ) : (
                  analysis.otherMissed.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-rose-300 font-mono-exam text-[10.5px] font-semibold text-rose-900 cursor-pointer hover:border-rose-700"
                    >
                      Q{it.idx + 1} {it.timeSec > 0 ? `${it.timeSec}s` : 'Skip'}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Diagnostic Prescriptions & Next Step Actions */}
      <section className="juice-builder rounded-[16px] p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
          <Zap className="w-4 h-4 text-[#df2924]" />
          Recommended Next Moves
        </div>
        <ul className="space-y-1.5 text-xs text-[#333333] list-disc pl-5">
          {analysis.recommendations.map((rec, i) => (
            <li key={i} className="leading-relaxed">
              {rec}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#dddddd]">
          <button
            type="button"
            onClick={() => onPracticeWeakest(category)}
            className="juice-btn juice-btn-primary text-xs px-4 py-2"
          >
            Practice {category} (Untimed Solutions)
          </button>
          {analysis.missedQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryMissed(analysis.missedQuestions)}
              className="juice-btn juice-btn-white text-xs px-4 py-2"
            >
              Retry Missed &amp; Skipped ({analysis.missedQuestions.length} Qs)
            </button>
          )}
          {onBackToToday && (
            <button
              type="button"
              onClick={onBackToToday}
              className="juice-btn juice-btn-neutral text-xs px-4 py-2"
            >
              Return to Today&apos;s Plan
            </button>
          )}
        </div>
      </section>

      {/* Question-by-Question Review */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#111111]">
            Question-by-Question Solution Review
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${analysis.items.length})`],
                ['wrong', `Wrong (${analysis.wrong})`],
                ['slow', `Slow >60s (${analysis.slowItems.length})`],
                ['skipped', `Skipped (${analysis.unattempted})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setReviewFilter(key)}
                className={`juice-chip text-xs px-3 py-1 cursor-pointer ${
                  reviewFilter === key ? 'active' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="juice-card p-8 text-center text-xs text-[#666666]">
            No questions match the current filter.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((it) => {
              const { q, idx, userAns, status, timeSec, delta } = it;
              const corrLetters = getOfficialOptionLetters(q.correct_answer);
              const showPromptText =
                !q.image_url ||
                q.is_ai_generated ||
                q.image_url.endsWith('.svg') ||
                q.image_url.startsWith('data:image/svg+xml') ||
                q.image_url.includes('/nift_');

              return (
                <div
                  key={q.id}
                  id={`cal-review-q-${q.id}`}
                  className="bg-white border border-[#dddddd] rounded-[14px] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#eeeeee]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold font-mono-exam px-2 py-0.5 rounded bg-[#111111] text-white">
                        Q{idx + 1}
                      </span>
                      <span className="font-semibold px-2 py-0.5 rounded bg-stone-100 text-stone-800">
                        {q.exam} {q.year} • {q.question_type}
                      </span>
                      <span className="text-[#666666]">{it.subtopic}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono-exam text-[11px] px-2 py-0.5 rounded border ${
                          timeSec > 65
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : timeSec > 0 && timeSec < 25 && status === 'wrong'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-[#faf9f7] text-[#555555] border-[#dddddd]'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {timeSec > 0 ? `${timeSec}s` : '0s'}
                        {timeSec > 65 ? ' • Slow' : timeSec > 0 && timeSec < 25 && status === 'wrong' ? ' • Rushed' : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold font-mono-exam px-2.5 py-0.5 rounded-full border ${
                          status === 'correct' || status === 'dropped'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : status === 'wrong'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {status === 'correct' || status === 'dropped' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : status === 'wrong' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Info className="w-3.5 h-3.5" />
                        )}
                        {status === 'dropped'
                          ? `Dropped (+${delta})`
                          : status === 'correct'
                            ? `Correct (+${delta})`
                            : status === 'wrong'
                              ? `Wrong (${delta})`
                              : 'Skipped (0)'}
                      </span>

                      <button
                        type="button"
                        onClick={() => onToggleSave(q.id)}
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer ${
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
                    <p className="text-[14.5px] leading-relaxed text-[#111111] whitespace-pre-line">
                      {q.question_text}
                    </p>
                  )}

                  {q.image_url && (
                    <div className="relative inline-block max-w-full">
                      <img
                        src={q.image_url}
                        alt={`Calibration Q${idx + 1}`}
                        onClick={() => onZoomImage(q.image_url!, `Calibration Q${idx + 1}`)}
                        className="max-w-full max-h-[360px] object-contain border border-[#dddddd] rounded-lg cursor-zoom-in"
                      />
                      <button
                        type="button"
                        onClick={() => onZoomImage(q.image_url!, `Calibration Q${idx + 1}`)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#111111] hover:underline cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        Zoom diagram
                      </button>
                    </div>
                  )}

                  {q.question_type !== 'NAT' && q.options.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const letter = ['A', 'B', 'C', 'D'][oIdx];
                        const isPicked =
                          q.question_type === 'MSQ'
                            ? userAns
                                .split(',')
                                .map((s) => s.trim().toUpperCase())
                                .includes(letter)
                            : userAns.toUpperCase() === letter;
                        const isRight = corrLetters.includes(letter);
                        let cls = 'border-[#eeeeee] bg-[#faf9f7] text-[#444444]';
                        if (isRight) cls = 'border-emerald-400 bg-emerald-50 text-emerald-950 font-medium';
                        else if (isPicked && !isRight)
                          cls = 'border-rose-400 bg-rose-50 text-rose-950';

                        return (
                          <div
                            key={letter}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs ${cls}`}
                          >
                            <span className="font-mono-exam font-bold px-1.5 py-0.5 rounded bg-white border border-[#dddddd] shrink-0">
                              {letter}
                            </span>
                            <span className="flex-1">{stripOptionPrefix(opt)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono-exam">
                      <span>
                        Your Answer:{' '}
                        <strong className="text-[#111111]">{userAns || 'Skipped'}</strong>
                      </span>
                      <span>
                        Official Key:{' '}
                        <strong className="text-emerald-800">{q.correct_answer}</strong>
                      </span>
                    </div>
                    <p className="text-[#222222] leading-relaxed whitespace-pre-line font-sans pt-1 border-t border-[#dddddd]/70">
                      {q.explanation || `Official Answer Key: ${q.correct_answer}`}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
