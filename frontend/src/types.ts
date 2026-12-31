export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard' | 'Random';
export type ConfidenceLevel = 'Low' | 'Medium' | 'High';
export type ProviderType = 'gemini' | 'groq' | 'ollama' | 'lmstudio' | 'custom_openai';
export type GenerationMode = 'category' | 'balanced_random' | 'likely_exam' | 'exam_simulator' | 'forecast_2027';
export type ExamTrack = 'nid' | 'ceed' | 'nift' | 'both';
export type QuestionSource = 'mix' | 'past_papers' | 'predicted_2027';
export type RandomStrategy = 'completely_balanced' | 'weighted';
export type AttemptStatus = 'completed' | 'skipped' | 'in_progress';
export type SelfDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Very Hard';

export interface PresenceData {
  live_count: number;
  real_connected: number;
  cohort: string;
  active_cities: string[];
  timestamp: number;
}

export type NavSection =
  | 'today'
  | 'insights'
  | 'calendar'
  | 'generate'
  | 'forecast_2027'
  | 'visual_library'
  | 'simulator'
  | 'part_a'
  | 'current_gk'
  | 'bank'
  | 'dashboard'
  | 'trends'
  | 'history'
  | 'settings';

export interface SubQuestion {
  label: string;
  instruction: string;
  marks: number;
  deliverables: string[];
}

export interface RubricItem {
  criterion: string;
  marks: number;
}

export interface TimeSplitItem {
  activity: string;
  minutes: number;
}

export interface AnswerSheetPromptItem {
  part_label: string;
  option_label?: string;
  option_title?: string;
  sheet_archetype: string;
  layout_grammar: string;
  accent_palette: string;
  answer_direction: string;
  written_points?: string[];
  copyable_prompt: string;
}

export interface ForecastMetadata {
  pattern_id: string;
  pattern_label: string;
  inspired_by_2026: string;
  why_asked_in_2027: string;
  nid_vs_ceed_note: string;
  novelty_score: number;
  similarity_checked_against: number;
  answer_prompts: AnswerSheetPromptItem[];
}

export interface GeneratedQuestion {
  id: string;
  title: string;
  category: string;
  programme_tags: string[];
  archetypes: string[];
  competencies: string[];
  difficulty: DifficultyLevel;
  time_minutes: number;
  total_marks: number;
  scenario: string;
  subquestions: SubQuestion[];
  constraints: string[];
  sketching_requirements: string[];
  visual_sketch_prompt?: string;
  visual_negative_prompt?: string;
  evaluation_rubric: RubricItem[];
  practice_priority: number;
  priority_reason: string;
  prediction_confidence: ConfidenceLevel;
  historical_pattern_references: string[];
  suggested_time_split: TimeSplitItem[];
  generation_mode: GenerationMode;
  exam_paper_id?: string | null;
  question_order: number;
  is_saved: boolean;
  model_used: string;
  provider_used: string;
  practice_priority_score: number;
  historical_evidence: string[];
  model_interpretation: string;
  low_confidence_warning?: string | null;
  forecast_meta?: ForecastMetadata | null;
  image_url?: string;
  exam_tag?: string;
  source_type?: string;
  essence_note?: string;
  raw_llm_response: string;
  created_at: string;
}

export interface PartBTrackSkill {
  skill: string;
  exam: 'CEED' | 'NIFT';
  category: string;
  default_marks: number;
  summary: string;
  past_count: number;
}

export interface PartBTrackInfo {
  ceed_skills: PartBTrackSkill[];
  nift_skills: PartBTrackSkill[];
  total_past_ceed: number;
  total_past_nift: number;
}

export interface Benchmark2026Item {
  q_num: string;
  pattern_id: string;
  title: string;
  exact_prompt: string;
  why_nid_not_ceed: string;
  answer_concept: string;
  answer_visual_grammar: string;
}

