import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type {
  AppSettings,
  Forecast2027PatternsResponse,
  GeneratedQuestion,
} from '../types';
import { QuestionDisplay } from './QuestionDisplay';

interface Forecast2027Props {
  settings: AppSettings;
  llmConnected: boolean;
}

export const Forecast2027: React.FC<Forecast2027Props> = ({
  settings,
  llmConnected,
}) => {
  const [subTab, setSubTab] = useState<'studio' | 'deck' | 'reference'>('studio');

  // Pattern metadata + persisted 2027 questions
  const [meta, setMeta] = useState<Forecast2027PatternsResponse | null>(null);
  const [deck, setDeck] = useState<GeneratedQuestion[]>([]);
  const [loadingDeck, setLoadingDeck] = useState(true);

  // Generation controls
  const [selectedPattern, setSelectedPattern] = useState<string>('auto');
  const [count, setCount] = useState<number>(1);
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard' | 'Mixed'>('Medium');
  const [timeMinutes, setTimeMinutes] = useState<number>(30);
  const [customFocus, setCustomFocus] = useState<string>('');

  // Generation state
  const [generating, setGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [batch, setBatch] = useState<GeneratedQuestion[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  // Deck filter
  const [deckFilterPattern, setDeckFilterPattern] = useState<string>('');

  const loadData = async () => {
    setLoadingDeck(true);
    try {
      const [patternsRes, questionsRes] = await Promise.all([
        api.getForecast2027Patterns(),
        api.listForecast2027Questions(150),
      ]);
      setMeta(patternsRes);
      setDeck(questionsRes);
    } catch {
      // keep existing UI usable offline
    } finally {
      setLoadingDeck(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [generating]);

  const handleGenerate = async (overrideCount?: number, overridePattern?: string) => {
    const targetCount = overrideCount ?? count;
    const targetPattern = overridePattern ?? selectedPattern;

    setGenerating(true);
    setError(null);
    setWarnings([]);
    try {
      const res = await api.generateForecast2027Questions({
        pattern_id: targetPattern === 'auto' ? null : targetPattern,
        count: targetCount,
        difficulty,
        time_minutes: timeMinutes,
        custom_focus: customFocus.trim() || null,
      });
      setBatch(res.questions);
      setWarnings(res.warnings);
      setActiveIdx(0);
      setSubTab('studio');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate 2027 forecast questions.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteFromDeck = async (id: string) => {
    await api.deleteForecast2027Question(id);
    setBatch((prev) => prev.filter((q) => q.id !== id));
    await loadData();
  };

  const openFromDeck = (q: GeneratedQuestion) => {
    setBatch([q]);
    setActiveIdx(0);
    setSubTab('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeQuestion = batch[activeIdx] || null;

  const filteredDeck = deck.filter((q) => {
    if (!deckFilterPattern) return true;
    return q.forecast_meta?.pattern_id === deckFilterPattern;
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4E1DA] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#78716C]">
            Calibrated on 2026 Q1–Q5 &amp; 235 Past NID M.Des Prompts
          </p>
          <h1 className="font-serif-editorial text-3xl font-medium text-[#18181B] mt-1">
            NID 2027 Forecast
          </h1>
          <p className="text-sm text-[#57534E] mt-1 max-w-2xl">
            Generates a true variety mix across {meta?.patterns.length || 10} authentic NID M.Des question styles—in plain,
            open-ended NID English without repetition—paired with tailor-made answer prompts.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#D8D4CB] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab('studio')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'studio' ? 'bg-[#1E3A5F] text-white' : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            2027 Predictor
          </button>
          <button
            type="button"
            onClick={() => setSubTab('deck')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'deck' ? 'bg-[#1E3A5F] text-white' : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            2027 Deck ({deck.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reference')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'reference' ? 'bg-[#1E3A5F] text-white' : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            2026 DNA (Q1–Q5)
          </button>
        </div>
      </header>

      {/* TAB 1: 2027 PREDICTOR STUDIO */}
      {subTab === 'studio' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E4E1DA] rounded-xl p-5 sm:p-6 space-y-5 shadow-xs">
            {/* Quick presets + anti-duplication badge */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEAE4] pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCount(1);
                    setSelectedPattern('auto');
                    handleGenerate(1, 'auto');
                  }}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] disabled:opacity-60 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Quick Generate 1 Probable Q
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCount(5);
                    setSelectedPattern('auto');
                    handleGenerate(5, 'auto');
                  }}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] bg-[#F7F9FC] hover:bg-[#EEF2F8] disabled:opacity-60 cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Generate Full 5-Q 2027 Mock Set (Varied Mix)
                </button>
              </div>

              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
                <ShieldCheck className="w-3.5 h-3.5" />
                Anti-Repetition Guard Active ({5 + deck.length} prompts tracked)
              </div>
            </div>

            {/* Configuration controls */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                  NID M.Des Question Pattern
                </label>
                <select
                  value={selectedPattern}
                  onChange={(e) => setSelectedPattern(e.target.value)}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-[#D8D4CB] bg-white font-medium"
                >
                  <option value="auto">
                    Auto-Mix All {meta?.patterns.length || 10} NID Styles (Varied Exam Rotation)
                  </option>
                  {meta?.patterns.map((p) => (
                    <option key={p.pattern_id} value={p.pattern_id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                  Questions
                </label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full font-mono-exam text-xs px-3 py-2 rounded-lg border border-[#D8D4CB] bg-white"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Question' : 'Questions'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                  Time / Q (min)
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-2.5" />
                  <input
                    type="number"
                    min={15}
                    max={60}
                    step={5}
                    value={timeMinutes}
                    onChange={(e) =>
                      setTimeMinutes(Math.max(15, Math.min(60, Number(e.target.value) || 30)))
                    }
                    className="w-full font-mono-exam text-xs pl-8 pr-2.5 py-2 rounded-lg border border-[#D8D4CB] bg-white"
                  />
                </div>
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'Easy' | 'Medium' | 'Hard' | 'Mixed')}
                  className="w-full text-xs px-3 py-2 rounded-lg border border-[#D8D4CB] bg-white font-medium"
                >
                  <option value="Mixed">Mixed (Exam Realistic)</option>
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-8">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                  Optional 2027 Context Nudge (leave blank for full surprise)
                </label>
                <input
                  type="text"
                  value={customFocus}
                  onChange={(e) => setCustomFocus(e.target.value)}
                  placeholder="e.g., UPI digital divide, summer heatwave workers, monsoon metro commute..."
                  className="w-full text-xs px-3 py-2 rounded-lg border border-[#D8D4CB] bg-white"
                />
              </div>
              <div className="md:col-span-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleGenerate()}
                  disabled={generating}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg bg-[#18181B] text-white text-xs font-semibold hover:bg-[#27272A] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Synthesizing ({settings.model || 'LLM'})… {elapsedSec}s
                    </>
                  ) : (
                    <>
                      <Target className="w-4 h-4" />
                      Generate {count === 1 ? '1 Forecast Prompt' : `${count} Non-Repeating Prompts`}
                    </>
                  )}
                </button>
              </div>
            </div>

            {!llmConnected && (
              <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
                AI engine is offline/reconnecting. You can still review and practice all saved questions in the{' '}
                <button
                  type="button"
                  onClick={() => setSubTab('deck')}
                  className="font-semibold underline cursor-pointer"
                >
                  2027 Deck
                </button>{' '}
                and inspect the 2026 DNA reference.
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 flex items-start gap-3 text-sm text-rose-900">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">Forecast generation failed</div>
                <p className="text-xs leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 space-y-1 text-xs text-amber-950">
              {warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {batch.length > 1 && (
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#18181B]">
                  2027 Paper Set: Question {activeIdx + 1} of {batch.length}
                </span>
                <span className="text-[#78716C]">
                  Each question tests a distinct NID pattern and everyday world
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {batch.map((q, i) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveIdx(i)}
                    className={`text-xs px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                      i === activeIdx
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-semibold'
                        : 'bg-[#FAF9F6] text-[#44403C] border-[#E4E1DA] hover:bg-stone-100'
                    }`}
                  >
                    Q{i + 1}: {q.forecast_meta?.pattern_id.split('_')[0] || q.category}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeQuestion ? (
            <QuestionDisplay
              question={activeQuestion}
              questionNumber={activeIdx + 1}
              totalInBatch={batch.length}
              onRegenerate={() =>
                handleGenerate(1, activeQuestion.forecast_meta?.pattern_id || selectedPattern)
              }
              regenerating={generating}
              onSaveToggle={(updated) => {
                setBatch((prev) => prev.map((q, idx) => (idx === activeIdx ? updated : q)));
                loadData();
              }}
            />
          ) : (
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[#FAF9F6] border border-[#E4E1DA] flex items-center justify-center mx-auto text-[#1E3A5F]">
                <Target className="w-5 h-5" />
              </div>
              <h2 className="font-serif-editorial text-2xl font-medium text-[#18181B]">
                Ready for 2027 NID Practice
              </h2>
              <p className="text-sm text-[#57534E] max-w-lg mx-auto leading-relaxed">
                Click <strong>Quick Generate 1 Probable Q</strong> or <strong>Generate Full 5-Q 2027 Mock Set</strong>{' '}
                to create fresh questions calibrated on 2026 Q1–Q5 with AIR-2 inspired visual sheet prompts.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PERSISTED 2027 QUESTION DECK */}
      {subTab === 'deck' && (
        <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-editorial text-xl font-medium">
                Generated 2027 Forecast Deck
              </h2>
              <p className="text-xs text-[#78716C]">
                All questions generated here are stored in SQLite and automatically excluded from future runs to avoid repeats.
              </p>
            </div>

            <select
              value={deckFilterPattern}
              onChange={(e) => setDeckFilterPattern(e.target.value)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white"
            >
              <option value="">All {meta?.patterns.length || 10} NID Styles ({deck.length})</option>
              {meta?.patterns.map((p) => (
                <option key={p.pattern_id} value={p.pattern_id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {loadingDeck ? (
            <div className="py-10 text-center text-xs text-[#78716C]">Loading 2027 forecast deck...</div>
          ) : filteredDeck.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-[#D8D4CB] rounded-lg space-y-2">
              <p className="text-sm text-[#57534E]">No 2027 forecast questions generated yet.</p>
              <p className="text-xs text-[#78716C]">
                Switch to 2027 Predictor and generate your first question or 5-question paper.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEAE4]">
              {filteredDeck.map((q) => (
                <div key={q.id} className="py-4 flex items-start justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => openFromDeck(q)}
                    className="text-left space-y-1.5 flex-1 min-w-0 cursor-pointer group"
                  >
                    <div className="text-sm font-medium text-[#18181B] group-hover:text-[#1E3A5F]">
                      {q.title}
                    </div>
                    <p className="text-xs text-[#57534E] line-clamp-2">{q.scenario}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#78716C]">
                      <span className="px-2 py-0.5 rounded bg-[#F7F9FC] border border-[#1E3A5F]/20 text-[#1E3A5F] font-medium">
                        {q.forecast_meta?.pattern_label || q.category}
                      </span>
                      {q.forecast_meta && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono-exam">
                          {q.forecast_meta.novelty_score.toFixed(0)}% unique
                        </span>
                      )}
                      <span>{q.difficulty}</span>
                      <span>{q.time_minutes}m</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteFromDeck(q.id)}
                    className="p-1.5 rounded text-[#78716C] hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                    title="Delete from 2027 deck"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: 2026 DNA REFERENCE */}
      {subTab === 'reference' && (
        <div className="space-y-4">
          <div className="bg-[#FAF9F6] border border-[#E4E1DA] rounded-xl p-5 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#1E3A5F] shrink-0 mt-0.5" />
            <div className="text-xs text-[#44403C] space-y-1 leading-relaxed">
              <div className="font-semibold text-[#18181B]">
                How 2026 Q1–Q5 & AIR-2 Answers Calibrate This Tab
              </div>
              <p>
                Every prompt generated in <strong>NID 2027 Forecast</strong> avoids the rigid product-checklist feel of CEED
                and models itself on these five observed NID M.Des question forms—while strictly blocking topic overlap
                with these 2026 examples.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {meta?.benchmark_2026.map((bm) => (
              <div key={bm.q_num} className="bg-white border border-[#E4E1DA] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-exam text-xs font-semibold px-2.5 py-1 rounded bg-[#1E3A5F] text-white">
                      {bm.q_num}
                    </span>
                    <h3 className="font-serif-editorial text-lg font-medium text-[#18181B]">
                      {bm.title}
                    </h3>
                  </div>
                  <span className="font-mono-exam text-[11px] px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                    {bm.pattern_id}
                  </span>
                </div>

                <p className="text-xs text-[#27272A] bg-[#FAF9F6] border border-[#ECEAE4] rounded-lg p-3 whitespace-pre-line leading-relaxed">
                  {bm.exact_prompt}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="border border-[#E4E1DA] rounded-lg p-3 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                      Why NID ≠ CEED
                    </div>
                    <p className="text-[#44403C] leading-snug">{bm.why_nid_not_ceed}</p>
                  </div>
                  <div className="border border-[#E4E1DA] rounded-lg p-3 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                      AIR-2 Conceptual Approach
                    </div>
                    <p className="text-[#44403C] leading-snug">{bm.answer_concept}</p>
                  </div>
                  <div className="border border-[#E4E1DA] rounded-lg p-3 space-y-1">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                      Visual Sheet Grammar
                    </div>
                    <p className="text-[#44403C] leading-snug">{bm.answer_visual_grammar}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
