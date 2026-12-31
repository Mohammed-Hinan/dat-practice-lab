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
  XCircle,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { ReferenceLine } from 'recharts';
import { EvilBarChart } from '@/components/evilcharts/charts/recharts-bar-chart';
import { EvilPieChart } from '@/components/evilcharts/charts/recharts-pie-chart';
import { EvilRadialChart } from '@/components/evilcharts/charts/recharts-radial-chart';
import { type ChartConfig } from '@/components/evilcharts/ui/recharts-chart';
import { QuestionPromptText } from './QuestionPromptText';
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
  return cleaned.length > 26 ? `${cleaned.slice(0, 24)}…` : cleaned;
}

const PACE_CHART_CONFIG = {
  correctSec: {
    label: 'Correct (s)',
    colors: { light: ['#16a34a', '#22c55e'] },
  },
  wrongSec: {
    label: 'Wrong (s)',
    colors: { light: ['#df2924', '#ef4444'] },
  },
  skippedSec: {
    label: 'Skipped (s)',
    colors: { light: ['#a8a29e', '#d6d3cd'] },
  },
} satisfies ChartConfig;

const SUBTOPIC_CHART_CONFIG = {
  correct: {
    label: 'Correct',
    colors: { light: ['#16a34a', '#22c55e'] },
  },
  wrong: {
    label: 'Wrong',
    colors: { light: ['#df2924', '#ef4444'] },
  },
  skipped: {
    label: 'Skipped',
    colors: { light: ['#d6d3cd', '#e7e5e4'] },
  },
} satisfies ChartConfig;

const OUTCOME_PIE_CONFIG = {
  Correct: {
    label: 'Correct',
    colors: { light: ['#16a34a', '#22c55e'] },
  },
  Wrong: {
    label: 'Wrong',
    colors: { light: ['#df2924', '#ef4444'] },
  },
  Skipped: {
    label: 'Skipped',
    colors: { light: ['#a8a29e', '#d6d3cd'] },
  },
} satisfies ChartConfig;