export interface Forecast2027PatternSummary {
  pattern_id: string;
  label: string;
  category: string;
  inspired_by_2026: string;
  nid_vs_ceed_note: string;
  seed_count: number;
}

export interface Forecast2027PatternsResponse {
  benchmark_2026: Benchmark2026Item[];
  patterns: Forecast2027PatternSummary[];
}

export interface Forecast2027GenerateRequest {
  pattern_id?: string | null;
  count: number;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Mixed' | 'Random';
  time_minutes: number;
  custom_focus?: string | null;
}

export interface Forecast2027GenerateResponse {
  questions: GeneratedQuestion[];
  rejected_duplicates_count: number;
  warnings: string[];
}

export interface PreparationProfile {
  id: string;
  name: string;
  campus: string;
  is_user_defined: boolean;
  note: string;
  emphasis_areas: string[];
  favoured_archetypes: string[];
  favoured_programmes: string[];
}

export interface ArchetypeSpec {
  code: string;
  name: string;
  description: string;
  prompt_patterns: string[];
  primary_categories: string[];
}

export interface RecurringTheme {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  related_categories: string[];
  related_archetypes: string[];
}

export interface TaxonomyData {
  categories: string[];
  category_definitions: Record<
    string,
    {
      description: string;
      typical_formats: string[];
      expected_balance: string;
      default_archetypes: string[];
    }
  >;
  programme_tags: string[];
  archetypes: ArchetypeSpec[];
  preparation_profiles: PreparationProfile[];
  recurring_themes: RecurringTheme[];
  competencies: string[];
  dnerd_reference: {
    source_url: string;
    total_prompts_observed: number;
    default_prompt_time_minutes: number;
    website_tag_counts: Record<string, number>;
    disclaimer: string;
  };
}

export interface PredictionWeights {
  multi_year_recurrence: number;
  recency: number;
  cross_relevance: number;
  profile_relevance: number;
  practice_gaps: number;
}

export interface AppSettings {
  provider: ProviderType;
  ollama_base_url: string;
  lmstudio_base_url: string;
  custom_base_url: string;
  custom_api_key: string;
  groq_api_key?: string;
  groq_model?: string;
  gemini_text_model?: string;
  model: string;
  temperature: number;
  max_tokens: number;
  top_p: number;
  max_retries: number;
  timeout_seconds: number;
  enforce_json_mode: boolean;
  strict_originality_check: boolean;
  active_profiles: string[];
  prediction_weights: PredictionWeights;
  custom_category_weights: Record<string, number>;
  sketch_provider: 'gemini_imagen' | 'pollinations_flux' | 'drawthings' | 'openai_dalle';
  gemini_api_key: string;
  openai_api_key: string;
  has_gemini_key?: boolean;
  has_groq_key?: boolean;
  has_custom_key?: boolean;
  has_openai_key?: boolean;
  drawthings_enabled: boolean;
  drawthings_base_url: string;
  drawthings_width: number;
  drawthings_height: number;
  drawthings_steps: number;
  drawthings_cfg_scale: number;
  auto_unload_llm_for_sketch: boolean;
}

export type SketchStylePreset =
  | 'product_sketch'
  | 'exploded_view'
  | 'observational_pencil'
  | 'perspective_worm_eye'
  | 'perspective_bird_eye'
  | 'storyboard_frame'
  | 'logo_symbol'
  | 'problem_ergonomic_analysis'
  | 'metamorphosis_4stage'
  | 'poster_metaphor'
  | 'character_mascot';

export interface DrawThingsStatus {
  connected: boolean;
  endpoint: string;
  active_model?: string | null;
  grpc_detected_on_7859: boolean;
  latency_ms?: number | null;
  message: string;
}

export interface VisualDeltaAnalysis {
  what_changed: string;
  why_changed: string;
  actionable_guidelines: string;
  negative_guidelines?: string;
  category?: string;
  archetype?: string;
}

