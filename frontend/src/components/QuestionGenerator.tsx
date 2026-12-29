import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Check,
  ChevronDown,
  Clock,
  Eye,
  Loader2,
  PenTool,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  api,
  loadLocalSavedItems,
  loadLocalSavedPrompts,
  removeLocalSavedPrompt,
  saveLocalSavedItems,
  saveLocalSavedPrompts,
  syncLocalSavedPrompt,
  toggleLocalSavedItem,
} from '../api';
import type {
  AppSettings,
  Benchmark2026Item,
  DifficultyLevel,
  ExamTrack,
  GeneratedQuestion,
  GenerationMode,
  HistoricalQuestion,
  NavSection,
  PartACategorySummary,
  PartAQuestion,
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
  autoLaunchPreset?: {
    examTrack: ExamTrack;
    categories: string[];
    timeMinutes: number;
    nonce: number;
    taskId?: string;
  } | null;
  onNavigate?: (target: NavSection) => void;
  onStartPartATopic?: (category: string) => void;
  onAttemptLogged?: () => void;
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

const PILL_THEMES = [
  { bg: '#2f6e49', text: '#ffffff' }, // deep forest green (>= 4.5:1)
  { bg: '#6d28d9', text: '#ffffff' }, // deep studio violet (>= 4.5:1)
  { bg: '#f59e0b', text: '#111111' }, // warm studio amber with #111111 ink (>= 4.5:1)
  { bg: '#b91c1c', text: '#ffffff' }, // deep vermilion (>= 4.5:1)
  { bg: '#1d4ed8', text: '#ffffff' }, // deep cobalt blue (>= 4.5:1)
  { bg: '#111111', text: '#ffffff' }, // studio ink
];

const MINUTE_PRESETS = [10, 15, 20, 24, 30, 45];
const DIFFICULTY_CHIPS: DifficultyLevel[] = ['Easy', 'Medium', 'Hard', 'Random'];

export const QuestionGenerator: React.FC<QuestionGeneratorProps> = ({
  taxonomy,
  settings,
  llmConnected,
  initialPreset,
  autoLaunchPreset,
  onNavigate,
  onStartPartATopic,
  onAttemptLogged,
}) => {
  const [activeTab, setActiveTab] = useState<'generate' | 'saved'>('generate');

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
  const [count, setCount] = useState<number>(3);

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
  const builderRef = useRef<HTMLElement>(null);

  // Saved library state
  const [savedSection, setSavedSection] = useState<'part_b' | 'part_a' | 'prev_year'>('part_b');
  const [savedQuestions, setSavedQuestions] = useState<GeneratedQuestion[]>([]);
  const [savedPartAQuestions, setSavedPartAQuestions] = useState<PartAQuestion[]>([]);
  const [savedHistoricalQuestions, setSavedHistoricalQuestions] = useState<HistoricalQuestion[]>([]);
  const [savedDnaBenchmarks, setSavedDnaBenchmarks] = useState<Benchmark2026Item[]>([]);
  const [revealedPartAAnswers, setRevealedPartAAnswers] = useState<Record<string, boolean>>({});
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savedFilterCat, setSavedFilterCat] = useState('');
  const [viewingSaved, setViewingSaved] = useState<GeneratedQuestion | null>(null);
  const [mobilePillarsOpen, setMobilePillarsOpen] = useState(false);

  const ceedSkills = trackInfo?.ceed_skills?.length ? trackInfo.ceed_skills : DEFAULT_CEED_SKILLS;
  const niftSkills = trackInfo?.nift_skills?.length ? trackInfo.nift_skills : DEFAULT_NIFT_SKILLS;
  const availableSkills: PartBTrackSkill[] =
    examTrack === 'ceed'
      ? ceedSkills
      : examTrack === 'nift'
        ? niftSkills
        : [...ceedSkills, ...niftSkills];

  const activeSkillsInTrack = selectedSkills.filter((s) =>
    availableSkills.some((a) => a.skill === s)
  );
  const allSkillsSelected = activeSkillsInTrack.length === availableSkills.length;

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
      builderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [initialPreset]);

  const handledAutoLaunchNonce = useRef(0);
  useEffect(() => {
    if (!autoLaunchPreset || autoLaunchPreset.nonce === handledAutoLaunchNonce.current) return;
    handledAutoLaunchNonce.current = autoLaunchPreset.nonce;

    const targetTrack: 'nift' | 'ceed' | 'both' =
      autoLaunchPreset.examTrack === 'ceed'
        ? 'ceed'
        : autoLaunchPreset.examTrack === 'nift'
          ? 'nift'
          : 'both';
    const pool =
      targetTrack === 'ceed'
        ? ceedSkills
        : targetTrack === 'nift'
          ? niftSkills
          : [...ceedSkills, ...niftSkills];
    const matchedSkills = pool
      .filter((s) => autoLaunchPreset.categories.includes(s.category))
      .map((s) => s.skill);
    const finalSkills = matchedSkills.length > 0 ? matchedSkills : pool.map((s) => s.skill);

    setActiveTab('generate');
    setExamTrack(targetTrack);
    setSelectedSkills(finalSkills);
    setTimeMinutes(autoLaunchPreset.timeMinutes || 25);
    setCount(1);

    void handleGenerate([], 1, autoLaunchPreset.timeMinutes || 25, finalSkills, targetTrack, autoLaunchPreset.categories);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLaunchPreset]);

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
    const localCached = loadLocalSavedPrompts();
    const localItems = loadLocalSavedItems();
    try {
      const [serverAll, savedItemsRes] = await Promise.all([
        api.listGeneratedQuestions({ saved_only: true }),
        api.getSavedItems().catch(() => localItems),
      ]);
      const byId = new Map<string, GeneratedQuestion>();
      for (const item of localCached) byId.set(item.id, item);
      for (const item of serverAll) byId.set(item.id, item);
      const merged = Array.from(byId.values());
      saveLocalSavedPrompts(merged);
      setSavedQuestions(
        savedFilterCat ? merged.filter((q) => q.category === savedFilterCat) : merged
      );

      // Sync any missing local IDs for Part A / Historical / DNA
      let finalItems = savedItemsRes;
      if (
        localItems.part_a_ids.some((id) => !savedItemsRes.part_a_ids.includes(id)) ||
        localItems.historical_ids.some((id) => !savedItemsRes.historical_ids.includes(id)) ||
        localItems.dna_ids.some((id) => !savedItemsRes.dna_ids.includes(id))
      ) {
        try {
          finalItems = await api.syncSavedItems({
            part_a_ids: localItems.part_a_ids,
            historical_ids: localItems.historical_ids,
            dna_ids: localItems.dna_ids,
          });
        } catch {
          // keep server list
        }
      }
      saveLocalSavedItems(finalItems);

      // Hydrate Part A, Historical & DNA saved items only if there are any saved IDs
      const [allPa, allHist, patternsRes] = await Promise.all([
        finalItems.part_a_ids.length > 0 ? api.getPartAQuestions().catch(() => []) : Promise.resolve([]),
        finalItems.historical_ids.length > 0 ? api.listHistorical().catch(() => []) : Promise.resolve([]),
        finalItems.dna_ids.length > 0 ? api.getForecast2027Patterns().catch(() => null) : Promise.resolve(null),
      ]);
      const paSet = new Set(finalItems.part_a_ids);
      const histSet = new Set(finalItems.historical_ids);
      const dnaSet = new Set(finalItems.dna_ids);
      setSavedPartAQuestions(allPa.filter((q) => paSet.has(q.id)));
      setSavedHistoricalQuestions(allHist.filter((h) => histSet.has(h.id)));
      setSavedDnaBenchmarks(
        (patternsRes?.benchmark_2026 || []).filter((b) => dnaSet.has(b.q_num))
      );
    } catch {
      setSavedQuestions(
        savedFilterCat ? localCached.filter((q) => q.category === savedFilterCat) : localCached
      );
    } finally {
      setLoadingSaved(false);
    }
  };

  const handleRemoveSavedItem = async (
    itemType: 'part_a' | 'historical' | 'dna',
    itemId: string
  ) => {
    const next = toggleLocalSavedItem(itemType, itemId, false);
    if (itemType === 'part_a') {
      setSavedPartAQuestions((prev) => prev.filter((q) => q.id !== itemId));
    } else if (itemType === 'historical') {
      setSavedHistoricalQuestions((prev) => prev.filter((h) => h.id !== itemId));
    } else {
      setSavedDnaBenchmarks((prev) => prev.filter((d) => d.q_num !== itemId));
    }
    try {
      const res = await api.toggleSavedItem({ item_type: itemType, item_id: itemId, saved: false });
      saveLocalSavedItems(res);
    } catch {
      saveLocalSavedItems(next);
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
    overrideTime?: number,
    overrideSkills?: string[],
    overrideTrack?: 'nift' | 'ceed' | 'both',
    overrideCategories?: string[]
  ) => {
    const targetCount = overrideCount ?? count;
    const targetTime = overrideTime ?? timeMinutes;
    const effectiveTrack = overrideTrack ?? examTrack;
    const trackPool =
      effectiveTrack === 'ceed'
        ? ceedSkills
        : effectiveTrack === 'nift'
          ? niftSkills
          : [...ceedSkills, ...niftSkills];
    const effectiveSkills =
      overrideSkills && overrideSkills.length > 0
        ? overrideSkills
        : activeSkillsInTrack.length > 0
          ? activeSkillsInTrack
          : trackPool.map((s) => s.skill);
    const derivedCategories =
      overrideCategories && overrideCategories.length > 0
        ? overrideCategories
        : Array.from(
            new Set(
              trackPool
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
        mode: (allSkillsSelected && !overrideCategories ? 'balanced_random' : 'category') as GenerationMode,
        exam_track: effectiveTrack as ExamTrack,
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
        : activeSkillsInTrack;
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
    try {
      await api.deleteGeneratedQuestion(id);
    } catch {
      // still clear local backup if server recycled
    }
    removeLocalSavedPrompt(id);
    if (viewingSaved?.id === id) setViewingSaved(null);
    loadSaved();
  };

  const syncSavedPromptCache = (updated: GeneratedQuestion) => {
    syncLocalSavedPrompt(updated);
  };

  const activeQuestion = batch[activeIdx] || null;
  const totalSetMinutes = count * timeMinutes;
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  const trackLabel =
    examTrack === 'nift' ? 'NIFT CAT' : examTrack === 'ceed' ? 'CEED Part B' : 'Both (NIFT + CEED)';
  const sourceLabel =
    questionSource === 'past_papers'
      ? 'Past Papers 2019–26'
      : questionSource === 'predicted_2027'
        ? '2027 Predicted Essence'
        : 'Past + 2027 Mix';

  return (
    <div className="space-y-9">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-5 pb-4.5 border-b border-[#dddddd] anim-in">
        <div>
          <div className="text-[13px] text-[#777777] mb-1.5">{todayLabel}</div>
          <h1 className="text-[28px] sm:text-[36px] leading-[1.12] font-medium tracking-[-0.025em] text-[#111111]">
            Today&apos;s Practice
          </h1>
        </div>

        <div className="inline-flex items-center gap-6 pb-0.5" role="tablist" aria-label="Practice views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'generate'}
            onClick={() => setActiveTab('generate')}
            className={`juice-tab-btn ${activeTab === 'generate' ? 'active' : ''}`}
          >
            Practice
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'saved'}
            onClick={() => setActiveTab('saved')}
            className={`juice-tab-btn ${activeTab === 'saved' ? 'active' : ''}`}
          >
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
                className="text-xs font-semibold text-[#111111] hover:text-[#df2924] cursor-pointer"
              >
                ← Back to Saved Questions
              </button>
              <QuestionDisplay
                question={viewingSaved}
                onSaveToggle={(u) => {
                  syncSavedPromptCache(u);
                  setViewingSaved(u);
                  loadSaved();
                }}
              />
            </div>
          ) : (
            <div className="juice-card rounded-[18px] p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-[20px] font-medium tracking-[-0.015em] text-[#111111]">
                    Saved Questions Hub
                  </h2>
                  <p className="text-xs text-[#666666]">
                    Revisit saved sketching prompts, Part A questions, and previous-year questions.
                  </p>
                </div>
                {savedSection === 'part_b' && (
                  <select
                    aria-label="Filter saved prompts by category"
                    value={savedFilterCat}
                    onChange={(e) => setSavedFilterCat(e.target.value)}
                    className="h-10 px-3 bg-white border-[1.5px] border-[#dddddd] rounded-[10px] text-[13px] font-medium text-[#111111] focus:outline-none focus:border-[#111111]"
                  >
                    <option value="">All categories</option>
                    {taxonomy.categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap gap-2 border-b border-[#dddddd] pb-4">
                <button
                  type="button"
                  onClick={() => setSavedSection('part_b')}
                  className={`juice-chip text-xs px-3 py-1.5 inline-flex items-center gap-1.5 ${
                    savedSection === 'part_b' ? 'active' : ''
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  Part B Prompts ({savedQuestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSavedSection('part_a')}
                  className={`juice-chip text-xs px-3 py-1.5 inline-flex items-center gap-1.5 ${
                    savedSection === 'part_a' ? 'active' : ''
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  Part A Questions ({savedPartAQuestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSavedSection('prev_year')}
                  className={`juice-chip text-xs px-3 py-1.5 inline-flex items-center gap-1.5 ${
                    savedSection === 'prev_year' ? 'active' : ''
                  }`}
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  Previous Year Bank ({savedHistoricalQuestions.length + savedDnaBenchmarks.length})
                </button>
              </div>

              {loadingSaved ? (
                <div className="py-12 text-center text-sm text-[#777777]">Loading saved questions...</div>
              ) : savedSection === 'part_b' ? (
                savedQuestions.length === 0 ? (
                  <div className="py-12 text-center space-y-4">
                    <div className="space-y-1.5">
                      <h3 className="text-[18px] font-medium text-[#111111]">No saved Part B prompts yet</h3>
                      <p className="text-sm text-[#777777]">
                        Click Save Question on any Practice or 1-Hr Mock prompt to revisit it here.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('generate')}
                      className="juice-btn juice-btn-white"
                    >
                      Back to Practice
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#dddddd]">
                    {savedQuestions.map((q) => (
                      <div key={q.id} className="py-3.5 flex items-start justify-between gap-4">
                        <button
                          type="button"
                          onClick={() => setViewingSaved(q)}
                          className="text-left space-y-1 flex-1 min-w-0 cursor-pointer group"
                        >
                          <div className="text-[15px] font-semibold text-[#111111] group-hover:text-[#df2924] transition-colors">
                            {q.title}
                          </div>
                          <div className="text-xs text-[#777777]">
                            {q.exam_tag ? `${q.exam_tag} • ` : ''}
                            {q.category} • {q.time_minutes} min
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(q.id)}
                          className="p-2 rounded-[8px] text-[#777777] hover:text-[#df2924] hover:bg-[#f5f4f2] cursor-pointer"
                          title="Delete saved question"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              ) : savedSection === 'part_a' ? (
                savedPartAQuestions.length === 0 ? (
                  <div className="py-12 text-center space-y-4">
                    <div className="space-y-1.5">
                      <h3 className="text-[18px] font-medium text-[#111111]">No saved Part A questions yet</h3>
                      <p className="text-sm text-[#777777]">
                        Click Save inside Part A CBT Topic Prep, Study Drill, or CBT Review to bookmark CEED, UCEED, or NIFT questions.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate?.('part_a')}
                      className="juice-btn juice-btn-white"
                    >
                      Open Part A CBT →
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#dddddd]">
                    {savedPartAQuestions.map((pq) => {
                      const shown = Boolean(revealedPartAAnswers[pq.id]);
                      return (
                        <div key={pq.id} className="py-4 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                                {pq.exam} {pq.year}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                                {pq.question_type}
                              </span>
                              {pq.category && (
                                <button
                                  type="button"
                                  onClick={() => onStartPartATopic?.(pq.category!)}
                                  className="px-2 py-0.5 rounded bg-[#faf9f7] border border-[#dddddd] text-[#111111] hover:border-[#111111] cursor-pointer"
                                >
                                  {pq.category} →
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedPartAAnswers((prev) => ({
                                    ...prev,
                                    [pq.id]: !prev[pq.id],
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-[8px] border border-[#dddddd] bg-white hover:border-[#111111] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                {shown ? 'Hide Answer' : 'View Answer'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveSavedItem('part_a', pq.id)}
                                className="p-1.5 rounded-[8px] text-[#777777] hover:text-[#df2924] hover:bg-[#f5f4f2] cursor-pointer"
                                title="Remove bookmark"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <p className="text-sm text-[#111111] whitespace-pre-line leading-relaxed">
                            {pq.question_text}
                          </p>
                          {pq.image_url && (
                            <img
                              src={pq.image_url}
                              alt={`${pq.exam} ${pq.year}`}
                              className="max-h-60 object-contain border border-[#dddddd] rounded-lg bg-white"
                            />
                          )}
                          {shown && (
                            <div className="rounded-[10px] bg-[#faf9f7] border border-[#dddddd] p-3 text-xs space-y-1">
                              <div className="font-bold text-[#2f6e49]">
                                Official Answer: {pq.correct_answer}
                              </div>
                              {pq.explanation && (
                                <p className="text-[#444444] leading-relaxed">{pq.explanation}</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : savedHistoricalQuestions.length + savedDnaBenchmarks.length === 0 ? (
                <div className="py-12 text-center space-y-4">
                  <div className="space-y-1.5">
                    <h3 className="text-[18px] font-medium text-[#111111]">
                      No saved previous-year questions yet
                    </h3>
                    <p className="text-sm text-[#777777]">
                      Bookmark past NID/design questions from Question Bank or 2026 DNA to keep them here.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('bank')}
                    className="juice-btn juice-btn-white"
                  >
                    Open Question Bank →
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#dddddd]">
                  {savedDnaBenchmarks.map((bm) => (
                    <div key={`dna-${bm.q_num}`} className="py-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono-exam font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                            NID 2026 • {bm.q_num}
                          </span>
                          <span className="font-semibold text-sm text-[#111111]">{bm.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedItem('dna', bm.q_num)}
                          className="p-1.5 rounded-[8px] text-[#777777] hover:text-[#df2924] hover:bg-[#f5f4f2] cursor-pointer"
                          title="Remove bookmark"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-sm text-[#111111] whitespace-pre-line leading-relaxed">
                        {bm.exact_prompt}
                      </p>
                    </div>
                  ))}
                  {savedHistoricalQuestions.map((hq) => (
                    <div key={hq.id} className="py-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono-exam font-bold px-2 py-0.5 rounded bg-[#f7f6f4] border border-[#dddddd] text-[#111111]">
                            {hq.year ?? 'Year: Unknown'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#111111]/10 text-[#111111] font-medium">
                            {hq.category}
                          </span>
                          {hq.source && <span className="text-[#777777]">{hq.source}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSavedItem('historical', hq.id)}
                          className="p-1.5 rounded-[8px] text-[#777777] hover:text-[#df2924] hover:bg-[#f5f4f2] cursor-pointer"
                          title="Remove bookmark"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {hq.title && <div className="text-sm font-semibold text-[#111111]">{hq.title}</div>}
                      <p className="text-sm text-[#111111] whitespace-pre-line leading-relaxed">
                        {hq.prompt_text}
                      </p>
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
              className="text-xs font-semibold text-[#111111] hover:text-[#df2924] cursor-pointer"
            >
              ← Back to Today&apos;s Practice
            </button>
            {batch.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {batch.map((q, i) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveIdx(i)}
                    className={`juice-chip ${i === activeIdx ? 'active' : ''}`}
                  >
                    Q{i + 1}
                    {q.exam_tag ? ` • ${q.exam_tag.split(' ')[0]}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          {warnings.length > 0 && (
            <div className="rounded-[12px] border border-[#f59e0b] bg-[#faf9f7] px-4 py-3 space-y-1 text-xs text-[#111111]">
              {warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#f59e0b] shrink-0 mt-0.5" />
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
            onAttemptSaved={() => onAttemptLogged?.()}
            onSaveToggle={(updated) => {
              syncSavedPromptCache(updated);
              const next = [...batch];
              next[activeIdx] = updated;
              setBatch(next);
            }}
          />
        </div>
      ) : (
        /* JUICE STUDIO HOME CANVAS */
        <div className="space-y-10">
          {error && (
            <div className="rounded-[14px] border-[1.5px] border-[#df2924] bg-white px-5 py-4 flex items-start gap-3 text-sm text-[#111111]">
              <AlertCircle className="w-5 h-5 text-[#df2924] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">Could not start sketch session</div>
                <p className="text-xs text-[#777777] leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {/* Primary Action Cards */}
          <section
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 anim-in delay-1"
            aria-label="Quick start sessions"
          >
            {/* Card 1: Featured Grid-Paper Sketch Sprint */}
            <article className="juice-featured-grid p-[24px_22px_22px] flex flex-col">
              <div className="flex items-center justify-between gap-2.5 mb-3.5">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#777777] font-medium bg-white px-2 py-0.5 rounded-[6px] border border-[#dddddd]">
                  <Clock className="w-[13px] h-[13px]" />
                  15 min · 1 Q
                </span>
              </div>
              <h2 className="text-[22px] leading-[1.24] font-medium tracking-[-0.015em] text-[#111111] mb-2">
                15-Min Sketch Sprint
              </h2>
              <p className="text-[14.5px] leading-[1.45] text-[#777777] mb-[18px]">
                Warm-up drawing prompt from past papers &amp; 2027 trends to keep linework sharp.
              </p>

              <div
                className="inline-flex bg-white border border-[#dddddd] rounded-[8px] p-[3px] gap-0.5 mb-5 self-start"
                role="group"
                aria-label="Sprint exam track"
              >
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
                    className={`border-0 px-2.5 py-1 rounded-[6px] text-[12.5px] font-medium cursor-pointer transition-colors ${
                      examTrack === t.id
                        ? 'bg-[#111111] text-white'
                        : 'bg-transparent text-[#777777] hover:text-[#111111]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex-1" />
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate([], 1, 15)}
                className="juice-btn juice-btn-primary w-full"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Preparing… {genElapsedSec}s
                  </>
                ) : (
                  <>
                    Start Sprint
                    <ArrowRight className="w-[15px] h-[15px] juice-arrow" />
                  </>
                )}
              </button>
            </article>

            {/* Card 2: 1-Hr CAT Mini-Mock */}
            <article className="juice-card p-[24px_22px_22px] flex flex-col">
              <div className="flex items-center justify-between gap-2.5 mb-3.5">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#777777] font-medium bg-white px-2 py-0.5 rounded-[6px] border border-[#dddddd]">
                  <Clock className="w-[13px] h-[13px]" />
                  Drawing Mock · 60 min · 3 Qs
                </span>
              </div>
              <h2 className="text-[22px] leading-[1.24] font-medium tracking-[-0.015em] text-[#111111] mb-2">
                1-Hr CAT Mini-Mock
              </h2>
              <p className="text-[14.5px] leading-[1.45] text-[#777777] mb-[18px]">
                Three balanced drawing prompts timed like the real CAT sketch section.
              </p>
              <div className="flex-1" />
              <button
                type="button"
                onClick={() => onNavigate?.('simulator')}
                className="juice-btn juice-btn-white w-full"
              >
                Start Mock
                <ArrowRight className="w-[15px] h-[15px] juice-arrow" />
              </button>
            </article>

            {/* Card 3: 1-Hr Part A CBT */}
            <article className="juice-card p-[24px_22px_22px] flex flex-col">
              <div className="flex items-center justify-between gap-2.5 mb-3.5">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#777777] font-medium bg-white px-2 py-0.5 rounded-[6px] border border-[#dddddd]">
                  <Clock className="w-[13px] h-[13px]" />
                  60 min CBT
                </span>
              </div>
              <h2 className="text-[22px] leading-[1.24] font-medium tracking-[-0.015em] text-[#111111] mb-2">
                1-Hr Part A CBT
              </h2>
              <p className="text-[14.5px] leading-[1.45] text-[#777777] mb-[18px]">
                Timed official Part A &amp; GAT papers across CEED, UCEED &amp; NIFT.
              </p>
              <div className="flex-1" />
              <button
                type="button"
                onClick={() => onNavigate?.('part_a')}
                className="juice-btn juice-btn-neutral w-full"
              >
                Start Mock
                <ArrowRight className="w-[15px] h-[15px] juice-arrow" />
              </button>
            </article>
          </section>

          {/* Quick Part A Topic Drills */}
          {partACategories.length > 0 && (
            <section className="anim-in delay-2" aria-labelledby="drillsHeading">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2
                  id="drillsHeading"
                  className="text-[15px] font-semibold text-[#111111] inline-flex items-center gap-2"
                >
                  <Zap className="w-4 h-4 text-[#777777] shrink-0" />
                  Quick Part A Topic Drills (80s Random Qs)
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate?.('part_a')}
                  className="text-[13px] font-semibold text-[#111111] hover:text-[#df2924] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  View all {partACategories.reduce((sum, c) => sum + c.total, 0)} →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {partACategories.map((cs, idx) => {
                  const theme = PILL_THEMES[idx % PILL_THEMES.length];
                  return (
                    <button
                      key={cs.category}
                      type="button"
                      onClick={() => onStartPartATopic?.(cs.category)}
                      style={{ backgroundColor: theme.bg, color: theme.text }}
                      className="juice-pill-card"
                    >
                      <span className="text-[15.5px] leading-[1.25] font-semibold tracking-[-0.01em]">
                        {cs.category}
                      </span>
                      <span className="mt-2.5 text-[13.5px] font-medium opacity-95">
                        {cs.total} Questions
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Custom Sketch Session Builder */}
          <section
            ref={builderRef}
            className="juice-builder p-6 sm:p-8 anim-in delay-3"
            aria-labelledby="builderHeading"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-4 mb-6">
              <h2
                id="builderHeading"
                className="text-[22px] sm:text-[24px] leading-[1.2] font-medium tracking-[-0.02em] text-[#111111] inline-flex items-center gap-2.5"
              >
                <PenTool className="w-5 h-5" />
                Custom Sketch Session
              </h2>
              <span className="text-[13.5px] text-[#777777]">or build your own session</span>
            </div>

            {/* 4-column Builder Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="builderExamTrack" className="text-[12.5px] font-semibold text-[#111111]">
                  Exam Track
                </label>
                <select
                  id="builderExamTrack"
                  value={examTrack}
                  onChange={(e) => handleSelectExamTrack(e.target.value as 'nift' | 'ceed' | 'both')}
                  className="h-11 px-3 bg-white border-[1.5px] border-[#dddddd] hover:border-[#dcdbd7] focus:border-[#111111] rounded-[10px] text-sm text-[#111111] outline-none transition-colors"
                >
                  <option value="nift">NIFT CAT ({trackInfo?.total_past_nift ?? 25} past)</option>
                  <option value="ceed">CEED Part B ({trackInfo?.total_past_ceed ?? 35} past)</option>
                  <option value="both">Both (NIFT + CEED)</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="builderQuestionSource" className="text-[12.5px] font-semibold text-[#111111]">
                  Question Source
                </label>
                <select
                  id="builderQuestionSource"
                  value={questionSource}
                  onChange={(e) => setQuestionSource(e.target.value as QuestionSource)}
                  className="h-11 px-3 bg-white border-[1.5px] border-[#dddddd] hover:border-[#dcdbd7] focus:border-[#111111] rounded-[10px] text-sm text-[#111111] outline-none transition-colors"
                >
                  <option value="mix">Past + 2027 Mix</option>
                  <option value="past_papers">Past Papers (2019–26)</option>
                  <option value="predicted_2027">2027 Predicted (Essence)</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="builderQuestionCount" className="text-[12.5px] font-semibold text-[#111111]">
                  Questions (1–6)
                </label>
                <select
                  id="builderQuestionCount"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="h-11 px-3 bg-white border-[1.5px] border-[#dddddd] hover:border-[#dcdbd7] focus:border-[#111111] rounded-[10px] text-sm text-[#111111] outline-none transition-colors"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Question' : 'Questions'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="builderMinutesPerQ" className="text-[12.5px] font-semibold text-[#111111]">
                  Minutes per Question
                </label>
                <select
                  id="builderMinutesPerQ"
                  value={timeMinutes}
                  onChange={(e) => setTimeMinutes(Number(e.target.value))}
                  className="h-11 px-3 bg-white border-[1.5px] border-[#dddddd] hover:border-[#dcdbd7] focus:border-[#111111] rounded-[10px] text-sm text-[#111111] outline-none transition-colors"
                >
                  {MINUTE_PRESETS.map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Difficulty & Exam Pillars Chips */}
            <div className="flex flex-wrap items-start gap-8 mb-[26px]">
              <div className="flex flex-col gap-2.5">
                <span className="text-[12.5px] font-semibold text-[#111111]">Difficulty</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Difficulty">
                  {DIFFICULTY_CHIPS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`juice-chip ${difficulty === d ? 'active' : ''}`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 min-w-[240px] w-full sm:w-auto flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="hidden sm:inline text-[12.5px] font-semibold text-[#111111]">
                    {examTrack === 'ceed'
                      ? 'CEED Part B Pillars'
                      : examTrack === 'nift'
                        ? 'NIFT CAT Pillars'
                        : 'NIFT & CEED Pillars'}{' '}
                    ({allSkillsSelected ? 'All Equal' : `${activeSkillsInTrack.length} selected`})
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobilePillarsOpen((v) => !v)}
                    aria-expanded={mobilePillarsOpen}
                    className="sm:hidden w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[10px] border-[1.5px] border-[#dddddd] bg-white text-xs font-semibold text-[#111111] cursor-pointer"
                  >
                    <span>
                      Pillars: {allSkillsSelected ? `All Equal (${availableSkills.length})` : `${activeSkillsInTrack.length}/${availableSkills.length} selected`}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#777777]">
                      Customize
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${mobilePillarsOpen ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </button>
                  {!allSkillsSelected && (
                    <button
                      type="button"
                      onClick={selectAllEqual}
                      className="text-xs font-semibold text-[#df2924] hover:underline cursor-pointer shrink-0"
                    >
                      Select All
                    </button>
                  )}
                </div>

                <div
                  className={`${mobilePillarsOpen ? 'flex' : 'hidden'} sm:flex flex-wrap gap-2`}
                  role="group"
                  aria-label="Interactive exam skills"
                >
                  {availableSkills.map((item) => {
                    const selected = selectedSkills.includes(item.skill);
                    return (
                      <button
                        key={`${item.exam}-${item.skill}`}
                        type="button"
                        onClick={() => toggleSkill(item.skill)}
                        title={item.summary}
                        className={`juice-chip rounded-[12px] inline-flex items-center gap-1.5 ${
                          selected ? 'active' : ''
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                        {examTrack === 'both' && (
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              selected
                                ? 'bg-white/20 text-white'
                                : 'bg-[#f5f4f2] text-[#777777]'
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
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-[#dddddd]">
              <div className="space-y-1">
                <div className="text-[13.5px] text-[#777777]">
                  <strong className="text-[#111111] font-semibold">{trackLabel}</strong> · {sourceLabel} ·{' '}
                  {count} {count === 1 ? 'Q' : 'Qs'} · {totalSetMinutes} min total · {difficulty}
                </div>
                {!llmConnected && questionSource === 'predicted_2027' && (
                  <div className="text-xs text-[#df2924] font-medium">
                    AI engine is reconnecting ({settings.model || 'Gemini'})…
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={generating}
                className="juice-btn juice-btn-primary min-w-[240px] w-full sm:w-auto"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {questionSource === 'past_papers'
                      ? 'Loading past prompt…'
                      : `Drafting (${settings.model || 'AI'})… ${genElapsedSec}s`}
                  </>
                ) : (
                  <>
                    Start Custom Session
                    <ArrowRight className="w-[15px] h-[15px] juice-arrow" />
                  </>
                )}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
