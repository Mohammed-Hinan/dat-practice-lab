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
  ExamTrack,
  GeneratedQuestion,
  GenerationMode,
  NavSection,
  PartACategorySummary,
  PartBTrackInfo,
  PartBTrackSkill,
  QuestionSource,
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

const DEFAULT_CEED_SKILLS: PartBTrackSkill[] = [
  { skill: 'Sketching', exam: 'CEED', category: 'Drawing', default_marks: 20, summary: 'Unusual POV scenes, expressions & HB pencil work', past_count: 7 },
  { skill: 'Creativity', exam: 'CEED', category: 'Creativity', default_marks: 20, summary: '4-frame symbol story & surreal twists', past_count: 7 },
  { skill: 'Visual Sensitivity', exam: 'CEED', category: 'Logos, Symbols & Signs', default_marks: 20, summary: '4 B&W wordless icons, logos & type', past_count: 7 },
  { skill: 'Form Sensitivity', exam: 'CEED', category: 'Product sketch', default_marks: 20, summary: '3D primitive/form transformation & shading', past_count: 7 },
  { skill: 'Problem Identification', exam: 'CEED', category: 'Problem identification', default_marks: 20, summary: 'How-can-we framing & stakeholder pain audit', past_count: 7 },
];

const DEFAULT_NIFT_SKILLS: PartBTrackSkill[] = [
  { skill: 'Product & Ergonomics', exam: 'NIFT', category: 'Product sketch', default_marks: 35, summary: 'Object × User matrix, tools & dry colour callouts', past_count: 7 },
  { skill: 'Shape & Typography', exam: 'NIFT', category: 'Creativity', default_marks: 30, summary: 'Geometric shape kits & action typography', past_count: 4 },
  { skill: 'Scene & Perspective', exam: 'NIFT', category: 'Drawing', default_marks: 30, summary: 'Framed Indian street/transit scenes in colour', past_count: 5 },
  { skill: 'Poster & Surface Design', exam: 'NIFT', category: 'Composition', default_marks: 30, summary: 'Metaphor posters, trophies & repeat patterns', past_count: 5 },
  { skill: 'Sequential Storytelling', exam: 'NIFT', category: 'Storyboard', default_marks: 30, summary: '4-stage transformations, comics & idioms', past_count: 4 },
];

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

  // Exam track & mix settings (NIFT CAT / CEED Part B / Both)
  const [examTrack, setExamTrack] = useState<'nift' | 'ceed' | 'both'>('both');
  const [questionSource, setQuestionSource] = useState<QuestionSource>('mix');
  const [trackInfo, setTrackInfo] = useState<PartBTrackInfo | null>(null);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([
    ...DEFAULT_CEED_SKILLS.map((s) => s.skill),
    ...DEFAULT_NIFT_SKILLS.map((s) => s.skill),
  ]);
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

  const ceedSkills = trackInfo?.ceed_skills?.length ? trackInfo.ceed_skills : DEFAULT_CEED_SKILLS;
  const niftSkills = trackInfo?.nift_skills?.length ? trackInfo.nift_skills : DEFAULT_NIFT_SKILLS;
  const availableSkills: PartBTrackSkill[] =
    examTrack === 'ceed'
      ? ceedSkills
      : examTrack === 'nift'
        ? niftSkills
        : [...ceedSkills, ...niftSkills];

  const allSkillsSelected = availableSkills.every((s) => selectedSkills.includes(s.skill));

  useEffect(() => {
    api
      .getPartACategories()
      .then(setPartACategories)
      .catch(() => {});
    api
      .getTrackInfo()
      .then(setTrackInfo)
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
      const mapped = availableSkills
        .filter((s) => initialPreset.categories!.includes(s.category))
        .map((s) => s.skill);
      if (mapped.length > 0) setSelectedSkills(mapped);
      setCustomOpen(true);
    }
  }, [initialPreset]);

  const handleSelectExamTrack = (nextTrack: 'nift' | 'ceed' | 'both') => {
    setExamTrack(nextTrack);
    const nextPool =
      nextTrack === 'ceed'
        ? ceedSkills
        : nextTrack === 'nift'
          ? niftSkills
          : [...ceedSkills, ...niftSkills];
    setSelectedSkills(nextPool.map((s) => s.skill));
  };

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

  const toggleSkill = (skillName: string) => {
    setSelectedSkills((prev) => {
      const activeInTrack = prev.filter((s) => availableSkills.some((a) => a.skill === s));
      if (activeInTrack.includes(skillName)) {
        return activeInTrack.length > 1 ? activeInTrack.filter((s) => s !== skillName) : activeInTrack;
      }
      return [...activeInTrack, skillName];
    });
  };

  const selectAllEqual = () => {
    setSelectedSkills(availableSkills.map((s) => s.skill));
  };

  const handleGenerate = async (
    excludeTitles: string[] = [],
    overrideCount?: number,
    overrideTime?: number
  ) => {
    const targetCount = overrideCount ?? count;
    const targetTime = overrideTime ?? timeMinutes;
    const activeSkills = selectedSkills.filter((s) => availableSkills.some((a) => a.skill === s));
    const effectiveSkills = activeSkills.length > 0 ? activeSkills : availableSkills.map((s) => s.skill);
    const derivedCategories = Array.from(
      new Set(
        availableSkills
          .filter((s) => effectiveSkills.includes(s.skill))
          .map((s) => s.category)
      )
    );

    setError(null);
    setWarnings([]);
    setGenerating(true);
    try {
      const mergedExcludes = [...seenTitlesRef.current, ...excludeTitles].slice(-12);
      const res = await api.generateQuestions({
        mode: (allSkillsSelected ? 'balanced_random' : 'category') as GenerationMode,
        exam_track: examTrack as ExamTrack,
        question_source: questionSource,
        focus_skills: effectiveSkills,
        categories: derivedCategories,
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
      const currentSkill = current.archetypes?.[0];
      const skillInTrack = availableSkills.some((s) => s.skill === currentSkill)
        ? [currentSkill]
        : selectedSkills.filter((s) => availableSkills.some((a) => a.skill === s));
      const res = await api.generateQuestions({
        mode: 'category',
        exam_track: examTrack as ExamTrack,
        question_source: questionSource,
        focus_skills: skillInTrack,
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
                    {q.exam_tag ? ` • ${q.exam_tag.split(' ')[0]}` : ''}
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
            <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 flex flex-col justify-between space-y-5 shadow-xs">
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#78716C]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E3A5F]">
                    <PenTool className="w-3.5 h-3.5" />
                    {examTrack === 'nift' ? 'NIFT CAT' : examTrack === 'ceed' ? 'CEED Part B' : 'NIFT & CEED'}
                  </span>
                  <span className="font-mono-exam">15 min • 1 Q</span>
                </div>
                <h2 className="font-serif-editorial text-2xl font-medium text-[#18181B]">
                  15-Min Sketch Sprint
                </h2>
                <p className="text-xs text-[#57534E] leading-relaxed">
                  Draws from past papers &amp; 2027 predictions matched to your active exam track.
                </p>
                <div className="inline-flex rounded-lg border border-[#D8D4CB] bg-[#FAF9F6] p-0.5">
                  {(
                    [
                      { id: 'nift', label: 'NIFT' },
                      { id: 'ceed', label: 'CEED' },
                      { id: 'both', label: 'Both' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectExamTrack(t.id)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                        examTrack === t.id
                          ? 'bg-[#1E3A5F] text-white'
                          : 'text-[#57534E] hover:text-[#18181B]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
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
              <div className="flex flex-wrap items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#1E3A5F]" />
                <span className="text-sm font-medium text-[#18181B]">
                  Custom Sketch Session
                </span>
                <span className="text-xs text-[#78716C]">
                  {examTrack === 'nift'
                    ? 'NIFT CAT'
                    : examTrack === 'ceed'
                      ? 'CEED Part B'
                      : 'NIFT CAT & CEED Part B'}{' '}
                  •{' '}
                  {questionSource === 'past_papers'
                    ? 'Past Papers'
                    : questionSource === 'predicted_2027'
                      ? '2027 Essence'
                      : 'Past + 2027 Mix'}
                </span>
              </div>
              {customOpen ? (
                <ChevronDown className="w-4 h-4 text-[#78716C]" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#78716C]" />
              )}
            </button>

            {customOpen && (
              <div className="p-5 sm:p-6 pt-4 space-y-5 border-t border-[#E4E1DA]">
                {/* Exam Track & Question Source Controls */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-widest text-[#78716C]">
                      Exam Track
                    </label>
                    <div className="inline-flex flex-wrap rounded-lg border border-[#D8D4CB] bg-[#FAF9F6] p-1 gap-1">
                      {(
                        [
                          { id: 'nift', label: `NIFT CAT (${trackInfo?.total_past_nift ?? 25} past)` },
                          { id: 'ceed', label: `CEED Part B (${trackInfo?.total_past_ceed ?? 35} past)` },
                          { id: 'both', label: 'Both (NIFT + CEED)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectExamTrack(opt.id)}
                          className={`text-xs font-semibold px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                            examTrack === opt.id
                              ? 'bg-[#1E3A5F] text-white'
                              : 'text-[#44403C] hover:text-[#18181B] hover:bg-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-widest text-[#78716C]">
                      Question Source
                    </label>
                    <div className="inline-flex flex-wrap rounded-lg border border-[#D8D4CB] bg-[#FAF9F6] p-1 gap-1">
                      {(
                        [
                          { id: 'mix', label: 'Past + 2027 Mix' },
                          { id: 'past_papers', label: 'Past Papers (2019–26)' },
                          { id: 'predicted_2027', label: '2027 Predicted (Essence)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setQuestionSource(opt.id)}
                          className={`text-xs font-semibold px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                            questionSource === opt.id
                              ? 'bg-[#1E3A5F] text-white'
                              : 'text-[#44403C] hover:text-[#18181B] hover:bg-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end border-t border-[#ECEAE4] pt-4">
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
                      {examTrack === 'ceed'
                        ? 'CEED Part B Pillars'
                        : examTrack === 'nift'
                          ? 'NIFT CAT Pillars'
                          : 'NIFT & CEED Pillars'}{' '}
                      (
                      {allSkillsSelected
                        ? 'All Equal'
                        : `${selectedSkills.filter((s) => availableSkills.some((a) => a.skill === s)).length} selected`}
                      )
                    </label>
                    {!allSkillsSelected && (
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
                    {availableSkills.map((item) => {
                      const selected = selectedSkills.includes(item.skill);
                      return (
                        <button
                          key={`${item.exam}-${item.skill}`}
                          type="button"
                          onClick={() => toggleSkill(item.skill)}
                          title={item.summary}
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            selected
                              ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] font-medium'
                              : 'bg-white text-[#44403C] border-[#D8D4CB] hover:bg-stone-50'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                          {examTrack === 'both' && (
                            <span
                              className={`text-[10px] font-bold px-1 py-0.2 rounded ${
                                selected
                                  ? 'bg-white/20 text-white'
                                  : item.exam === 'CEED'
                                    ? 'bg-amber-50 text-amber-900'
                                    : 'bg-sky-50 text-sky-900'
                              }`}
                            >
                              {item.exam}
                            </span>
                          )}
                          <span>{item.skill}</span>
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
                        {questionSource === 'past_papers'
                          ? 'Loading past prompt…'
                          : `Drafting (${settings.model || 'AI'})… ${genElapsedSec}s`}
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        Start Custom Session ({count}Q • {totalSetMinutes}m)
                      </>
                    )}
                  </button>
                  {!llmConnected && questionSource === 'predicted_2027' && (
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