export interface VisualLearningRecord {
  id: string;
  question_id?: string | null;
  question_title: string;
  category: string;
  archetype: string;
  older_prompt: string;
  older_image_url: string;
  uploaded_image_url: string;
  new_image_url: string;
  what_changed: string;
  why_changed: string;
  actionable_guidelines: string;
  negative_guidelines: string;
  created_at: string;
}

export interface DrawThingsGenerateResponse {
  image_url: string;
  filename: string;
  prompt_used: string;
  negative_prompt_used: string;
  width: number;
  height: number;
  steps: number;
  latency_ms: number;
  mode: 'txt2img' | 'img2img';
  unloaded_ollama: boolean;
  learned_analysis?: VisualDeltaAnalysis | null;
  applied_rules?: string[];
}

export interface DrawThingsEssence {
  essence_pillars: string[];
  system_prompt: string;
  style_presets: Record<
    string,
    {
      summary: string;
      positive_prefix: string;
      negative_prompt: string;
    }
  >;
}

export interface CraftSketchPromptResponse {
  visual_sketch_prompt: string;
  visual_negative_prompt: string;
  style_preset: SketchStylePreset;
  used_llm: boolean;
  system_prompt: string;
  applied_rules?: string[];
}

export interface LLMConnectionStatus {
  connected: boolean;
  provider: ProviderType;
  endpoint: string;
  models: string[];
  selected_model: string;
  latency_ms?: number | null;
  message: string;
}

export interface GenerateQuestionsRequest {
  mode: GenerationMode;
  exam_track?: ExamTrack;
  question_source?: QuestionSource;
  focus_skills?: string[];
  categories: string[];
  programme_tags: string[];
  active_profiles?: string[];
  difficulty: DifficultyLevel;
  time_minutes: number;
  count: number;
  random_strategy: RandomStrategy;
  custom_category_weights?: Record<string, number>;
  focus_theme_id?: string | null;
  exclude_titles?: string[];
}

export interface GenerateQuestionsResponse {
  questions: GeneratedQuestion[];
  warnings: string[];
  distribution_summary: Record<string, number>;
}

export interface ExamPaperCreateRequest {
  title?: string;
  num_questions: number;
  total_time_minutes: number;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Mixed' | 'Random';
  category_distribution: 'balanced' | 'profile_weighted' | 'custom';
  custom_categories: string[];
  programme_focus: string[];
  active_profiles?: string[];
  paper_strategy: 'random' | 'prediction_oriented' | 'authentic_cat_paper';
  historical_relevance: 'low' | 'medium' | 'high';
}

export interface ExamPaperRecord {
  id: string;
  title: string;
  num_questions: number;
  total_time_minutes: number;
  difficulty: string;
  paper_strategy: string;
  historical_relevance: string;
  programme_focus: string[];
  status: 'not_started' | 'in_progress' | 'completed';
  elapsed_seconds: number;
  created_at: string;
  questions: GeneratedQuestion[];
  warnings: string[];
}

