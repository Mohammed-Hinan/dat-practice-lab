import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  Flame,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { ReferenceLine } from 'recharts';
import { EvilBarChart } from '@/components/evilcharts/charts/recharts-bar-chart';
import { EvilComposedChart } from '@/components/evilcharts/charts/recharts-composed-chart';
import { EvilPieChart } from '@/components/evilcharts/charts/recharts-pie-chart';
import { EvilRadarChart } from '@/components/evilcharts/charts/recharts-radar-chart';
import { EvilRadialChart } from '@/components/evilcharts/charts/recharts-radial-chart';
import { type ChartConfig } from '@/components/evilcharts/ui/recharts-chart';
import { api, getActiveProfileCode } from '../api';
import { toLocalIsoDate } from './MidnightReceiptModal';
import type { InsightsAreaItem, NavSection, ReadinessInsightsResponse } from '../types';

interface InsightsDashboardProps {
  profileCode?: string;
  refreshTrigger?: number;
  isVisible?: boolean;
  onCalibratePartA: (category: string) => void;
  onDrillPartA: (category: string) => void;
  onPracticeSketch: (category: string) => void;
  onOpenTodayToCalibrate?: () => void;
  onNavigate: (section: NavSection) => void;
}

const PART_A_BAR_CONFIG = {
  accuracy: {
    label: 'Accuracy %',
    colors: { light: ['#111111', '#333333'] },
  },
  gap: {
    label: 'Gap to 75%',
    colors: { light: ['#df2924', '#ef4444'] },
  },
} satisfies ChartConfig;

const MARKS_LOST_CONFIG = {
  marks_lost: {
    label: 'Marks Lost (CBT)',
    colors: { light: ['#df2924', '#ef4444'] },
  },
} satisfies ChartConfig;

const PART_B_RADAR_CONFIG = {
  competence_pct: {
    label: 'Sketch Competence %',
    colors: { light: ['#111111', '#444444'] },
  },
} satisfies ChartConfig;

const TREND_CONFIG = {
  score_pct: {
    label: 'Net Score %',
    colors: { light: ['#111111', '#444444'] },
  },
  accuracy_pct: {
    label: 'Accuracy %',
    colors: { light: ['#16a34a', '#22c55e'] },
  },
} satisfies ChartConfig;

const DIST_PIE_CONFIG = {
  Strong: { label: 'Strong', colors: { light: ['#16a34a', '#22c55e'] } },
  'Needs Work': { label: 'Needs Work', colors: { light: ['#d97706', '#f59e0b'] } },
  Weak: { label: 'Weak', colors: { light: ['#df2924', '#ef4444'] } },
  Uncalibrated: { label: 'Uncalibrated', colors: { light: ['#64748b', '#94a3b8'] } },
} satisfies ChartConfig;

const COMPETENCE_RADIAL_CONFIG = {
  Competence: { label: 'Overall Competency', colors: { light: ['#111111', '#444444'] } },
} satisfies ChartConfig;