const READINESS_RADIAL_CONFIG = {
  completion: {
    label: 'Completion %',
    colors: { light: ['#0284c7', '#38bdf8'] },
  },
  scorePct: {
    label: 'Net Score %',
    colors: { light: ['#111111', '#444444'] },
  },
  accuracy: {
    label: 'Accuracy %',
    colors: { light: ['#16a34a', '#22c55e'] },
  },
} satisfies ChartConfig;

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
  const [reviewFilter, setReviewFilter] = useState<'all' | 'correct' | 'wrong' | 'slow' | 'skipped'>('all');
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
    const scorePct = maxScore > 0 ? Math.max(0, Math.round((netScore / maxScore) * 100)) : 0;
    const completionPct = questions.length > 0 ? Math.round((attempted / questions.length) * 100) : 0;
    const avgSecPerAttempted = attempted > 0 ? Math.round(attemptedTimeSum / attempted) : 0;

    // Subtopic breakdown sorted weakest-first
    const subMap = new Map<
      string,
      {
        subtopic: string;
        total: number;
        correct: number;
        wrong: number;
        skipped: number;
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
        skipped: 0,
        timeSum: 0,
        netDelta: 0,
      };
      entry.total += 1;
      if (it.status === 'correct' || it.status === 'dropped') entry.correct += 1;
      else if (it.status === 'wrong') entry.wrong += 1;
      else entry.skipped += 1;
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
      .sort((a, b) => a.acc - b.acc || b.wrong - a.wrong || b.skipped - a.skipped);

    const formatStats = (['NAT', 'MSQ', 'MCQ'] as const)
      .map((fmt) => {
        const list = items.filter((it) => it.q.question_type === fmt);
        if (list.length === 0) return null;
        const c = list.filter((it) => it.status === 'correct' || it.status === 'dropped').length;
        const w = list.filter((it) => it.status === 'wrong').length;
        const g = c + w;
        const neg =
          Math.round(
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

    // Mutually exclusive speed vs accuracy quadrants (sum cleanly to items.length)
    const sweetSpot = items.filter(
      (it) => (it.status === 'correct' || it.status === 'dropped') && it.timeSec <= 65
    );
    const slowAccurate = items.filter(
      (it) => (it.status === 'correct' || it.status === 'dropped') && it.timeSec > 65
    );
    const rushedErrors = items.filter((it) => it.status === 'wrong' && it.timeSec > 0 && it.timeSec < 25);
    const otherMissed = items.filter(
      (it) => (it.status === 'wrong' && (it.timeSec === 0 || it.timeSec >= 25)) || it.status === 'unattempted'
    );
    const slowItems = items.filter((it) => it.timeSec > 60);

    // Readiness Verdict aligned with study_planner.py thresholds
    let readinessLevel: 'Weak' | 'Moderate' | 'Strong' | 'Unassessed' = 'Weak';
    let verdictHeadline = 'Priority Remediation Needed';
    let badgeCls = 'bg-rose-50 text-rose-800 border-rose-200';

    if (attempted < 3) {
      readinessLevel = 'Unassessed';
      verdictHeadline = 'Incomplete (< 3 Answered)';
      badgeCls = 'bg-amber-50 text-amber-900 border-amber-200';
    } else if (accuracyPct < 55) {
      readinessLevel = 'Weak';
      verdictHeadline = 'Concept & Accuracy Gap';
      badgeCls = 'bg-rose-50 text-rose-800 border-rose-200';
    } else if (accuracyPct >= 75) {
      readinessLevel = 'Strong';
      badgeCls = 'bg-emerald-50 text-emerald-800 border-emerald-200';
      if (attempted >= 8 && avgSecPerAttempted <= 65) {
        verdictHeadline = 'Exam-Ready Pace & Accuracy';
      } else if (avgSecPerAttempted > 65) {
        verdictHeadline = 'Strong Accuracy • Slow Pace';
      } else {
        verdictHeadline = 'Strong Accuracy • Low Completion';
      }
    } else {
      readinessLevel = 'Moderate';
      verdictHeadline = 'Moderate Baseline • Build Consistency';
      badgeCls = 'bg-sky-50 text-sky-900 border-sky-200';
    }

    // Concise scannable prescription badges (no prose walls)
    const weakestSub = subtopics.find((s) => s.wrong > 0 || s.skipped > 0) || subtopics[0];
    const insightChips: Array<{ label: string; tone: 'rose' | 'amber' | 'sky' | 'emerald' }> = [];
    if (weakestSub && (weakestSub.wrong > 0 || weakestSub.skipped > 0)) {
      insightChips.push({
        label: `Drill First: ${weakestSub.subtopic} (${weakestSub.correct}/${weakestSub.total})`,
        tone: 'rose',
      });
    }
    if (rushedErrors.length > 0) {
      insightChips.push({
        label: `${rushedErrors.length} Rushed <25s (${rushedErrors.map((i) => `Q${i.idx + 1}`).join(', ')})`,
        tone: 'amber',
      });
    }
    const maxTimeItem = [...items].sort((a, b) => b.timeSec - a.timeSec)[0];
    if (maxTimeItem && maxTimeItem.timeSec > 75 && maxTimeItem.status !== 'correct') {
      insightChips.push({
        label: `Time Sink: Q${maxTimeItem.idx + 1} (${maxTimeItem.timeSec}s)`,
        tone: 'rose',
      });
    }
    if (negLost > 0) {
      insightChips.push({
        label: `Penalty Drag: -${negLost} marks`,
        tone: 'amber',
      });
    }
    if (insightChips.length === 0) {
      insightChips.push({
        label: 'Clean Run • Ready for 1-Hr CBT Mock',
        tone: 'emerald',
      });
    }

    // EvilCharts datasets
    const radialData = [
      { metric: 'completion', value: completionPct },
      { metric: 'scorePct', value: scorePct },
      { metric: 'accuracy', value: accuracyPct },
    ];

    const paceChartData = items.map((it) => ({
      qLabel: `Q${it.idx + 1}`,
      correctSec: it.status === 'correct' || it.status === 'dropped' ? it.timeSec : 0,
      wrongSec: it.status === 'wrong' ? it.timeSec : 0,
      skippedSec: it.status === 'unattempted' ? Math.max(2, it.timeSec) : 0,
    }));

    const subtopicChartData = subtopics.map((st) => ({
      subtopic: st.subtopic,
      correct: st.correct,
      wrong: st.wrong,
      skipped: st.skipped,
    }));

    const outcomePieData = [
      { outcome: 'Correct', count: correct + dropped },
      { outcome: 'Wrong', count: wrong },
      { outcome: 'Skipped', count: unattempted },
    ].filter((d) => d.count > 0);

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
      completionPct,
      avgSecPerAttempted,
      subtopics,
      formatStats,
      exams: Array.from(examMap.values()),
      yearsSorted,
      sweetSpot,
      slowAccurate,
      rushedErrors,
      otherMissed,
      slowItems,
      readinessLevel,
      verdictHeadline,
      badgeCls,
      insightChips,
      radialData,
      paceChartData,
      subtopicChartData,
      outcomePieData,
      missedQuestions,
    };
  }, [questions, answers, timeSpentMsByQid, isAnswerCorrect]);

  const filteredItems = useMemo(() => {
    return analysis.items.filter((it) => {
      if (subtopicFilter !== 'all' && it.subtopic !== subtopicFilter) return false;
      if (reviewFilter === 'correct') return it.status === 'correct' || it.status === 'dropped';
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
    <div className="space-y-5 max-w-5xl mx-auto pb-8">
      {/* Top Bar */}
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
            Topic Prep
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono-exam px-2.5 py-1 rounded-[8px] bg-[#faf9f7] border border-[#dddddd] text-[#444444]">
            {analysis.yearsSorted.length === 0
              ? 'Past Papers'
              : analysis.yearsSorted[0] === analysis.yearsSorted[analysis.yearsSorted.length - 1]
                ? `Past ${analysis.yearsSorted[0]}`
                : `Past ${analysis.yearsSorted[0]}–${analysis.yearsSorted[analysis.yearsSorted.length - 1]}`}{' '}
            • 0× 2027
          </span>
          <span
            className={`text-[11px] font-mono-exam font-semibold px-2.5 py-1 rounded-[8px] border ${
              submittedReason === 'timeout'
                ? 'bg-amber-50 text-amber-900 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {submittedReason === 'timeout' ? 'Timeout 10:00' : formatMMSS(totalElapsedSeconds)}
          </span>
          <button
            type="button"
            onClick={onRecalibrate}
            className="juice-btn juice-btn-white !h-8 !px-3 !text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Re-Calibrate
          </button>
        </div>
      </div>

      {/* Row 1: Readiness Radial Gauge + Per-Question Pace vs 60s Target */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Semi-Radial Gauge + Key Numbers */}
        <section className="lg:col-span-5 juice-featured-grid rounded-[18px] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-mono-exam uppercase tracking-[0.08em] text-[#666666] font-semibold">
                {category}
              </div>
              <h1 className="text-lg font-bold tracking-[-0.02em] text-[#111111] mt-0.5">
                {analysis.verdictHeadline}
              </h1>
            </div>
            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${analysis.badgeCls}`}>
              {analysis.readinessLevel}
            </span>
          </div>

          {/* EvilCharts Concentric Semi-Radial Chart */}
          <div className="relative flex flex-col items-center">
            <EvilRadialChart
              data={analysis.radialData}
              nameKey="metric"
              config={READINESS_RADIAL_CONFIG}
              variant="semi"
              max={100}
              innerRadius="60%"
              outerRadius="100%"
              className="h-[175px] w-full aspect-auto"
            >
              <EvilRadialChart.Tooltip variant="frosted-glass" />
              <EvilRadialChart.RadialBar dataKey="value" cornerRadius={6} barSize={10} />
              <EvilRadialChart.Legend variant="circle" verticalAlign="bottom" />
            </EvilRadialChart>
            <div className="pointer-events-none absolute top-[54%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
              <div className="text-2xl font-bold font-mono-exam text-[#111111] leading-none">
                {analysis.accuracyPct}%
              </div>
              <div className="text-[10px] font-mono-exam uppercase tracking-wider text-[#666666] mt-0.5">
                Accuracy
              </div>
            </div>
          </div>

          {/* 4 Visual Micro-KPIs */}
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white border border-[#dddddd] rounded-[10px] px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] text-[#666666]">Score</span>
              <span className="font-mono-exam text-xs font-bold text-[#111111]">
                {analysis.netScore}/{analysis.maxScore}
              </span>
            </div>
            <div className="bg-white border border-[#dddddd] rounded-[10px] px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] text-[#666666]">Penalty</span>
              <span
                className={`font-mono-exam text-xs font-bold ${
                  analysis.negLost > 0 ? 'text-[#df2924]' : 'text-emerald-700'
                }`}
              >
                {analysis.negLost > 0 ? `-${analysis.negLost}` : '0'}
              </span>
            </div>
            <div className="bg-white border border-[#dddddd] rounded-[10px] px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] text-[#666666]">Avg Pace</span>
              <span
                className={`font-mono-exam text-xs font-bold ${
                  analysis.avgSecPerAttempted <= 60 ? 'text-emerald-700' : 'text-amber-800'
                }`}
              >
                {analysis.avgSecPerAttempted}s/Q
              </span>
            </div>
            <div className="bg-white border border-[#dddddd] rounded-[10px] px-3 py-2 flex items-center justify-between">
              <span className="text-[11px] text-[#666666]">Done</span>
              <span className="font-mono-exam text-xs font-bold text-[#111111]">
                {analysis.attempted}/{questions.length}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#111111]/10 flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-[#111111]">
              <Target className="w-3.5 h-3.5 text-[#df2924]" />
              Plan Sync: <strong>{analysis.readinessLevel}</strong>
            </span>
            <span className="font-mono-exam text-[#666666]">Target ≥75% • ≤60s/Q</span>
          </div>
        </section>

        {/* Right: Per-Question Time vs 60s Benchmark Bar Chart */}
        <section className="lg:col-span-7 juice-card p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111111]">
                Time Spent per Question vs 60s Pace
              </h2>
              <div className="text-[11px] text-[#777777]">
                Hatched bars mark wrong or skipped questions • Hover for details
              </div>
            </div>
            <span className="font-mono-exam text-[11px] px-2 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd] text-[#555555]">
              Total {formatMMSS(totalElapsedSeconds)} / 10:00
            </span>
          </div>

          <EvilBarChart
            data={analysis.paceChartData}
            config={PACE_CHART_CONFIG}
            stackType="stacked"
            layout="vertical"
            backgroundVariant="dots"
            barRadius={4}
            className="h-[225px] w-full aspect-auto"
          >
            <EvilBarChart.Grid vertical={false} />
            <EvilBarChart.XAxis dataKey="qLabel" tick={{ fontSize: 11, fill: '#555555' }} />
            <EvilBarChart.YAxis
              domain={[0, (dataMax: number) => Math.max(70, Math.ceil((dataMax + 5) / 10) * 10)]}
              tick={{ fontSize: 11, fill: '#555555' }}
              tickFormatter={(v) => `${v}s`}
              width={36}
            />
            <EvilBarChart.Legend variant="square" isClickable align="right" verticalAlign="top" />
            <EvilBarChart.Tooltip variant="frosted-glass" />
            <ReferenceLine
              y={60}
              stroke="#df2924"
              strokeDasharray="4 4"
              strokeWidth={1.5}
              label={{
                value: '60s target',
                position: 'insideTopRight',
                fill: '#df2924',
                fontSize: 10,
                fontWeight: 600,
              }}
            />
            <EvilBarChart.Bar dataKey="correctSec" variant="duotone" enableHoverHighlight />
            <EvilBarChart.Bar dataKey="wrongSec" variant="hatched" enableHoverHighlight />
            <EvilBarChart.Bar dataKey="skippedSec" variant="hatched" enableHoverHighlight />
          </EvilBarChart>

          {/* Compact Clickable Q1-Q10 Jump Strip */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#eeeeee]">
            {analysis.items.map((it) => {
              const cls =
                it.status === 'correct' || it.status === 'dropped'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : it.status === 'wrong'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-stone-100 border-stone-200 text-stone-700';
              return (
                <button
                  key={it.q.id}
                  type="button"
                  onClick={() => jumpToQuestionCard(it.q.id)}
                  className={`px-2 py-0.5 rounded-[6px] border font-mono-exam text-[10.5px] font-semibold cursor-pointer hover:border-[#111111] ${cls}`}
                >
                  Q{it.idx + 1} {it.status === 'unattempted' ? '–' : `${it.timeSec}s`}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 2: Subtopic Horizontal Bar Chart + Outcome Donut & Speed Quadrants */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Subtopic Mastery Horizontal Stacked Chart */}
        <section className="lg:col-span-7 juice-card p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111111]">
                Subtopic Outcome Breakdown
              </h2>
              <div className="text-[11px] text-[#777777]">
                Sorted weakest-first • Click a subtopic pill below to filter solutions
              </div>
            </div>
            {subtopicFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setSubtopicFilter('all')}
                className="juice-chip text-xs px-2.5 py-0.5 cursor-pointer"
              >
                {subtopicFilter} ✕
              </button>
            )}
          </div>

          <div style={{ height: `${Math.max(190, analysis.subtopicChartData.length * 32 + 44)}px` }}>
            <EvilBarChart
              data={analysis.subtopicChartData}
              config={SUBTOPIC_CHART_CONFIG}
              stackType="stacked"
              layout="horizontal"
              backgroundVariant="grid"
              barRadius={4}
              className="h-full w-full aspect-auto"
            >
              <EvilBarChart.Grid vertical horizontal={false} />
              <EvilBarChart.XAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#555555' }} />
              <EvilBarChart.YAxis
                dataKey="subtopic"
                width={145}
                tick={{ fontSize: 11, fill: '#111111' }}
              />
              <EvilBarChart.Legend variant="square" isClickable align="right" verticalAlign="top" />
              <EvilBarChart.Tooltip variant="frosted-glass" />
              <EvilBarChart.Bar dataKey="correct" variant="duotone" />
              <EvilBarChart.Bar dataKey="wrong" variant="hatched" />
              <EvilBarChart.Bar dataKey="skipped" variant="hatched" />
            </EvilBarChart>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#eeeeee]">
            {analysis.subtopics.map((st) => (
              <button
                key={st.subtopic}
                type="button"
                onClick={() =>
                  setSubtopicFilter((prev) => (prev === st.subtopic ? 'all' : st.subtopic))
                }
                className={`px-2 py-0.5 rounded-[7px] border text-[10.5px] font-mono-exam cursor-pointer transition-colors ${
                  subtopicFilter === st.subtopic
                    ? 'bg-[#111111] border-[#111111] text-white'
                    : 'bg-[#faf9f7] border-[#dddddd] text-[#333333] hover:border-[#111111]'
                }`}
              >
                {st.subtopic} {st.correct}/{st.total}
              </button>
            ))}
          </div>
        </section>

        {/* Right: Outcome Donut + Format Metrics + 2x2 Speed Quadrants */}
        <section className="lg:col-span-5 juice-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#111111]">
              Outcome Mix &amp; Speed Quadrants
            </h2>
            <Clock className="w-4 h-4 text-[#777777]" />
          </div>

          <div className="grid grid-cols-12 items-center gap-2">
            <div className="col-span-6 relative">
              <EvilPieChart
                data={analysis.outcomePieData}
                dataKey="count"
                nameKey="outcome"
                config={OUTCOME_PIE_CONFIG}
                onSelectionChange={(sel) => {
                  if (!sel) setReviewFilter('all');
                  else if (sel.dataKey === 'Correct') setReviewFilter('correct');
                  else if (sel.dataKey === 'Wrong') setReviewFilter('wrong');
                  else if (sel.dataKey === 'Skipped') setReviewFilter('skipped');
                }}
                className="h-[155px] w-full aspect-auto"
              >
                <EvilPieChart.Tooltip variant="frosted-glass" />
                <EvilPieChart.Pie
                  variant="gradient"
                  innerRadius="56%"
                  outerRadius="88%"
                  cornerRadius={5}
                  paddingAngle={4}
                  isClickable
                  pieProps={{ cx: '50%', cy: '50%', isAnimationActive: false }}
                />
              </EvilPieChart>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-lg font-bold font-mono-exam text-[#111111] leading-none">
                  {analysis.correct + analysis.dropped}/{questions.length}
                </div>
                <div className="text-[10px] font-mono-exam text-[#777777]">Correct</div>
              </div>
            </div>

            <div className="col-span-6 space-y-2">
              {analysis.formatStats.map((fs) => (
                <div
                  key={fs.fmt}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-[8px] bg-[#faf9f7] border border-[#dddddd] text-[11px] font-mono-exam"
                >
                  <span className="font-bold text-[#111111]">{fs.fmt}</span>
                  <span className="text-[#555555]">
                    {fs.correct}/{fs.total} ({fs.acc}%)
                  </span>
                  <span className={fs.net >= 0 ? 'text-emerald-700 font-bold' : 'text-[#df2924] font-bold'}>
                    {fs.net >= 0 ? `+${fs.net}` : fs.net}
                  </span>
                </div>
              ))}
              <div className="flex flex-wrap gap-1 pt-0.5">
                {analysis.exams.map((ex) => (
                  <span
                    key={ex.exam}
                    className="px-2 py-0.5 rounded bg-white border border-[#dddddd] text-[10.5px] font-mono-exam text-[#444444]"
                  >
                    {ex.exam} {ex.correct}/{ex.total}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Compact 2x2 Quadrant Grid (Zero Prose) */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-[10px] bg-emerald-50/70 border border-emerald-200 space-y-1">
              <div className="flex items-center justify-between font-bold text-emerald-900 text-[11px]">
                <span>Sweet Spot ≤65s</span>
                <span className="font-mono-exam">{analysis.sweetSpot.length}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.sweetSpot.length === 0 ? (
                  <span className="text-[10.5px] text-emerald-700/70">—</span>
                ) : (
                  analysis.sweetSpot.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-emerald-300 font-mono-exam text-[10px] font-semibold text-emerald-900 cursor-pointer"
                    >
                      Q{it.idx + 1} {it.timeSec}s
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="p-2.5 rounded-[10px] bg-sky-50/70 border border-sky-200 space-y-1">
              <div className="flex items-center justify-between font-bold text-sky-950 text-[11px]">
                <span>Slow &amp; Right &gt;65s</span>
                <span className="font-mono-exam">{analysis.slowAccurate.length}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.slowAccurate.length === 0 ? (
                  <span className="text-[10.5px] text-sky-700/70">—</span>
                ) : (
                  analysis.slowAccurate.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-sky-300 font-mono-exam text-[10px] font-semibold text-sky-950 cursor-pointer"
                    >
                      Q{it.idx + 1} {it.timeSec}s
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="p-2.5 rounded-[10px] bg-amber-50/80 border border-amber-200 space-y-1">
              <div className="flex items-center justify-between font-bold text-amber-950 text-[11px]">
                <span>Rushed &lt;25s</span>
                <span className="font-mono-exam">{analysis.rushedErrors.length}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.rushedErrors.length === 0 ? (
                  <span className="text-[10.5px] text-amber-800/70">—</span>
                ) : (
                  analysis.rushedErrors.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-amber-300 font-mono-exam text-[10px] font-semibold text-amber-950 cursor-pointer"
                    >
                      Q{it.idx + 1} {it.timeSec}s
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="p-2.5 rounded-[10px] bg-rose-50/80 border border-rose-200 space-y-1">
              <div className="flex items-center justify-between font-bold text-rose-900 text-[11px]">
                <span>Slow / Skipped</span>
                <span className="font-mono-exam">{analysis.otherMissed.length}</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.otherMissed.length === 0 ? (
                  <span className="text-[10.5px] text-rose-700/70">—</span>
                ) : (
                  analysis.otherMissed.map((it) => (
                    <button
                      key={it.q.id}
                      type="button"
                      onClick={() => jumpToQuestionCard(it.q.id)}
                      className="px-1.5 py-0.5 rounded bg-white border border-rose-300 font-mono-exam text-[10px] font-semibold text-rose-900 cursor-pointer"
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

      {/* Row 3: Action Bar & Scannable Diagnostic Signals */}
      <section className="juice-builder rounded-[16px] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#111111] mr-1">
            <Zap className="w-3.5 h-3.5 text-[#df2924]" />
            Signals:
          </span>
          {analysis.insightChips.map((chip, i) => {
            const cls =
              chip.tone === 'rose'
                ? 'bg-rose-50 text-rose-900 border-rose-200'
                : chip.tone === 'amber'
                  ? 'bg-amber-50 text-amber-950 border-amber-200'
                  : chip.tone === 'sky'
                    ? 'bg-sky-50 text-sky-900 border-sky-200'
                    : 'bg-emerald-50 text-emerald-900 border-emerald-200';
            return (
              <span
                key={i}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${cls}`}
              >
                {chip.label}
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPracticeWeakest(category)}
            className="juice-btn juice-btn-primary !h-9 !px-3.5 !text-xs"
          >
            Practice Untimed
          </button>
          {analysis.missedQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryMissed(analysis.missedQuestions)}
              className="juice-btn juice-btn-white !h-9 !px-3.5 !text-xs"
            >
              Retry Missed ({analysis.missedQuestions.length})
            </button>
          )}
          {onBackToToday && (
            <button
              type="button"
              onClick={onBackToToday}
              className="juice-btn juice-btn-neutral !h-9 !px-3.5 !text-xs"
            >
              Return to Today&apos;s Plan
            </button>
          )}
        </div>
      </section>

      {/* Row 4: Question-by-Question Review */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#111111]">
            Question Solutions ({filteredItems.length})
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `All (${analysis.items.length})`],
                ['correct', `Correct (${analysis.correct + analysis.dropped})`],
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
          <div className="juice-card p-6 text-center text-xs text-[#666666]">
            No questions match this filter.
          </div>
        ) : (
          <div className="space-y-3">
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
                  className="bg-white border border-[#dddddd] rounded-[14px] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#eeeeee]">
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
                            ? `+${delta}`
                            : status === 'wrong'
                              ? `${delta}`
                              : 'Skip (0)'}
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
                    <QuestionPromptText
                      text={q.question_text}
                      compact
                      stemClassName="text-[14px] leading-relaxed text-[#111111] whitespace-pre-line"
                    />
                  )}

                  {q.image_url && (
                    <div className="relative inline-block max-w-full">
                      <img
                        src={q.image_url}
                        alt={`Calibration Q${idx + 1}`}
                        onClick={() => onZoomImage(q.image_url!, `Calibration Q${idx + 1}`)}
                        className="max-w-full max-h-[340px] object-contain border border-[#dddddd] rounded-lg cursor-zoom-in"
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

                  <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-3 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono-exam">
                      <span>
                        Yours: <strong className="text-[#111111]">{userAns || 'Skipped'}</strong>
                      </span>
                      <span>
                        Key: <strong className="text-emerald-800">{q.correct_answer}</strong>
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