export interface HistoricalQuestion {
  id: string;
  title?: string | null;
  prompt_text: string;
  year?: number | null;
  category: string;
  programme_tags: string[];
  archetypes: string[];
  competencies: string[];
  themes: string[];
  marks?: number | null;
  time_minutes?: number | null;
  source?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ParsedQuestionDraft {
  title?: string | null;
  prompt_text: string;
  year?: number | null;
  category: string;
  programme_tags: string[];
  archetypes: string[];
  competencies: string[];
  themes: string[];
  marks?: number | null;
  time_minutes?: number | null;
  source?: string | null;
  notes?: string | null;
  auto_assigned_category: boolean;
  confidence_note: string;
}

export interface PracticeAttempt {
  id: string;
  question_id?: string | null;
  question_title: string;
  category: string;
  programme_tags: string[];
  exam_paper_id?: string | null;
  time_allocated_minutes: number;
  time_spent_seconds: number;
  self_difficulty?: SelfDifficulty | null;
  status: AttemptStatus;
  notes: string;
  rubric_revealed: boolean;
  attempted_at: string;
}

export interface WeakArea {
  id: string;
  area_type: 'category' | 'competency' | 'theme' | 'programme';
  name: string;
  severity: 'low' | 'medium' | 'high';
  notes: string;
  created_at: string;
}

export interface ThemePriorityItem {
  theme_id: string;
  label: string;
  description: string;
  practice_priority_score: number;
  priority_band: number;
  confidence: ConfidenceLevel;
  historical_count: number;
  distinct_years: number;
  latest_year?: number | null;
  related_categories: string[];
  factor_breakdown: Record<string, number>;
  historical_evidence: string;
  model_interpretation: string;
}

export interface CategoryPriorityItem {
  category: string;
  historical_count: number;
  practice_attempts: number;
  practice_priority_score: number;
  priority_band: number;
  balanced_weight: number;
  weighted_practice_share: number;
  is_under_practised: boolean;
  is_flagged_weak: boolean;
  reason: string;
}

export interface AnalyticsOverview {
  dataset_summary: {
    total_records: number;
    records_with_known_year: number;
    unknown_year_records: number;
    unknown_marks_records: number;
    unknown_source_records: number;
    distinct_years: number;
    year_range: [number, number] | null;
  };
  confidence_level: ConfidenceLevel;
  low_confidence_warning?: string | null;
  category_frequency: { category: string; count: number; percentage: number }[];
  year_trends: Record<string, string | number>[];
  programme_coverage: { programme: string; count: number; percentage: number }[];
  archetype_frequency: { code: string; archetype: string; count: number }[];
  competency_frequency: { competency: string; count: number }[];
  unrepresented_topics: { type: string; name: string; detail: string }[];
  theme_priorities: ThemePriorityItem[];
  category_priorities: CategoryPriorityItem[];
  scoring_weights: PredictionWeights;
  active_profiles: string[];
  dnerd_reference_note: TaxonomyData['dnerd_reference'];
}

export interface DashboardData {
  stats: {
    total_attempts: number;
    completed_attempts: number;
    skipped_attempts: number;
    total_practice_seconds: number;
    saved_questions_count: number;
    historical_questions_count: number;
    exam_papers_count: number;
    categories_covered: number;
    total_categories: number;
  };
  category_coverage: {
    category: string;
    attempted: number;
    historical_count: number;
    priority_score: number;
    is_under_practised: boolean;
    is_flagged_weak: boolean;
  }[];
  weak_and_under_practised: CategoryPriorityItem[];
  manual_weak_areas: WeakArea[];
  recent_questions: GeneratedQuestion[];
  top_themes: ThemePriorityItem[];
  confidence_level: ConfidenceLevel;
  low_confidence_warning?: string | null;
  active_profiles: PreparationProfile[];
  recommended_session: {
    category: string;
    theme_id?: string | null;
    theme_label: string;
    suggested_mode: GenerationMode;
    suggested_time_minutes: number;
    reason: string;
  };
}

export interface VisualLibraryItemProgress {
  subject_name: string;
  category_id: string;
  level_1_studied: boolean;
  level_2_reproduced: boolean;
  level_3_adapted: boolean;
  drill_time_seconds: number;
  notes: string;
  last_practiced_at?: string;
}

export interface VisualLibraryItem {
  name: string;
  primitives: string;
  proportions: string;
  level_3_mashup: string;
  reference_sheet_url?: string;
  reference_title?: string;
  reference_tag?: string;
  sketching_tips?: string[];
  user_progress?: VisualLibraryItemProgress;
}

export interface VisualLibrarySubgroup {
  group_name: string;
  items: VisualLibraryItem[];
}

export interface CuratedSheet {
  index: number;
  filename: string;
  local_path: string;
  caption: string;
  original_url?: string;
  tag?: string;
  year?: string;
  source?: string;
}

export interface VisualLibraryCategory {
  id: string;
  name: string;
  priority: string;
  priority_level: number;
  priority_percent: number;
  target_count: number;
  tagline: string;
  intro: string;
  slug: string;
  curated_sheets: CuratedSheet[];
  subgroups: VisualLibrarySubgroup[];
  stats?: {
    total_items: number;
    l1_count: number;
    l2_count: number;
    l3_count: number;
    mastery_percent: number;
  };
}

export interface VisualLibraryCatalogue {
  version: string;
  total_categories: number;
  total_target_subjects: number;
  methodology: {
    level_1: string;
    level_2: string;
    level_3: string;
  };
  categories: VisualLibraryCategory[];
  global_stats: {
    total_subjects: number;
    studied_recognition: number;
    reproduced_memory: number;
    adapted_exam: number;
    overall_mastery_percent: number;
  };
}

export interface DailyWorkoutItem {
  subject: VisualLibraryItem;
  category_id: string;
  category_name: string;
  curated_sheets: CuratedSheet[];
}

export type PartAQuestionType = 'NAT' | 'MSQ' | 'MCQ';

export interface PartAQuestion {
  id: string;
  exam: 'CEED' | 'UCEED' | 'NIFT';
  year: number;
  section: string;
  category?: string;
  subtopic?: string;
  question_type: PartAQuestionType;
  question_text: string;
  image_url?: string;
  is_dropped?: boolean;
  is_ai_generated?: boolean;
  options: string[];
  correct_answer: string;
  marks: number;
  negative_marks: number;
  explanation: string;
}

export interface PartACategorySummary {
  category: string;
  total: number;
  ceed: number;
  uceed?: number;
  nift: number;
  with_diagrams: number;
  ai_generated?: number;
  nat: number;
  msq: number;
  mcq: number;
  subtopics: string[];
}

export interface PartACBTPaper {
  id: string;
  title: string;
  exam: 'CEED' | 'UCEED' | 'NIFT';
  description: string;
  duration_minutes: number;
  sections: string[];
  group_by: 'question_type' | 'section';
  marking_summary: string;
  has_diagrams?: boolean;
  questions: PartAQuestion[];
  total_marks: number;
}

export interface PartAStudyNote {
  id: string;
  exam: 'CEED' | 'NIFT';
  title: string;
  badge: string;
  key_concepts: string[];
}

export interface PartATopicStats {
  total: number;
  attempted: number;
  correct: number;
  wrong: number;
  unattempted: number;
  score: number;
  max_score: number;
  negative_deducted: number;
  marks_lost: number;
}

export interface PartAQuestionResult {
  question_id: string;
  question_no: number;
  question_type: string;
  category: string;
  subtopic?: string;
  user_answer: string;
  correct_answer: string;
  status: 'correct' | 'wrong' | 'unattempted' | 'dropped';
  marks: number;
  negative_marks: number;
  delta: number;
}

export interface PartAAttemptRecord {
  id: string;
  paper_id: string;
  paper_title: string;
  exam: string;
  total_questions: number;
  attempted_count: number;
  correct_count: number;
  wrong_count: number;
  score: number;
  max_score: number;
  time_spent_seconds: number;
  section_breakdown: Record<string, { total: number; correct: number; wrong: number; score: number }>;
  topic_breakdown?: Record<string, PartATopicStats>;
  question_results?: PartAQuestionResult[];
  created_at: string;
}

export interface PartAQuestionProgressItem {
  question_id: string;
  category: string;
  status: 'correct' | 'wrong' | 'revealed';
  last_answer: string;
  attempts_count?: number;
  updated_at?: string;
}

export interface PartACategoryProgress {
  practiced: number;
  correct: number;
  wrong: number;
  revealed: number;
}

export interface PartAProgressResponse {
  profile_code: string;
  by_question: Record<string, PartAQuestionProgressItem>;
  by_category: Record<string, PartACategoryProgress>;
}

export interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  profile_code: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export type ReadinessLevel = 'unassessed' | 'weak' | 'moderate' | 'strong';
export type TargetExamsFocus = 'both' | 'ceed' | 'nift';
export type StudyTaskStatus = 'pending' | 'in_progress' | 'completed' | 'skipped';

export interface StudyPlanProfile {
  profile_code: string;
  daily_hours: number;
  target_exams: TargetExamsFocus;
  ceed_date: string;
  nift_date: string;
  updated_at: string;
}

export interface TopicReadinessItem {
  track: 'part_a' | 'part_b';
  category: string;
  exam_relevance: 'CEED' | 'NIFT' | 'BOTH';
  level: ReadinessLevel;
  attempted_count: number;
  correct_count: number;
  wrong_count: number;
  accuracy: number | null;
  relevant_to_target: boolean;
  note: string;
}

export interface ReadinessSummary {
  strong_count: number;
  moderate_count: number;
  weak_count: number;
  unassessed_count: number;
  part_a_unassessed: string[];
  part_b_unassessed: string[];
  days_to_ceed: number | null;
  days_to_nift: number | null;
  calibration_needed: boolean;
}

export interface StudyPlanTask {
  id: string;
  profile_code: string;
  plan_date: string;
  title: string;
  track: 'part_a' | 'part_b' | 'cbt' | 'gk' | 'custom';
  exam: string;
  category: string;
  target_minutes: number;
  target_questions: number;
  action_type: 'part_a_drill' | 'part_b_sketch' | 'part_a_cbt' | 'part_b_mock' | 'current_gk' | 'custom';
  is_diagnostic: boolean;
  status: StudyTaskStatus;
  source: 'auto' | 'manual';
  sort_order: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StudyPlanTodayResponse {
  plan_date: string;
  profile: StudyPlanProfile;
  part_a_topics: TopicReadinessItem[];
  part_b_topics: TopicReadinessItem[];
  readiness_summary: ReadinessSummary;
  tasks: StudyPlanTask[];
  strategy_phase?: string;
  strategy_headline?: string;
  gat_focus?: string;
  cat_focus?: string;
  auto_synced_from_insights?: boolean;
}

export type SavedItemType = 'part_a' | 'historical' | 'dna';

export interface SavedItemsResponse {
  profile_code: string;
  part_a_ids: string[];
  historical_ids: string[];
  dna_ids: string[];
}

export interface DailyReceiptLineItem {
  label: string;
  detail: string;
  minutes: number;
  kind: 'task' | 'part_a' | 'cbt' | 'sketch';
}

export interface DailyReceiptResponse {
  receipt_date: string;
  profile: StudyPlanProfile;
  completed_tasks_count: number;
  part_a_questions_count: number;
  part_a_correct_count: number;
  cbt_mocks_count: number;
  sketches_logged_count: number;
  total_minutes: number;
  items: DailyReceiptLineItem[];
  active_dates: string[];
}

export interface CalendarDaySummary {
  date: string;
  completed_tasks_count: number;
  part_a_questions_count: number;
  part_a_correct_count: number;
  cbt_mocks_count: number;
  sketches_logged_count: number;
  total_minutes: number;
  items: DailyReceiptLineItem[];
}

export interface CalendarMonthResponse {
  year: number;
  month: number;
  profile: StudyPlanProfile;
  days: Record<string, CalendarDaySummary>;
}

export interface PresentGkDnaItem {
  theme: string;
  past_count: number;
  share_pct: number;
}

export interface PresentGkClusterSummary {
  cluster: string;
  total: number;
  practiced: number;
  correct: number;
}

export interface PresentGkQuestion extends PartAQuestion {
  gk_cluster?: string;
  is_present_context?: boolean;
}

export interface PresentGkOverview {
  total_past_gk: number;
  total_present_gk: number;
  practiced_count: number;
  correct_count: number;
  past_gk_dna: PresentGkDnaItem[];
  clusters: PresentGkClusterSummary[];
  questions: PresentGkQuestion[];
}

export interface InsightsAreaItem {
  track: 'part_a' | 'part_b';
  category: string;
  exam_relevance: 'CEED' | 'NIFT' | 'BOTH';
  level: ReadinessLevel;
  attempted_count: number;
  correct_count: number;
  wrong_count: number;
  accuracy: number | null;
  marks_lost: number;
  relevant_to_target: boolean;
  note: string;
}

export interface InsightsPartAChartItem {
  category: string;
  short_label: string;
  accuracy: number;
  target_accuracy: number;
  gap: number;
  attempted: number;
  correct: number;
  wrong: number;
  marks_lost: number;
  level: ReadinessLevel;
  exam_relevance: string;
  relevant_to_target: boolean;
  note: string;
}

export interface InsightsPartBChartItem {
  category: string;
  short_label: string;
  sketches: number;
  competence_pct: number;
  level: ReadinessLevel;
  exam_relevance: string;
  relevant_to_target: boolean;
  note: string;
}

export interface InsightsTrendPoint {
  label: string;
  date: string;
  paper_title: string;
  score_pct: number;
  accuracy_pct: number;
  attempted_pct: number;
  exam: string;
}

export interface InsightsRoadmapBlock {
  track: 'part_a' | 'part_b' | 'cbt' | 'gk' | 'custom';
  exam: string;
  category: string;
  title: string;
  minutes: number;
  action_hint: string;
}

export interface InsightsRoadmapDay {
  date_iso: string;
  day_label: string;
  days_to_nift: number | null;
  days_to_ceed: number | null;
  active_exam: string;
  phase: string;
  headline: string;
  competence_goal: string;
  allocated_minutes: number;
  blocks: InsightsRoadmapBlock[];
}

export interface ReadinessInsightsResponse {
  overview: {
    overall_competence_score: number;
    competence_tier: string;
    gat_readiness_pct?: number;
    cat_readiness_pct?: number;
    part_a_calibrated_count?: number;
    part_a_total_count?: number;
    part_b_calibrated_count?: number;
    part_b_total_count?: number;
    strong_count: number;
    needs_work_count: number;
    weak_count: number;
    unassessed_count: number;
    days_to_nift: number | null;
    days_to_ceed: number | null;
    target_exams: TargetExamsFocus;
    daily_hours: number;
    total_part_a_graded: number;
    overall_part_a_accuracy: number;
    total_part_b_sketches: number;
    present_gk_practiced: number;
    present_gk_total: number;
  };
  executive_insights: {
    severity: 'critical' | 'warning' | 'info' | 'positive';
    title: string;
    detail: string;
  }[];
  strong_areas: InsightsAreaItem[];
  needs_work_areas: InsightsAreaItem[];
  weak_areas: InsightsAreaItem[];
  unassessed_areas: InsightsAreaItem[];
  part_a_chart: InsightsPartAChartItem[];
  part_b_chart: InsightsPartBChartItem[];
  level_distribution: { status: string; label: string; count: number; fill: string }[];
  attempt_trend: InsightsTrendPoint[];
  daily_roadmap: InsightsRoadmapDay[];
}

export interface PartAYearPaperMeta {
  paper_id: string;
  exam: 'NIFT' | 'CEED' | 'UCEED';
  year: number;
  title: string;
  duration_minutes: number;
  question_count: number;
  total_marks: number;
  has_diagrams: boolean;
  marking_summary: string;
}

export interface PartBYearPaperMeta {
  exam: 'CEED' | 'NIFT';
  year: number;
  title: string;
  question_count: number;
  duration_minutes: number;
  total_marks: number;
  categories: string[];
}

export interface ExamYearCatalogResponse {
  exams: {
    id: 'NIFT' | 'CEED' | 'UCEED' | 'NID';
    label: string;
    years: number[];
  }[];
  part_a_year_papers: PartAYearPaperMeta[];
  part_b_year_papers: PartBYearPaperMeta[];
}