export const InsightsDashboard: React.FC<InsightsDashboardProps> = ({
  profileCode,
  refreshTrigger = 0,
  isVisible = true,
  onCalibratePartA,
  onDrillPartA,
  onPracticeSketch,
  onOpenTodayToCalibrate,
  onNavigate,
}) => {
  const activeProfileCode = profileCode || getActiveProfileCode();
  const [data, setData] = useState<ReadinessInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);

  const loadInsights = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getReadinessInsights(toLocalIsoDate());
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load readiness insights.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInsights();
  }, [activeProfileCode, refreshTrigger]);

  useEffect(() => {
    if (isVisible) {
      void loadInsights();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible]);

  const derived = useMemo(() => {
    if (!data) return null;
    const { overview } = data;
    const gkPct =
      overview.present_gk_total > 0
        ? Math.round((overview.present_gk_practiced / overview.present_gk_total) * 100)
        : 0;

    const radialData = [
      { metric: 'Competence', value: Math.round(overview.overall_competence_score) },
    ];

    const pieData = data.level_distribution
      .filter((d) => d.count > 0)
      .map((d) => ({ bucket: d.label.replace(' Areas', ''), count: d.count }));

    const marksLostRows = data.part_a_chart
      .filter((r) => r.marks_lost > 0)
      .sort((a, b) => b.marks_lost - a.marks_lost)
      .map((r) => ({ ...r }));

    return { gkPct, radialData, pieData, marksLostRows };
  }, [data]);

  if (loading && !data) {
    return (
      <div className="juice-card p-8 animate-pulse space-y-4">
        <div className="h-7 w-72 bg-stone-200 rounded" />
        <div className="h-56 bg-stone-100 rounded-xl" />
      </div>
    );
  }

  if (error || !data || !derived) {
    return (
      <div className="juice-card p-6 border-rose-200 text-sm text-rose-800 space-y-3">
        <div>{error || 'Unable to compute Readiness & Insights.'}</div>
        <button type="button" onClick={loadInsights} className="juice-btn juice-btn-white text-xs px-3 py-1.5">
          Retry
        </button>
      </div>
    );
  }

  const { overview } = data;
  const activeDay = data.daily_roadmap[selectedDayIdx] || data.daily_roadmap[0];
  const gatPct = Math.round(overview.gat_readiness_pct ?? overview.overall_part_a_accuracy ?? 0);
  const catPct = Math.round(overview.cat_readiness_pct ?? 0);
  const paCal = overview.part_a_calibrated_count ?? 0;
  const paTotal = overview.part_a_total_count ?? 10;
  const pbCal = overview.part_b_calibrated_count ?? 0;
  const pbTotal = overview.part_b_total_count ?? 8;

  const handlePrioritySignalClick = (title: string) => {
    const low = title.toLowerCase();
    if (low.includes('uncalibrated')) {
      if (onOpenTodayToCalibrate) {
        onOpenTodayToCalibrate();
      } else {
        onNavigate('today');
      }
      return;
    }
    if (low.includes('gk')) {
      onNavigate('current_gk');
      return;
    }
    if (low.includes('sketch')) {
      onNavigate('generate');
      return;
    }
    const colonIdx = title.indexOf(':');
    if (colonIdx !== -1) {
      const cat = title.slice(colonIdx + 1).trim();
      const matched = [...data.weak_areas, ...data.needs_work_areas, ...data.strong_areas].find(
        (a) => a.category.toLowerCase() === cat.toLowerCase()
      );
      if (matched) {
        if (matched.track === 'part_b') onPracticeSketch(matched.category);
        else onDrillPartA(matched.category);
        return;
      }
    }
    onNavigate('today');
  };

  const handleActionArea = (area: InsightsAreaItem) => {
    if (area.track === 'part_b') {
      onPracticeSketch(area.category);
      return;
    }
    if (area.level === 'unassessed') {
      onCalibratePartA(area.category);
    } else {
      onDrillPartA(area.category);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dddddd] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-exam uppercase tracking-[0.14em] text-[#df2924] font-semibold">
            <Compass className="w-3.5 h-3.5" />
            Performance Intelligence &amp; Exam Competence Roadmap
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111111] mt-1">
            Readiness, Gaps &amp; Daily Roadmap
          </h1>
          <p className="text-sm text-[#555555] mt-1 max-w-2xl">
            Live breakdown of your strong areas, weak areas, needs-work skills, CBT score curve,
            and exactly what to tackle each day until NIFT &amp; CEED.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {overview.days_to_nift !== null && overview.days_to_nift >= 0 && (
            <span className="font-mono-exam text-xs font-semibold px-3 py-1.5 rounded-[10px] bg-white border border-[#111111] text-[#111111]">
              NIFT: {overview.days_to_nift}d left
            </span>
          )}
          {overview.days_to_ceed !== null && overview.days_to_ceed >= 0 && (
            <span className="font-mono-exam text-xs font-semibold px-3 py-1.5 rounded-[10px] bg-white border border-[#dddddd] text-[#111111]">
              CEED: {overview.days_to_ceed}d left
            </span>
          )}
          <button
            type="button"
            onClick={loadInsights}
            className="juice-btn juice-btn-white !h-9 !px-3 !text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </header>

      {/* Row 1: Overall Competency Solely + GAT & CAT Readiness + Headline Priority Signals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card 1: Overall Competency Solely */}
        <section className="lg:col-span-4 juice-featured-grid rounded-[18px] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-mono-exam uppercase tracking-[0.08em] text-[#666666] font-semibold">
                Overall Competency
              </div>
              <h2 className="text-lg font-bold text-[#111111] mt-0.5">{overview.competence_tier}</h2>
            </div>
            <span className="font-mono-exam text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-[#dddddd]">
              {overview.daily_hours}h/day
            </span>
          </div>

          <div className="relative flex flex-col items-center">
            <EvilRadialChart
              data={derived.radialData}
              nameKey="metric"
              config={COMPETENCE_RADIAL_CONFIG}
              variant="semi"
              max={100}
              innerRadius="68%"
              outerRadius="100%"
              className="h-[185px] w-full aspect-auto"
            >
              <EvilRadialChart.Tooltip variant="frosted-glass" />
              <EvilRadialChart.RadialBar dataKey="value" cornerRadius={8} barSize={16} />
            </EvilRadialChart>
            <div className="pointer-events-none absolute top-[62%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
              <div className="text-3xl font-bold font-mono-exam text-[#111111] leading-none">
                {Math.round(overview.overall_competence_score)}%
              </div>
              <div className="text-[10px] font-mono-exam uppercase tracking-wider text-[#666666] mt-1">
                Overall Competency
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center font-mono-exam text-[10.5px] pt-1">
            <div className="rounded-lg bg-white border border-[#dddddd] py-1.5 text-emerald-800 font-bold">
              {overview.strong_count} Strong
            </div>
            <div className="rounded-lg bg-white border border-[#dddddd] py-1.5 text-amber-800 font-bold">
              {overview.needs_work_count} Work
            </div>
            <div className="rounded-lg bg-white border border-[#dddddd] py-1.5 text-[#df2924] font-bold">
              {overview.weak_count} Weak
            </div>
            <div className="rounded-lg bg-white border border-[#dddddd] py-1.5 text-[#666666] font-bold">
              {overview.unassessed_count} Uncal
            </div>
          </div>
        </section>

        {/* Card 2: Dedicated GAT & CAT Readiness Section */}
        <section className="lg:col-span-4 juice-card p-5 flex flex-col justify-between gap-3.5">
          <div>
            <div className="text-[10.5px] font-mono-exam uppercase tracking-[0.08em] text-[#666666] font-semibold">
              Track Breakdown
            </div>
            <h2 className="text-lg font-bold text-[#111111] mt-0.5">GAT &amp; CAT Readiness</h2>
          </div>

          <div className="space-y-3 flex-1 flex flex-col justify-center">
            {/* GAT / Part A Track */}
            <button
              type="button"
              onClick={() => onNavigate('part_a')}
              className="w-full text-left rounded-xl border border-[#dddddd] bg-[#faf9f7] hover:border-[#111111] p-3.5 space-y-2 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#111111]">GAT / Part A Readiness</span>
                <span className="font-mono-exam text-sm font-bold text-[#111111]">{gatPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white border border-[#dddddd] overflow-hidden">
                <div
                  className="h-full bg-[#111111] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, gatPct))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-exam text-[#666666]">
                <span>{paCal}/{paTotal} sections calibrated</span>
                <span>{overview.overall_part_a_accuracy}% avg acc</span>
              </div>
            </button>

            {/* CAT / Part B Track */}
            <button
              type="button"
              onClick={() => onNavigate('generate')}
              className="w-full text-left rounded-xl border border-[#dddddd] bg-[#faf9f7] hover:border-[#111111] p-3.5 space-y-2 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#111111]">CAT / Part B Readiness</span>
                <span className="font-mono-exam text-sm font-bold text-[#df2924]">{catPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white border border-[#dddddd] overflow-hidden">
                <div
                  className="h-full bg-[#df2924] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, catPct))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-exam text-[#666666]">
                <span>{pbCal}/{pbTotal} sketch skills</span>
                <span>{overview.total_part_b_sketches} sketches logged</span>
              </div>
            </button>
          </div>
        </section>

        {/* Card 3: Intelligent Priority Signals (Main Headings Only + Interactive Calibration Navigation) */}
        <section className="lg:col-span-4 juice-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-mono-exam uppercase tracking-[0.08em] text-[#666666] font-semibold">
                Next Best Actions
              </div>
              <h2 className="text-lg font-bold text-[#111111] mt-0.5">Priority Signals</h2>
            </div>
            <Sparkles className="w-4 h-4 text-[#df2924]" />
          </div>

          <div className="space-y-2.5 flex-1 flex flex-col justify-center">
            {data.executive_insights.map((ins, i) => {
              const cls =
                ins.severity === 'critical'
                  ? 'bg-rose-50 border-rose-200 text-rose-950 hover:border-rose-400'
                  : ins.severity === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-950 hover:border-amber-400'
                    : ins.severity === 'positive'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950 hover:border-emerald-400'
                      : 'bg-[#eef4fa] border-[#c5d9ec] text-[#1e4d78] hover:border-[#2c5d8a]';
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => handlePrioritySignalClick(ins.title)}
                  className={`w-full text-left rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${cls}`}
                >
                  <span className="text-xs font-bold leading-snug">{ins.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-80" />
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 2: Part A Accuracy vs 75% Exam Target Bar Chart + Part B Sketching Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 juice-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111111]">
                Part A Section Accuracy vs 75% Competence Threshold
              </h2>
              <p className="text-xs text-[#666666]">
                Black bar shows current accuracy; hatched red segment shows gap needed to reach 75%
              </p>
            </div>
            <span className="font-mono-exam text-[11px] px-2 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd]">
              {overview.total_part_a_graded} Qs graded
            </span>
          </div>

          <div className="h-[300px]">
            <EvilBarChart
              data={data.part_a_chart.map((r) => ({ ...r }))}
              config={PART_A_BAR_CONFIG}
              stackType="stacked"
              layout="horizontal"
              backgroundVariant="grid"
              barRadius={4}
              className="h-full w-full aspect-auto"
            >
              <EvilBarChart.Grid vertical horizontal={false} />
              <EvilBarChart.XAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#555555' }} />
              <EvilBarChart.YAxis
                dataKey="short_label"
                width={96}
                tick={{ fontSize: 11, fill: '#111111' }}
              />
              <EvilBarChart.Legend variant="square" align="right" verticalAlign="top" />
              <EvilBarChart.Tooltip variant="frosted-glass" />
              <ReferenceLine
                x={75}
                stroke="#16a34a"
                strokeDasharray="4 4"
                strokeWidth={1.5}
              />
              <EvilBarChart.Bar dataKey="accuracy" variant="duotone" enableHoverHighlight />
              <EvilBarChart.Bar dataKey="gap" variant="hatched" enableHoverHighlight />
            </EvilBarChart>
          </div>
        </section>

        <section className="lg:col-span-5 juice-card p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[#111111]">Part B &amp; CAT Sketching Balance Radar</h2>
            <p className="text-xs text-[#666666]">
              Based on logged timed sheets &amp; self-assessed difficulty across 8 drawing dimensions
            </p>
          </div>

          <div className="h-[305px]">
            <EvilRadarChart
              data={data.part_b_chart.map((r) => ({ ...r }))}
              config={PART_B_RADAR_CONFIG}
              backgroundVariant="dots"
              chartProps={{ outerRadius: '64%', margin: { top: 14, right: 28, bottom: 14, left: 28 } }}
              className="h-full w-full aspect-auto"
            >
              <EvilRadarChart.PolarGrid />
              <EvilRadarChart.PolarAngleAxis
                dataKey="short_label"
                tick={{ fill: '#222222', fontSize: 10.5 }}
              />
              <EvilRadarChart.PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9.5, fill: '#777777' }} />
              <EvilRadarChart.Tooltip variant="frosted-glass" />
              <EvilRadarChart.Radar dataKey="competence_pct" variant="filled" />
            </EvilRadarChart>
          </div>
        </section>
      </div>

      {/* Row 3: Reflection Chart + Marks Left Unrealized + Area Readiness Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 juice-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#111111]">All Practice, Mock Test &amp; CBT Reflection Chart</h2>
              <p className="text-xs text-[#666666]">
                Chronological Net Score % vs Accuracy % across Drills, Current GK, CBT &amp; CAT
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-[#111111]" />
          </div>

          {data.attempt_trend.length === 0 ? (
            <div className="h-[230px] border border-dashed border-[#dddddd] rounded-xl flex flex-col items-center justify-center text-center p-6 space-y-2">
              <div className="text-xs font-semibold text-[#111111]">No question attempts recorded yet</div>
              <p className="text-xs text-[#666666] max-w-sm">
                Practice any topic question, Current GK sprint, Calibration, or Mock Test to populate your reflection curve.
              </p>
            </div>
          ) : (
            <div className="h-[230px]">
              <EvilComposedChart
                data={data.attempt_trend.map((r) => ({ ...r }))}
                config={TREND_CONFIG}
                curveType="monotone"
                className="h-full w-full aspect-auto"
              >
                <EvilComposedChart.Grid vertical={false} />
                <EvilComposedChart.XAxis dataKey="label" tick={{ fontSize: 10.5, fill: '#555555' }} />
                <EvilComposedChart.YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#555555' }} />
                <EvilComposedChart.Legend variant="square" align="right" verticalAlign="top" />
                <EvilComposedChart.Tooltip variant="frosted-glass" />
                <EvilComposedChart.Bar dataKey="score_pct" variant="duotone" />
                <EvilComposedChart.Line dataKey="accuracy_pct" strokeVariant="solid" />
              </EvilComposedChart>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 juice-card p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[#111111]">Marks Left Unrealized by Section</h2>
            <p className="text-xs text-[#666666]">
              Negative penalties &amp; missed marks across CBT mocks, Topic Drills &amp; Current GK
            </p>
          </div>

          {derived.marksLostRows.length === 0 ? (
            <div className="h-[230px] border border-dashed border-[#dddddd] rounded-xl flex items-center justify-center text-xs text-[#666666] p-6 text-center">
              Zero unrealized marks recorded yet. Wrong or skipped answers in any Part A drill or Mock Test appear here.
            </div>
          ) : (
            <div className="h-[230px]">
              <EvilBarChart
                data={derived.marksLostRows}
                config={MARKS_LOST_CONFIG}
                layout="horizontal"
                barRadius={4}
                className="h-full w-full aspect-auto"
              >
                <EvilBarChart.Grid vertical horizontal={false} />
                <EvilBarChart.XAxis tick={{ fontSize: 11, fill: '#555555' }} />
                <EvilBarChart.YAxis
                  dataKey="short_label"
                  width={90}
                  tick={{ fontSize: 10.5, fill: '#111111' }}
                />
                <EvilBarChart.Tooltip variant="frosted-glass" />
                <EvilBarChart.Bar dataKey="marks_lost" variant="hatched" enableHoverHighlight />
              </EvilBarChart>
            </div>
          )}
        </section>

        <section className="lg:col-span-3 juice-card p-5 space-y-3 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#111111]">Area Distribution</h2>
            <p className="text-xs text-[#666666]">
              {overview.strong_count + overview.needs_work_count + overview.weak_count + overview.unassessed_count}{' '}
              tracked topics
            </p>
          </div>

          {derived.pieData.length > 0 ? (
            <EvilPieChart
              data={derived.pieData}
              dataKey="count"
              nameKey="bucket"
              config={DIST_PIE_CONFIG}
              className="h-[215px] w-full aspect-auto"
            >
              <EvilPieChart.Tooltip variant="frosted-glass" />
              <EvilPieChart.Pie
                variant="gradient"
                innerRadius="52%"
                outerRadius="84%"
                cornerRadius={5}
                paddingAngle={4}
                pieProps={{ cx: '50%', cy: '50%', isAnimationActive: false }}
              />
              <EvilPieChart.Legend variant="circle" verticalAlign="bottom" />
            </EvilPieChart>
          ) : (
            <div className="h-[215px] flex items-center justify-center text-xs text-[#777777]">
              No topic data yet.
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Strong Areas / Weak Areas / Needs Work & Uncalibrated Action Buckets */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Weak Areas */}
        <div className="juice-card p-5 space-y-3 border-rose-200/80">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-rose-900 inline-flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-[#df2924]" />
              Weak Areas ({data.weak_areas.length})
            </h3>
            <span className="text-[10.5px] font-mono-exam text-rose-700 font-semibold">Urgent</span>
          </div>
          {data.weak_areas.length === 0 ? (
            <p className="text-xs text-[#666666]">
              No weak areas flagged right now — keep calibrating remaining unassessed topics.
            </p>
          ) : (
            <div className="space-y-2">
              {data.weak_areas.map((a) => (
                <div key={`${a.track}:${a.category}`} className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111111]">{a.category}</span>
                    <span className="font-mono-exam text-[11px] font-bold text-[#df2924]">
                      {a.accuracy !== null ? `${a.accuracy}%` : `${a.attempted_count} logs`}
                    </span>
                  </div>
                  <p className="text-[11px] text-rose-950/80">{a.note}</p>
                  <button
                    type="button"
                    onClick={() => handleActionArea(a)}
                    className="text-[11px] font-bold text-[#df2924] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    Fix This Now <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Needs Work & Uncalibrated */}
        <div className="juice-card p-5 space-y-3 border-amber-200/80">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-950 inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Needs Work &amp; Uncalibrated ({data.needs_work_areas.length + data.unassessed_areas.length})
            </h3>
            <span className="text-[10.5px] font-mono-exam text-amber-800 font-semibold">Build to 75%+</span>
          </div>
          <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {[...data.needs_work_areas, ...data.unassessed_areas].map((a) => (
              <div
                key={`${a.track}:${a.category}`}
                className="p-3 rounded-xl bg-[#faf9f7] border border-[#dddddd] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111111]">{a.category}</span>
                  <span
                    className={`font-mono-exam text-[10.5px] font-semibold px-1.5 py-0.5 rounded border ${
                      a.level === 'moderate'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : 'bg-stone-100 text-stone-700 border-stone-200'
                    }`}
                  >
                    {a.level === 'moderate'
                      ? a.accuracy !== null
                        ? `${a.accuracy}%`
                        : `${a.attempted_count} logs`
                      : 'Uncalibrated'}
                  </span>
                </div>
                <p className="text-[11px] text-[#666666]">{a.note}</p>
                <button
                  type="button"
                  onClick={() => handleActionArea(a)}
                  className="text-[11px] font-bold text-[#111111] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {a.track === 'part_b'
                    ? 'Open Timed Sketch'
                    : a.level === 'unassessed'
                      ? 'Calibrate in 10m'
                      : 'Push Above 75%'}{' '}
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Strong Areas */}
        <div className="juice-card p-5 space-y-3 border-emerald-200/80">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-emerald-950 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Strong Areas ({data.strong_areas.length})
            </h3>
            <span className="text-[10.5px] font-mono-exam text-emerald-800 font-semibold">Maintain</span>
          </div>
          {data.strong_areas.length === 0 ? (
            <p className="text-xs text-[#666666]">
              Score ≥75% on calibrated Part A categories or log 3+ smooth sketches per category to unlock Strong status.
            </p>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {data.strong_areas.map((a) => (
                <div
                  key={`${a.track}:${a.category}`}
                  className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111111]">{a.category}</span>
                    <span className="font-mono-exam text-[11px] font-bold text-emerald-800">
                      {a.accuracy !== null ? `${a.accuracy}%` : `${a.attempted_count} logs`}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-950/80">{a.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Row 5: Intelligent Day-by-Day Roadmap Until Exam Date */}
      <section className="juice-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eeeeee] pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-exam uppercase tracking-wider text-[#666666]">
              <Calendar className="w-3.5 h-3.5 text-[#df2924]" />
              Adaptive Countdown Schedule ({data.daily_roadmap.length} Days Mapped)
            </div>
            <h2 className="text-lg font-bold text-[#111111] mt-0.5">
              Day-by-Day Plan Until Exam Date ({overview.daily_hours} hrs/day)
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('today')}
            className="juice-btn juice-btn-white !h-8 !px-3 !text-xs"
          >
            Open Today&apos;s Checklist →
          </button>
        </div>

        {/* Horizontal scrollable day selector strip */}
        <div className="flex gap-2 overflow-x-auto pb-2">
          {data.daily_roadmap.map((day, idx) => {
            const selected = idx === selectedDayIdx;
            const isExam = day.phase.includes('Exam Day');
            return (
              <button
                key={day.date_iso}
                type="button"
                onClick={() => setSelectedDayIdx(idx)}
                className={`shrink-0 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer min-w-[125px] ${
                  selected
                    ? 'bg-[#111111] border-[#111111] text-white'
                    : isExam
                      ? 'bg-rose-50 border-rose-300 text-rose-950 hover:border-[#111111]'
                      : 'bg-[#faf9f7] border-[#dddddd] text-[#111111] hover:border-[#111111]'
                }`}
              >
                <div className="text-xs font-bold">{day.day_label}</div>
                <div
                  className={`font-mono-exam text-[10px] mt-0.5 ${
                    selected ? 'text-stone-300' : 'text-[#666666]'
                  }`}
                >
                  {day.active_exam} • {day.allocated_minutes}m
                </div>
                <div
                  className={`text-[10px] font-semibold mt-1 truncate ${
                    selected ? 'text-amber-300' : isExam ? 'text-[#df2924]' : 'text-[#444444]'
                  }`}
                >
                  {day.phase}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Day Action Breakdown */}
        {activeDay && (
          <div className="rounded-2xl border border-[#dddddd] bg-[#faf9f7] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-exam text-[11px] font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                    {activeDay.date_iso}
                  </span>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white border border-[#dddddd] text-[#111111]">
                    {activeDay.phase}
                  </span>
                  {activeDay.days_to_nift !== null && activeDay.days_to_nift >= 0 && (
                    <span className="text-[11px] font-mono-exam text-[#555555]">
                      NIFT -{activeDay.days_to_nift}d
                    </span>
                  )}
                  {activeDay.days_to_ceed !== null && activeDay.days_to_ceed >= 0 && (
                    <span className="text-[11px] font-mono-exam text-[#555555]">
                      CEED -{activeDay.days_to_ceed}d
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-[#111111] mt-2">{activeDay.headline}</h3>
                <p className="text-xs text-[#555555] mt-0.5 inline-flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-[#df2924]" />
                  Goal: {activeDay.competence_goal}
                </p>
              </div>
              <div className="font-mono-exam text-xs font-bold text-[#111111]">
                {activeDay.allocated_minutes} mins planned
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeDay.blocks.map((b, bIdx) => (
                <div key={bIdx} className="bg-white border border-[#dddddd] rounded-xl p-3.5 flex flex-col justify-between gap-2.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-mono-exam font-bold uppercase px-2 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd]">
                        {b.exam} • {b.minutes}m
                      </span>
                      <span className="text-[11px] font-semibold text-[#666666]">{b.category}</span>
                    </div>
                    <div className="text-sm font-bold text-[#111111] mt-1.5">{b.title}</div>
                    <p className="text-xs text-[#555555] mt-1 leading-snug">{b.action_hint}</p>
                  </div>
                  <div className="pt-1">
                    {b.track === 'gk' ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('current_gk')}
                        className="text-xs font-bold text-[#1e4d78] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        Launch Current GK <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : b.track === 'part_a' && b.category !== 'Saved Questions' ? (
                      <button
                        type="button"
                        onClick={() =>
                          b.title.toLowerCase().includes('calibration')
                            ? onCalibratePartA(b.category)
                            : onDrillPartA(b.category)
                        }
                        className="text-xs font-bold text-[#df2924] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        Start {b.category} <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : b.track === 'part_b' ? (
                      <button
                        type="button"
                        onClick={() => onPracticeSketch(b.category)}
                        className="text-xs font-bold text-[#111111] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        Open Sketch Prompt <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : b.track === 'cbt' ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('part_a')}
                        className="text-xs font-bold text-[#111111] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        Open Part A CBT <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
