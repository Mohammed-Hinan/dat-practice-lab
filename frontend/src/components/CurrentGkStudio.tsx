import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Globe,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { EvilBarChart } from '@/components/evilcharts/charts/recharts-bar-chart';
import { type ChartConfig } from '@/components/evilcharts/ui/recharts-chart';
import {
  api,
  formatDuration,
  getActiveProfileCode,
  loadLocalSavedItems,
  toggleLocalSavedItem,
} from '../api';
import { QuestionPromptText } from './QuestionPromptText';
import type { PartAQuestionProgressItem, PresentGkOverview, PresentGkQuestion } from '../types';

interface CurrentGkStudioProps {
  profileCode?: string;
  onDataChanged?: () => void;
}

const GK_DNA_CHART_CONFIG = {
  past_count: {
    label: 'Past Exam Questions',
    colors: { light: ['#111111', '#444444'] },
  },
} satisfies ChartConfig;

function stripPrefix(text: string): string {
  return String(text || '')
    .replace(/^\s*(?:\(?[A-Da-d]\)?[\.\)\:\-]\s+)/, '')
    .trim();
}

export const CurrentGkStudio: React.FC<CurrentGkStudioProps> = ({
  profileCode,
  onDataChanged,
}) => {
  const activeProfileCode = profileCode || getActiveProfileCode();
  const [data, setData] = useState<PresentGkOverview | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, PartAQuestionProgressItem>>({});
  const [savedIds, setSavedIds] = useState<Set<string>>(
    () => new Set(loadLocalSavedItems(activeProfileCode).part_a_ids)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCluster, setSelectedCluster] = useState<string>('ALL');
  const [mode, setMode] = useState<'browse' | 'sprint'>('browse');

  // Browse card responses
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});

  // 80s-per-Q timed sprint mode
  const [sprintQs, setSprintQs] = useState<PresentGkQuestion[]>([]);
  const [sprintIdx, setSprintIdx] = useState(0);
  const [sprintSecLeft, setSprintSecLeft] = useState(80);
  const [sprintDone, setSprintDone] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [gkRes, progRes, savedRes] = await Promise.all([
        api.getPresentGkOverview(),
        api.getPartAProgress(),
        api.getSavedItems().catch(() => null),
      ]);
      setData(gkRes);
      setProgressMap(progRes.by_question || {});
      if (savedRes) {
        setSavedIds(new Set(savedRes.part_a_ids || []));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Current GK section.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [activeProfileCode]);

  useEffect(() => {
    if (mode !== 'sprint' || sprintDone || sprintQs.length === 0) return;
    const curQ = sprintQs[sprintIdx];
    if (!curQ || checked[curQ.id]) return;

    const id = window.setInterval(() => {
      setSprintSecLeft((s) => {
        if (s <= 1) {
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [mode, sprintDone, sprintIdx, sprintQs, checked]);

  const filteredQuestions = useMemo(() => {
    if (!data) return [];
    if (selectedCluster === 'ALL') return data.questions;
    return data.questions.filter((q) => q.gk_cluster === selectedCluster);
  }, [data, selectedCluster]);

  const handleToggleSave = async (qid: string) => {
    const nextSaved = !savedIds.has(qid);
    setSavedIds((prev) => {
      const copy = new Set(prev);
      if (nextSaved) copy.add(qid);
      else copy.delete(qid);
      return copy;
    });
    toggleLocalSavedItem('part_a', qid, nextSaved, activeProfileCode);
    try {
      await api.toggleSavedItem({ item_type: 'part_a', item_id: qid, saved: nextSaved });
    } catch {
      // non-fatal
    }
  };

  const handleCheckAnswer = async (q: PresentGkQuestion) => {
    const ua = (answers[q.id] || '').trim().toUpperCase();
    const isCorrect = ua.length > 0 && ua === q.correct_answer.trim().toUpperCase();
    const status: 'correct' | 'wrong' | 'revealed' = !ua
      ? 'revealed'
      : isCorrect
        ? 'correct'
        : 'wrong';

    setChecked((prev) => ({ ...prev, [q.id]: true }));
    const item: PartAQuestionProgressItem = {
      question_id: q.id,
      category: q.category || 'GK, Culture, Textiles & Current Affairs',
      status,
      last_answer: ua,
    };
    setProgressMap((prev) => ({ ...prev, [q.id]: item }));

    try {
      await api.savePartAProgress([item]);
      const fresh = await api.getPresentGkOverview();
      setData(fresh);
      onDataChanged?.();
    } catch {
      // keep optimistic UI state
    }
  };

  const startSprint = () => {
    const base = [...filteredQuestions];
    // Unattempted / wrong first, then rest
    base.sort((a, b) => {
      const pa = progressMap[a.id]?.status === 'correct' ? 1 : 0;
      const pb = progressMap[b.id]?.status === 'correct' ? 1 : 0;
      return pa - pb;
    });
    const picked = base.slice(0, 10);
    if (picked.length === 0) return;
    setSprintQs(picked);
    setSprintIdx(0);
    setSprintSecLeft(80);
    setSprintDone(false);
    setMode('sprint');
  };

  if (loading && !data) {
    return (
      <div className="juice-card p-8 animate-pulse space-y-4">
        <div className="h-7 w-72 bg-stone-200 rounded" />
        <div className="h-44 bg-stone-100 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="juice-card p-6 border-rose-200 text-sm text-rose-800 space-y-3">
        <div>{error || 'Unable to load Present-Context GK.'}</div>
        <button type="button" onClick={loadData} className="juice-btn juice-btn-white text-xs px-3 py-1.5">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dddddd] pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-exam uppercase tracking-[0.14em] text-[#df2924] font-semibold">
            <Globe className="w-3.5 h-3.5" />
            2025–2026 Current Context • Built from {data.total_past_gk} Past GK Questions
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111111] mt-1">
            Current GK &amp; Craft Context (2026–27)
          </h1>
          <p className="text-sm text-[#555555] mt-1 max-w-2xl">
            Modeled directly on NIFT &amp; CEED GK DNA — GI-tagged textiles, recent UNESCO sites,
            Pritzker &amp; Booker laureates, ISRO milestones, and 2025–26 sports &amp; global summits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-2 rounded-[10px] bg-white border border-[#dddddd] text-xs font-mono-exam">
            Mastered:{' '}
            <strong className="text-[#111111]">
              {data.correct_count}/{data.total_present_gk}
            </strong>{' '}
            <span className="text-[#777777]">({data.practiced_count} tried)</span>
          </div>
          {mode === 'browse' ? (
            <button
              type="button"
              onClick={startSprint}
              className="juice-btn juice-btn-primary text-xs px-4 py-2"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Start 10-Q Present GK Sprint
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMode('browse')}
              className="juice-btn juice-btn-white text-xs px-3.5 py-2"
            >
              ← Back to GK Library
            </button>
          )}
        </div>
      </header>

      {/* Past NIFT/CEED GK DNA Breakdown + Cluster Filter */}
      {mode === 'browse' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: EvilBarChart of Historical GK DNA */}
          <section className="lg:col-span-6 juice-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111111]">
                  What Past NIFT &amp; CEED GK Actually Tests ({data.total_past_gk} Qs)
                </h2>
                <p className="text-xs text-[#666666]">
                  Empirical theme weights across 2016–2025 papers guiding this 2026–27 bank
                </p>
              </div>
              <button
                type="button"
                onClick={loadData}
                className="p-1.5 rounded-lg border border-[#dddddd] hover:border-[#111111] cursor-pointer"
                title="Refresh stats"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#555555]" />
              </button>
            </div>

            <div className="h-[220px]">
              <EvilBarChart
                data={data.past_gk_dna.map((d) => ({ ...d }))}
                config={GK_DNA_CHART_CONFIG}
                layout="horizontal"
                backgroundVariant="dots"
                barRadius={4}
                className="h-full w-full aspect-auto"
              >
                <EvilBarChart.Grid vertical horizontal={false} />
                <EvilBarChart.XAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#555555' }} />
                <EvilBarChart.YAxis
                  dataKey="theme"
                  width={170}
                  tick={{ fontSize: 11, fill: '#111111' }}
                />
                <EvilBarChart.Tooltip variant="frosted-glass" />
                <EvilBarChart.Bar dataKey="past_count" variant="duotone" enableHoverHighlight />
              </EvilBarChart>
            </div>
          </section>

          {/* Right: Present-Context Clusters Selector */}
          <section className="lg:col-span-6 juice-card p-5 space-y-3 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#111111]">
                2026–27 Present-Context GK Clusters ({data.total_present_gk} Curated Qs)
              </h2>
              <p className="text-xs text-[#666666]">
                Click any cluster to focus revision before exam day
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedCluster('ALL')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  selectedCluster === 'ALL'
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#dddddd] bg-[#faf9f7] hover:border-[#111111] text-[#111111]'
                }`}
              >
                <div className="text-xs font-bold">All Present-Context Clusters</div>
                <div
                  className={`font-mono-exam text-[11px] mt-1 ${
                    selectedCluster === 'ALL' ? 'text-stone-300' : 'text-[#666666]'
                  }`}
                >
                  {data.correct_count} correct • {data.total_present_gk} Qs
                </div>
              </button>

              {data.clusters.map((cl) => {
                const active = selectedCluster === cl.cluster;
                return (
                  <button
                    key={cl.cluster}
                    type="button"
                    onClick={() => setSelectedCluster(cl.cluster)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#111111] bg-[#111111] text-white'
                        : 'border-[#dddddd] bg-[#faf9f7] hover:border-[#111111] text-[#111111]'
                    }`}
                  >
                    <div className="text-xs font-bold truncate">{cl.cluster}</div>
                    <div
                      className={`font-mono-exam text-[11px] mt-1 ${
                        active ? 'text-stone-300' : 'text-[#666666]'
                      }`}
                    >
                      {cl.correct}/{cl.total} mastered
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* MODE: 10-Q Rapid Present-Context GK Sprint (80s timer per Q) */}
      {mode === 'sprint' && sprintQs.length > 0 && (
        <section className="juice-card p-6 space-y-5 max-w-3xl mx-auto">
          {sprintDone ? (
            <div className="text-center space-y-4 py-4">
              <div className="text-xs font-mono-exam uppercase tracking-widest text-[#666666]">
                Sprint Complete
              </div>
              <h2 className="text-2xl font-bold text-[#111111]">
                Score:{' '}
                {
                  sprintQs.filter(
                    (q) =>
                      (answers[q.id] || '').trim().toUpperCase() === q.correct_answer.trim().toUpperCase()
                  ).length
                }{' '}
                / {sprintQs.length}
              </h2>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={startSprint}
                  className="juice-btn juice-btn-primary text-xs px-4 py-2"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Run Another Sprint
                </button>
                <button
                  type="button"
                  onClick={() => setMode('browse')}
                  className="juice-btn juice-btn-white text-xs px-4 py-2"
                >
                  Review All Present GK
                </button>
              </div>
            </div>
          ) : (
            (() => {
              const q = sprintQs[sprintIdx];
              const ua = (answers[q.id] || '').trim();
              const isChecked = Boolean(checked[q.id]);
              const isRight =
                isChecked && ua.toUpperCase() === q.correct_answer.trim().toUpperCase();
              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eeeeee] pb-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-exam text-xs font-bold px-2.5 py-0.5 rounded bg-[#111111] text-white">
                        Q{sprintIdx + 1} / {sprintQs.length}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd]">
                        {q.gk_cluster}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-mono-exam text-xs font-bold px-2.5 py-1 rounded border ${
                          sprintSecLeft <= 15
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-[#faf9f7] text-[#111111] border-[#dddddd]'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        {formatDuration(sprintSecLeft)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleSave(q.id)}
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer ${
                          savedIds.has(q.id)
                            ? 'bg-[#111111] border-[#111111] text-white'
                            : 'bg-white border-[#dddddd] text-[#111111]'
                        }`}
                      >
                        {savedIds.has(q.id) ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        {savedIds.has(q.id) ? 'Saved' : 'Save'}
                      </button>
                    </div>
                  </div>

                  <QuestionPromptText text={q.question_text} />

                  <div className="space-y-2">
                    {q.options.map((opt, idx) => {
                      const letter = ['A', 'B', 'C', 'D'][idx];
                      const selected = ua === letter;
                      const isOfficial = q.correct_answer.trim().toUpperCase() === letter;
                      let cls = selected
                        ? 'border-[#111111] bg-[#111111]/5'
                        : 'border-[#dddddd] hover:border-[#111111]';
                      if (isChecked) {
                        if (isOfficial) cls = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                        else if (selected) cls = 'border-rose-500 bg-rose-50 text-rose-950';
                      }
                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={isChecked}
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: letter }))}
                          className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left text-sm cursor-pointer disabled:cursor-default ${cls}`}
                        >
                          <span className="font-mono-exam font-bold text-xs px-1.5 py-0.5 rounded bg-white border border-[#D6D3CD] shrink-0">
                            {letter}
                          </span>
                          <span className="flex-1">{stripPrefix(opt)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#eeeeee]">
                    {!isChecked ? (
                      <button
                        type="button"
                        onClick={() => handleCheckAnswer(q)}
                        className="juice-btn juice-btn-primary text-xs px-4 py-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Check Answer
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold">
                        {isRight ? (
                          <span className="text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> Correct!
                          </span>
                        ) : (
                          <span className="text-rose-700 inline-flex items-center gap-1">
                            <XCircle className="w-4 h-4" /> Key: {q.correct_answer}
                          </span>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (sprintIdx + 1 >= sprintQs.length) {
                          setSprintDone(true);
                        } else {
                          setSprintIdx((i) => i + 1);
                          setSprintSecLeft(80);
                        }
                      }}
                      className="juice-btn juice-btn-white text-xs px-4 py-2"
                    >
                      {sprintIdx + 1 >= sprintQs.length ? 'Finish Sprint' : 'Next Question →'}
                    </button>
                  </div>

                  {isChecked && (
                    <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-3.5 text-xs leading-relaxed text-[#222222]">
                      <strong className="text-[#111111]">Context &amp; Solution: </strong>
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </section>
      )}

      {/* MODE: Browse Present-Context GK Question List */}
      {mode === 'browse' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between text-xs text-[#666666]">
            <span>
              Showing <strong className="text-[#111111]">{filteredQuestions.length}</strong>{' '}
              present-context GK questions
              {selectedCluster !== 'ALL' ? ` in "${selectedCluster}"` : ''}
            </span>
          </div>

          <div className="space-y-4">
            {filteredQuestions.map((q, idx) => {
              const ua = (answers[q.id] || '').trim();
              const isChecked = Boolean(checked[q.id]);
              const isRight =
                isChecked && ua.toUpperCase() === q.correct_answer.trim().toUpperCase();
              const prior = progressMap[q.id];

              return (
                <div key={q.id} className="juice-card p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-exam text-xs font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[#eef4fa] text-[#1e4d78] border border-[#c5d9ec]">
                        {q.gk_cluster || q.subtopic}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                        {q.exam} 2026–27
                      </span>
                      {prior && (
                        <span
                          className={`text-[10.5px] font-bold px-2 py-0.5 rounded border ${
                            prior.status === 'correct'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : prior.status === 'wrong'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-stone-100 text-stone-700 border-stone-200'
                          }`}
                        >
                          {prior.status === 'correct'
                            ? '✓ Mastered'
                            : prior.status === 'wrong'
                              ? '✗ Missed Earlier'
                              : '👁 Viewed'}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleSave(q.id)}
                      className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border cursor-pointer ${
                        savedIds.has(q.id)
                          ? 'bg-[#111111] border-[#111111] text-white'
                          : 'bg-white border-[#dddddd] text-[#111111]'
                      }`}
                    >
                      {savedIds.has(q.id) ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                      {savedIds.has(q.id) ? 'Saved' : 'Save'}
                    </button>
                  </div>

                  <QuestionPromptText text={q.question_text} />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, oIdx) => {
                      const letter = ['A', 'B', 'C', 'D'][oIdx];
                      const selected = ua === letter;
                      const isOfficial = q.correct_answer.trim().toUpperCase() === letter;
                      let cls = selected
                        ? 'border-[#111111] bg-[#111111]/5'
                        : 'border-[#dddddd] hover:border-[#111111]';
                      if (isChecked) {
                        if (isOfficial) cls = 'border-emerald-500 bg-emerald-50 text-emerald-950';
                        else if (selected) cls = 'border-rose-500 bg-rose-50 text-rose-950';
                      }
                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={isChecked}
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: letter }))}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left text-xs sm:text-sm cursor-pointer disabled:cursor-default ${cls}`}
                        >
                          <span className="font-mono-exam font-bold text-xs px-1.5 py-0.5 rounded bg-white border border-[#D6D3CD] shrink-0">
                            {letter}
                          </span>
                          <span className="flex-1">{stripPrefix(opt)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    {!isChecked ? (
                      <button
                        type="button"
                        onClick={() => handleCheckAnswer(q)}
                        className="juice-btn juice-btn-primary text-xs px-3.5 py-1.5"
                      >
                        Check Answer &amp; Explanation
                      </button>
                    ) : (
                      <div className="text-xs font-bold">
                        {isRight ? (
                          <span className="text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Correct ({q.correct_answer})
                          </span>
                        ) : (
                          <span className="text-rose-700 inline-flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" /> Correct Answer: {q.correct_answer}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {isChecked && (
                    <div className="bg-[#f7f6f4] border border-[#dddddd] rounded-lg p-3 text-xs leading-relaxed text-[#222222]">
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
