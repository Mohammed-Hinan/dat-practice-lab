import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Loader2,
  MonitorCheck,
  PenTool,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import type {
  AppSettings,
  DifficultyLevel,
  GeneratedQuestion,
  GenerationMode,
  NavSection,
  PartACategorySummary,
  TaxonomyData,
} from '../types';
import { QuestionDisplay } from './QuestionDisplay';

interface QuestionGeneratorProps {
  taxonomy: TaxonomyData;
  settings: AppSettings;
  llmConnected: boolean;
  initialPreset?: { mode?: GenerationMode; categories?: string[]; themeId?: string | null } | null;
  onNavigate?: (target: NavSection) => void;
  onStartPartATopic?: (category: string) => void;
}

const COUNT_PRESETS = [1, 2, 3, 4, 5, 6];

export const QuestionGenerator: React.FC<QuestionGeneratorProps> = ({
  taxonomy,
  settings,
  llmConnected,
  initialPreset,
  onNavigate,
  onStartPartATopic,
}) => {
  const [activeTab, setActiveTab] = useState<'generate' | 'saved'>('generate');
  const [customOpen, setCustomOpen] = useState(false);

  // Common-paper equal practice settings
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    initialPreset?.categories && initialPreset.categories.length > 0
      ? initialPreset.categories
      : [...taxonomy.categories]
  );
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Medium');
  const [timeMinutes, setTimeMinutes] = useState<number>(15);
  const [count, setCount] = useState<number>(1);

  // Part A topic quick pills
  const [partACategories, setPartACategories] = useState<PartACategorySummary[]>([]);

  // Active set state
  const [generating, setGenerating] = useState(false);
  const [genElapsedSec, setGenElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [batch, setBatch] = useState<GeneratedQuestion[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  const seenTitlesRef = useRef<string[]>([]);

  // Saved library state
  const [savedQuestions, setSavedQuestions] = useState<GeneratedQuestion[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savedFilterCat, setSavedFilterCat] = useState('');
  const [viewingSaved, setViewingSaved] = useState<GeneratedQuestion | null>(null);

  const allCategoriesSelected = selectedCategories.length === taxonomy.categories.length;

  useEffect(() => {
    api
      .getPartACategories()
      .then(setPartACategories)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!generating) {
      setGenElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setGenElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [generating]);

  useEffect(() => {
    if (initialPreset?.categories && initialPreset.categories.length > 0) {
      setSelectedCategories(initialPreset.categories);
      setCustomOpen(true);
    }
  }, [initialPreset]);

  const loadSaved = async () => {
    setLoadingSaved(true);
    try {
      const list = await api.listGeneratedQuestions({
        saved_only: true,
        category: savedFilterCat || undefined,
      });
      setSavedQuestions(list);
    } catch {
      // keep existing
    } finally {
      setLoadingSaved(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'saved') {
      loadSaved();
    }
  }, [activeTab, savedFilterCat]);

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat]
    );
  };

  const selectAllEqual = () => {
    setSelectedCategories([...taxonomy.categories]);
  };

  const handleGenerate = async (
    excludeTitles: string[] = [],
    overrideCount?: number,
    overrideTime?: number
  ) => {
    const targetCount = overrideCount ?? count;
    const targetTime = overrideTime ?? timeMinutes;
    const isAllEqual = selectedCategories.length === taxonomy.categories.length;

    setError(null);
    setWarnings([]);
    setGenerating(true);
    try {
      const mergedExcludes = [...seenTitlesRef.current, ...excludeTitles].slice(-12);
      const res = await api.generateQuestions({
        mode: (isAllEqual ? 'balanced_random' : 'category') as GenerationMode,
        categories: isAllEqual ? [] : selectedCategories,
        programme_tags: [],
        active_profiles: ['general_nid_mdes'],
        difficulty,
        time_minutes: targetTime,
        count: targetCount,
        random_strategy: 'completely_balanced',
        exclude_titles: mergedExcludes,
      });
      setBatch(res.questions);
      setWarnings(res.warnings);
      setActiveIdx(0);
      const newTitles = res.questions.map((q) => q.title);
      seenTitlesRef.current = [...seenTitlesRef.current, ...newTitles].slice(-12);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Question generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateSingle = async () => {
    const current = batch[activeIdx];
    if (!current) return;

    if (batch.length === 1) {
      await handleGenerate([current.title], 1, current.time_minutes || 15);
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const res = await api.generateQuestions({
        mode: 'category',
        categories: [current.category],
        programme_tags: [],
        active_profiles: ['general_nid_mdes'],
        difficulty,
        time_minutes: timeMinutes,
        count: 1,
        random_strategy: 'completely_balanced',
        exclude_titles: [...seenTitlesRef.current, ...batch.map((q) => q.title)].slice(-12),
      });
      if (res.questions.length > 0) {
        const replacement = res.questions[0];
        const next = [...batch];
        next[activeIdx] = replacement;
        setBatch(next);
        seenTitlesRef.current = [...seenTitlesRef.current, replacement.title].slice(-12);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not replace question.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    await api.deleteGeneratedQuestion(id);
    if (viewingSaved?.id === id) setViewingSaved(null);
    loadSaved();
  };

  const activeQuestion = batch[activeIdx] || null;
  const totalSetMinutes = count * timeMinutes;

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4E1DA] pb-5">
        <div>
          <h1 className="font-serif-editorial text-3xl font-medium text-[#18181B]">
            Today&apos;s Practice
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Pick a focused session and start — no heavy setup required.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#D8D4CB] bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab('generate')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              activeTab === 'generate' ? 'bg-[#1E3A5F] text-white' : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            Practice
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              activeTab === 'saved' ? 'bg-[#1E3A5F] text-white' : 'text-[#57534E] hover:text-[#18181B]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Saved
          </button>
        </div>
      </header>

      {activeTab === 'saved' ? (
        <div className="space-y-4">
          {viewingSaved ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setViewingSaved(null);
                  loadSaved();
                }}
                className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
              >
                ← Back to Saved Questions
              </button>
              <QuestionDisplay
                question={viewingSaved}
                onSaveToggle={(u) => {
                  setViewingSaved(u);
                  loadSaved();
                }}
              />
            </div>
          ) : (
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-serif-editorial text-xl font-medium">Saved Prompts</h2>
                <select
                  value={savedFilterCat}
                  onChange={(e) => setSavedFilterCat(e.target.value)}
                  className="text-xs px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white"
                >
                  <option value="">All categories</option>
                  {taxonomy.categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {loadingSaved ? (
                <div className="py-10 text-center text-xs text-[#78716C]">Loading saved questions...</div>
              ) : savedQuestions.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-[#D8D4CB] rounded-lg space-y-1">
                  <p className="text-sm text-[#57534E]">No saved questions yet.</p>
                  <p className="text-xs text-[#78716C]">
                    Save any prompt during practice to build an offline deck.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#ECEAE4]">
                  {savedQuestions.map((q) => (
                    <div key={q.id} className="py-3.5 flex items-start justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => setViewingSaved(q)}
                        className="text-left space-y-1 flex-1 min-w-0 cursor-pointer group"
                      >
                        <div className="text-sm font-medium text-[#18181B] group-hover:text-[#1E3A5F]">
                          {q.title}
                        </div>
                        <div className="text-xs text-[#78716C]">
                          {q.category} • {q.time_minutes} min
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSaved(q.id)}
                        className="p-1.5 rounded text-[#78716C] hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                        title="Delete saved question"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeQuestion ? (
        /* ACTIVE FOCUSED QUESTION VIEW */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setBatch([])}
              className="text-xs font-semibold text-[#1E3A5F] hover:underline cursor-pointer"
            >
              ← Back to Today&apos;s Practice
            </button>
            {batch.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {batch.map((q, i) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveIdx(i)}
                    className={`text-xs px-2.5 py-1 rounded-lg border cursor-pointer ${
                      i === activeIdx
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-semibold'
                        : 'bg-white text-[#44403C] border-[#D8D4CB] hover:bg-stone-50'
                    }`}
                  >
                    Q{i + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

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

          <QuestionDisplay
            question={activeQuestion}
            questionNumber={activeIdx + 1}
            totalInBatch={batch.length}
            onRegenerate={handleRegenerateSingle}
            regenerating={generating}
            onSaveToggle={(updated) => {
              const next = [...batch];
              next[activeIdx] = updated;
              setBatch(next);
            }}
          />
        </div>
      ) : (
        /* CALM HOME LANDING */
        <div className="space-y-8">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-4 flex items-start gap-3 text-sm text-rose-900">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">Could not start sketch sprint</div>
                <p className="text-xs leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {/* 3 Hero Session Cards */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Card 1: 15-Min Sketch Sprint */}
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 flex flex-col justify-between space-y-6 shadow-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#78716C]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E3A5F]">
                    <PenTool className="w-3.5 h-3.5" />
                    Sketching
                  </span>
                  <span className="font-mono-exam">15 min • 1 Q</span>
                </div>
                <h2 className="font-serif-editorial text-2xl font-medium text-[#18181B]">
                  15-Min Sketch Sprint
                </h2>
                <p className="text-xs text-[#57534E] leading-relaxed">
                  One focused drawing prompt with a calm timer. Great for daily warm-ups.
                </p>
              </div>

              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate([], 1, 15)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#1E3A5F] text-white text-xs font-semibold hover:bg-[#162C49] disabled:opacity-60 cursor-pointer transition-colors"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Preparing prompt… {genElapsedSec}s
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Start 15-Min Sprint
                  </>
                )}
              </button>
            </div>

            {/* Card 2: 1-Hr CAT Mini-Mock */}
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 flex flex-col justify-between space-y-6 shadow-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#78716C]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E3A5F]">
                    <ClipboardList className="w-3.5 h-3.5" />
                    Drawing Mock
                  </span>
                  <span className="font-mono-exam">60 min • 3 Qs</span>
                </div>
                <h2 className="font-serif-editorial text-2xl font-medium text-[#18181B]">
                  1-Hr CAT Mini-Mock
                </h2>
                <p className="text-xs text-[#57534E] leading-relaxed">
                  Three balanced questions in one hour — storyboard, product &amp; scene.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate?.('simulator')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] bg-white hover:bg-[#1E3A5F]/5 text-xs font-semibold cursor-pointer transition-colors"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                Open 1-Hr Mocks
              </button>
            </div>

            {/* Card 3: 1-Hr Part A CBT */}
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 flex flex-col justify-between space-y-6 shadow-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#78716C]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E3A5F]">
                    <MonitorCheck className="w-3.5 h-3.5" />
                    CEED &amp; NIFT
                  </span>
                  <span className="font-mono-exam">60 min • CBT</span>
                </div>
                <h2 className="font-serif-editorial text-2xl font-medium text-[#18181B]">
                  1-Hr Part A CBT
                </h2>
                <p className="text-xs text-[#57534E] leading-relaxed">
                  Official CEED diagram papers &amp; NIFT GAT in the real exam interface.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate?.('part_a')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#1E3A5F] text-[#1E3A5F] bg-white hover:bg-[#1E3A5F]/5 text-xs font-semibold cursor-pointer transition-colors"
              >
                <MonitorCheck className="w-3.5 h-3.5" />
                Open Part A CBT
              </button>
            </div>
          </section>

          {/* 10-Min Part A Topic Quick Drills */}
          {partACategories.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#78716C]">
                  Quick Part A Topic Drills (10–15 min)
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate?.('part_a')}
                  className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer"
                >
                  View all {partACategories.reduce((sum, c) => sum + c.total, 0)} →
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {partACategories.map((cs) => (
                  <button
                    key={cs.category}
                    type="button"
                    onClick={() => onStartPartATopic?.(cs.category)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-[#E4E1DA] hover:border-[#1E3A5F]/50 text-xs font-medium text-[#18181B] cursor-pointer transition-colors"
                  >
                    <span>{cs.category}</span>
                    <span className="font-mono-exam text-[11px] text-[#78716C]">{cs.total}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Collapsible Custom Sketch Generator */}
          <section className="bg-white border border-[#E4E1DA] rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setCustomOpen((o) => !o)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAF9F6]"
            >
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#1E3A5F]" />
                <span className="text-sm font-medium text-[#18181B]">
                  Custom Sketch Session
                </span>
                <span className="text-xs text-[#78716C]">
                  Choose specific categories, timer &amp; question count
                </span>
              </div>
              {customOpen ? (
                <ChevronDown className="w-4 h-4 text-[#78716C]" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#78716C]" />
              )}
            </button>

            {customOpen && (
              <div className="p-5 sm:p-6 pt-2 space-y-5 border-t border-[#E4E1DA]">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-6 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C]">
                        Questions
                      </label>
                      <span className="font-mono-exam text-xs text-[#57534E]">
                        {count} × {timeMinutes}m = {totalSetMinutes}m
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {COUNT_PRESETS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCount(n)}
                          className={`font-mono-exam text-xs px-3 py-1.5 rounded-lg border cursor-pointer ${
                            count === n
                              ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-semibold'
                              : 'bg-white text-[#44403C] border-[#D8D4CB] hover:bg-stone-50'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
                      Min / Question
                    </label>
                    <div className="relative">
                      <Clock className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-2.5" />
                      <input
                        type="number"
                        min={5}
                        max={60}
                        step={5}
                        value={timeMinutes}
                        onChange={(e) =>
                          setTimeMinutes(Math.max(5, Math.min(60, Number(e.target.value) || 15)))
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
                      onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                      className="w-full text-xs px-2.5 py-2 rounded-lg border border-[#D8D4CB] bg-white font-medium"
                    >
                      <option value="Random">Random</option>
                      <option value="Easy">Easy</option>
                      <option value="Medium">Medium</option>
                      <option value="Hard">Hard</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#ECEAE4] pt-4">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold uppercase tracking-widest text-[#78716C]">
                      Categories ({allCategoriesSelected ? 'All Equal' : `${selectedCategories.length} selected`})
                    </label>
                    {!allCategoriesSelected && (
                      <button
                        type="button"
                        onClick={selectAllEqual}
                        className="text-[11px] font-medium text-[#1E3A5F] hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {taxonomy.categories.map((cat) => {
                      const selected = selectedCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            selected
                              ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-medium'
                              : 'bg-white text-[#44403C] border-[#D8D4CB] hover:bg-stone-50'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleGenerate()}
                    disabled={generating}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg bg-[#1E3A5F] text-white text-xs font-semibold hover:bg-[#162C49] disabled:opacity-60 cursor-pointer"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Drafting ({settings.model || 'AI'})… {genElapsedSec}s
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Start Custom Session ({count}Q • {totalSetMinutes}m)
                      </>
                    )}
                  </button>
                  {!llmConnected && (
                    <span className="text-xs text-amber-800">AI engine is reconnecting…</span>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
