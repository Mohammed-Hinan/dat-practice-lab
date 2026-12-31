import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  Loader2,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  api,
  getActiveProfileCode,
  loadLocalStudyPlan,
  saveLocalStudyPlan,
} from '../api';
import { saveSketchToIndexedDB } from '../utils/sketchStorage';
import type {
  ExamTrack,
  NavSection,
  SelfDifficulty,
  StudyPlanProfile,
  StudyPlanTask,
  StudyPlanTodayResponse,
  TargetExamsFocus,
  TaxonomyData,
  TopicReadinessItem,
} from '../types';

export interface LaunchSketchTaskPayload {
  categories: string[];
  examTrack: ExamTrack;
  timeMinutes: number;
  taskId?: string;
}

interface TodayPlannerProps {
  taxonomy: TaxonomyData;
  profileCode?: string;
  refreshTrigger?: number;
  isVisible?: boolean;
  calibratePromptNonce?: number;
  onLaunchPartADrill: (
    category: string,
    taskId?: string,
    isDiagnostic?: boolean,
    targetMinutes?: number,
    targetExam?: 'CEED' | 'NIFT'
  ) => void;
  onLaunchPartACBT: (exam?: 'CEED' | 'NIFT', taskId?: string, targetMinutes?: number) => void;
  onLaunchSketchTask: (payload: LaunchSketchTaskPayload) => void;
  onNavigate: (section: NavSection) => void;
  onSketchSaved?: () => void;
  onOpenReceipt?: () => void;
  onOpenCalendar?: () => void;
}

const HOUR_PRESETS = [1, 1.5, 2, 3, 4, 6];

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function levelBadge(level: TopicReadinessItem['level']): { label: string; cls: string } {
  if (level === 'strong') {
    return { label: 'Strong', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
  }
  if (level === 'moderate') {
    return { label: 'Moderate', cls: 'bg-sky-50 text-sky-900 border-sky-200' };
  }
  if (level === 'weak') {
    return { label: 'Weak', cls: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
  return { label: 'Unassessed', cls: 'bg-amber-50 text-amber-900 border-amber-200' };
}

export const TodayPlanner: React.FC<TodayPlannerProps> = ({
  taxonomy,
  profileCode,
  refreshTrigger = 0,
  isVisible = true,
  calibratePromptNonce = 0,
  onLaunchPartADrill,
  onLaunchPartACBT,
  onLaunchSketchTask,
  onNavigate,
  onSketchSaved,
  onOpenReceipt,
  onOpenCalendar,
}) => {
  const activeProfileCode = profileCode || getActiveProfileCode();
  const todayStr = getTodayDateString();

  const [plan, setPlan] = useState<StudyPlanTodayResponse | null>(() =>
    loadLocalStudyPlan(activeProfileCode)
  );
  const [loading, setLoading] = useState(!loadLocalStudyPlan(activeProfileCode));
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Setup & matrix toggles
  const [setupOpen, setSetupOpen] = useState(false);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [calibrationPromptVisible, setCalibrationPromptVisible] = useState(false);

  // Editable profile draft fields
  const [customHours, setCustomHours] = useState<string>('3');
  const [ceedDateInput, setCeedDateInput] = useState('2027-01-17');
  const [niftDateInput, setNiftDateInput] = useState('2027-01-10');

  // Add Custom Task form
  const [addingTask, setAddingTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTrack, setNewTrack] = useState<'part_a' | 'part_b' | 'custom'>('part_b');
  const [newExam, setNewExam] = useState<'BOTH' | 'CEED' | 'NIFT'>('BOTH');
  const [newCat, setNewCat] = useState('Product sketch');
  const [newMinutes, setNewMinutes] = useState(25);
  const [newNotes, setNewNotes] = useState('');

  // Inline Edit Task state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMinutes, setEditMinutes] = useState(20);
  const [editExam, setEditExam] = useState('BOTH');
  const [editNotes, setEditNotes] = useState('');

  // Quick inline timer-only edit state on checklist cards
  const [editingTimerTaskId, setEditingTimerTaskId] = useState<string | null>(null);
  const [timerDraftMinutes, setTimerDraftMinutes] = useState('15');

  // Quick Upload Sketch directly from a Today task
  const [uploadTargetTask, setUploadTargetTask] = useState<StudyPlanTask | null>(null);
  const [uploadDiff, setUploadDiff] = useState<SelfDifficulty>('Medium');
  const [uploadingSketch, setUploadingSketch] = useState(false);
  const sketchInputRef = useRef<HTMLInputElement>(null);

  const syncFromServer = async (preferDirectGet = false) => {
    setError(null);
    const rawCached = loadLocalStudyPlan(activeProfileCode);
    const cached =
      rawCached && rawCached.profile?.nift_date === '2027-02-07'
        ? { ...rawCached, profile: { ...rawCached.profile, nift_date: '2027-01-10' } }
        : rawCached;
    try {
      let data: StudyPlanTodayResponse;
      if (!preferDirectGet && cached && cached.plan_date === todayStr && cached.tasks.length > 0) {
        data = await api.syncStudyPlan({
          plan_date: todayStr,
          profile: cached.profile,
          tasks: cached.tasks,
        });
      } else {
        data = await api.getStudyPlanToday(todayStr);
      }
      setPlan(data);
      saveLocalStudyPlan(data, activeProfileCode);
      setCustomHours(String(data.profile.daily_hours));
      setCeedDateInput(data.profile.ceed_date || '2027-01-17');
      setNiftDateInput(data.profile.nift_date || '2027-01-10');
      if (data.auto_synced_from_insights) {
        setStatusMsg('Plan dynamically updated from your latest Readiness Insights to maximize GAT & CAT score.');
      }
    } catch (err) {
      if (cached) {
        setPlan(cached);
        setCustomHours(String(cached.profile.daily_hours));
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load Today plan.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    syncFromServer(refreshTrigger > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfileCode, refreshTrigger]);

  useEffect(() => {
    if (isVisible) {
      void syncFromServer(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible]);

  useEffect(() => {
    if (calibratePromptNonce > 0) {
      setCalibrationPromptVisible(true);
      setMatrixOpen(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [calibratePromptNonce]);

  const commitPlanState = (next: StudyPlanTodayResponse) => {
    setPlan(next);
    saveLocalStudyPlan(next, activeProfileCode);
  };

  const handleProfileChange = async (
    patch: Partial<Pick<StudyPlanProfile, 'daily_hours' | 'target_exams' | 'ceed_date' | 'nift_date'>>,
    autoRegenerate = true
  ) => {
    setBusyAction(true);
    setError(null);
    setStatusMsg(null);
    try {
      await api.updateStudyPlanProfile(patch);
      const next = autoRegenerate
        ? await api.regenerateStudyPlan({
            plan_date: todayStr,
            keep_completed: true,
            keep_manual: true,
          })
        : await api.getStudyPlanToday(todayStr);
      commitPlanState(next);
      setCustomHours(String(next.profile.daily_hours));
      setStatusMsg(
        autoRegenerate
          ? `Checklist adapted for ${next.profile.daily_hours}h/day (${next.profile.target_exams.toUpperCase()}).`
          : 'Exam dates saved.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update study preferences.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRegenerateRemaining = async () => {
    setBusyAction(true);
    setError(null);
    setStatusMsg(null);
    try {
      const next = await api.regenerateStudyPlan({
        plan_date: todayStr,
        keep_completed: true,
        keep_manual: true,
      });
      commitPlanState(next);
      setStatusMsg('Remaining tasks re-balanced using your latest accuracy & hours.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not re-balance checklist.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleTaskDone = async (task: StudyPlanTask) => {
    const nextStatus = task.status === 'completed' ? 'pending' : 'completed';
    if (!plan) return;
    const optimistic: StudyPlanTodayResponse = {
      ...plan,
      tasks: plan.tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)),
    };
    commitPlanState(optimistic);
    try {
      const updated = await api.updateStudyPlanTask(task.id, { status: nextStatus });
      commitPlanState({
        ...optimistic,
        tasks: optimistic.tasks.map((t) => (t.id === updated.id ? updated : t)),
      });
    } catch {
      // keep optimistic local update
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!plan) return;
    const remaining = plan.tasks.filter((t) => t.id !== taskId);
    commitPlanState({ ...plan, tasks: remaining });
    try {
      await api.deleteStudyPlanTask(taskId);
    } catch {
      // ignore offline
    }
  };

  const startEditingTask = (t: StudyPlanTask) => {
    setEditingTaskId(t.id);
    setEditTitle(t.title);
    setEditMinutes(t.target_minutes);
    setEditExam(t.exam || 'BOTH');
    setEditNotes(t.notes || '');
  };

  const handleSaveTaskEdit = async (e: React.FormEvent, taskId: string) => {
    e.preventDefault();
    if (!plan || !editTitle.trim()) return;
    const patch = {
      title: editTitle.trim(),
      target_minutes: Math.max(1, Math.min(240, Number(editMinutes) || 20)),
      exam: editExam,
      notes: editNotes.trim(),
    };
    try {
      const updated = await api.updateStudyPlanTask(taskId, patch);
      commitPlanState({
        ...plan,
        tasks: plan.tasks.map((t) => (t.id === taskId ? updated : t)),
      });
    } catch {
      commitPlanState({
        ...plan,
        tasks: plan.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
      });
    }
    setEditingTaskId(null);
  };

  const handleSaveInlineTimer = async (taskId: string) => {
    if (!plan) return;
    const parsed = Math.max(1, Math.min(240, Math.round(Number(timerDraftMinutes) || 15)));
    setEditingTimerTaskId(null);
    commitPlanState({
      ...plan,
      tasks: plan.tasks.map((t) => (t.id === taskId ? { ...t, target_minutes: parsed } : t)),
    });
    try {
      const updated = await api.updateStudyPlanTask(taskId, { target_minutes: parsed });
      commitPlanState({
        ...plan,
        tasks: plan.tasks.map((t) => (t.id === taskId ? updated : t)),
      });
    } catch {
      // keep optimistic local update
    }
  };

  const handleCreateCustomTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || newTitle.trim().length < 2) return;
    setBusyAction(true);
    try {
      const created = await api.createStudyPlanTask({
        plan_date: todayStr,
        title: newTitle.trim(),
        track: newTrack,
        exam: newExam,
        category: newCat,
        target_minutes: Math.max(1, Math.min(240, Number(newMinutes) || 25)),
        action_type: newTrack === 'part_a' ? 'part_a_drill' : newTrack === 'part_b' ? 'part_b_sketch' : 'custom',
        notes: newNotes.trim(),
      });
      commitPlanState({ ...plan, tasks: [...plan.tasks, created] });
      setNewTitle('');
      setNewNotes('');
      setAddingTask(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add task.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLaunchTask = (task: StudyPlanTask) => {
    if (task.action_type === 'part_a_drill') {
      const targetEx = task.exam === 'NIFT' ? 'NIFT' : task.exam === 'CEED' ? 'CEED' : undefined;
      onLaunchPartADrill(
        task.category || 'Visualization & Spatial Ability',
        task.id,
        task.is_diagnostic,
        task.is_diagnostic ? 10 : task.target_minutes,
        targetEx
      );
      return;
    }
    if (task.action_type === 'part_a_cbt') {
      onLaunchPartACBT(
        task.exam === 'NIFT' ? 'NIFT' : 'CEED',
        task.id,
        task.target_minutes
      );
      return;
    }
    if (task.action_type === 'part_b_sketch') {
      const ex: ExamTrack =
        task.exam === 'CEED' ? 'ceed' : task.exam === 'NIFT' ? 'nift' : 'both';
      onLaunchSketchTask({
        categories: task.category ? [task.category] : ['Product sketch'],
        examTrack: ex,
        timeMinutes: Math.min(240, Math.max(1, task.target_minutes || 25)),
        taskId: task.id,
      });
      return;
    }
    if (task.action_type === 'current_gk') {
      onNavigate('current_gk');
      return;
    }
    if (task.action_type === 'part_b_mock') {
      onNavigate('simulator');
    }
  };

  const triggerSketchUploadForTask = (task: StudyPlanTask) => {
    setUploadTargetTask(task);
    sketchInputRef.current?.click();
  };

  const handleSketchFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const task = uploadTargetTask;
    if (!file || !task) return;

    setUploadingSketch(true);
    setError(null);
    try {
      const attempt = await api.createAttempt({
        question_id: null,
        question_title: task.title.replace(/\s*\+\s*Upload Photo/i, '').trim(),
        category: taxonomy.categories.includes(task.category) ? task.category : 'Drawing',
        programme_tags: [task.exam === 'CEED' ? 'CEED Part B' : task.exam === 'NIFT' ? 'NIFT CAT' : 'Mixed'],
        exam_paper_id: null,
        time_allocated_minutes: task.target_minutes || 30,
        time_spent_seconds: Math.max(60, (task.target_minutes || 25) * 60),
        self_difficulty: uploadDiff,
        status: 'completed',
        notes: task.notes || 'Uploaded from Today checklist.',
        rubric_revealed: true,
      });

      const savedImg = await saveSketchToIndexedDB(file, {
        profile_code: activeProfileCode,
        attempt_id: attempt.id,
        question_title: attempt.question_title,
        category: attempt.category,
        exam_tag: task.exam || 'BOTH',
        time_spent_seconds: attempt.time_spent_seconds,
        self_difficulty: uploadDiff,
        notes: attempt.notes,
      });

      if (task.status !== 'completed') {
        await handleToggleTaskDone(task);
      }
      setStatusMsg(
        `Sketch saved locally (${Math.round(savedImg.size_bytes / 1024)} KB) & added to My Log & Sketchbook!`
      );
      onSketchSaved?.();
      await syncFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save sketch image.');
    } finally {
      setUploadingSketch(false);
      setUploadTargetTask(null);
    }
  };

  const taskStats = useMemo(() => {
    const list = plan?.tasks || [];
    const done = list.filter((t) => t.status === 'completed').length;
    const plannedMin = list.reduce((s, t) => s + t.target_minutes, 0);
    const doneMin = list
      .filter((t) => t.status === 'completed')
      .reduce((s, t) => s + t.target_minutes, 0);
    return { total: list.length, done, plannedMin, doneMin };
  }, [plan]);

  if (loading && !plan) {
    return (
      <div className="py-16 text-center text-sm text-[#777777]">
        Building your adaptive Today checklist...
      </div>
    );
  }

  const profile = plan?.profile;
  const summary = plan?.readiness_summary;
  const partATopics = (plan?.part_a_topics || []).filter((t) => t.relevant_to_target);
  const partBTopics = (plan?.part_b_topics || []).filter((t) => t.relevant_to_target);
  const unassessedPartA = partATopics.filter((t) => t.level === 'unassessed');
  const weakTopics = [...partATopics, ...partBTopics].filter((t) => t.level === 'weak');
  const pctDone = taskStats.total > 0 ? Math.round((taskStats.done / taskStats.total) * 100) : 0;

  return (
    <div className="space-y-8">
      <input
        ref={sketchInputRef}
        type="file"
        accept="image/*"
        onChange={handleSketchFileChosen}
        className="hidden"
      />

      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-5 pb-5 border-b border-[#dddddd] anim-in">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#777777] mb-1.5">
            <span className="inline-flex items-center gap-1 font-medium text-[#111111]">
              <Calendar className="w-3.5 h-3.5 text-[#df2924]" />
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                day: 'numeric',
                month: 'short',
              })}
            </span>
            {summary?.days_to_ceed != null && summary.days_to_ceed >= 0 && profile?.target_exams !== 'nift' && (
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#dddddd] text-[11px] font-semibold text-[#111111]">
                CEED: {summary.days_to_ceed}d left
              </span>
            )}
            {summary?.days_to_nift != null && summary.days_to_nift >= 0 && profile?.target_exams !== 'ceed' && (
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#dddddd] text-[11px] font-semibold text-[#111111]">
                NIFT: {summary.days_to_nift}d left
              </span>
            )}
          </div>
          <h1 className="text-[28px] sm:text-[36px] leading-[1.12] font-medium tracking-[-0.025em] text-[#111111]">
            Today&apos;s Plan
          </h1>
          <p className="text-sm text-[#666666] mt-1">
            Tailored for your {profile?.daily_hours ?? 3}h budget, upcoming exams, and topic strength.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenReceipt && (
            <button
              type="button"
              onClick={onOpenReceipt}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-[10px] bg-[#f7f3e8] border border-dashed border-[#2a2926]/45 text-[#2a2926] hover:bg-[#efe8d5] hover:border-[#2a2926] font-mono-exam text-xs font-semibold cursor-pointer transition-colors"
              title="Print daily study receipt & countdown calendar"
            >
              <Receipt className="w-3.5 h-3.5" />
              Daily Receipt
            </button>
          )}
          {onOpenCalendar && (
            <button
              type="button"
              onClick={onOpenCalendar}
              className="juice-btn juice-btn-white !h-10 !px-3.5 !text-xs"
              title="Open Tear-Off Study Calendar & pin notes"
            >
              <Calendar className="w-3.5 h-3.5 text-[#df2924]" />
              Study Calendar
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="juice-btn juice-btn-white !h-10 !px-3.5 !text-xs"
          >
            <Camera className="w-3.5 h-3.5" />
            My Sketchbook &amp; Log
          </button>
          <button
            type="button"
            onClick={handleRegenerateRemaining}
            disabled={busyAction}
            className="juice-btn juice-btn-primary !h-10 !px-4 !text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
            Re-balance Tasks
          </button>
        </div>
      </header>

      {error && (
        <div className="rounded-[12px] border border-[#df2924] bg-white px-4 py-3 text-xs text-[#df2924] font-medium">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-[12px] border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            {statusMsg}
          </span>
          <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {calibrationPromptVisible && (summary?.unassessed_count ?? 0) > 0 && (
        <section
          aria-label="Uncalibrated Topics Prompt"
          className="rounded-[16px] border-2 border-[#df2924] bg-amber-50/80 p-5 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-exam font-bold uppercase tracking-wider text-[#df2924]">
                <Sparkles className="w-3.5 h-3.5" />
                Action Requested • {summary?.unassessed_count} Uncalibrated Areas
              </div>
              <h2 className="text-base font-bold text-[#111111]">
                Calibrate these unassessed topics now to unlock your exact exam readiness score
              </h2>
              <p className="text-xs text-[#555555]">
                Pick any unassessed Part A topic below for a strict 10-question diagnostic under 10 mins, or sketch one baseline Part B skill.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCalibrationPromptVisible(false)}
              aria-label="Dismiss calibration prompt"
              className="p-1.5 rounded-lg text-[#555555] hover:text-[#111111] hover:bg-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {unassessedPartA.map((t) => (
              <button
                key={`prompt-pa-${t.category}`}
                type="button"
                onClick={() =>
                  onLaunchPartADrill(
                    t.category,
                    undefined,
                    true,
                    10,
                    t.exam_relevance === 'NIFT' ? 'NIFT' : t.exam_relevance === 'CEED' ? 'CEED' : undefined
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white border border-[#111111] hover:bg-[#111111] hover:text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <span>{t.category}</span>
                <span className="text-[#df2924] font-mono-exam">10m →</span>
              </button>
            ))}
            {partBTopics
              .filter((t) => t.level === 'unassessed')
              .map((t) => (
                <button
                  key={`prompt-pb-${t.category}`}
                  type="button"
                  onClick={() =>
                    onLaunchSketchTask({
                      categories: [t.category],
                      examTrack:
                        t.exam_relevance === 'CEED' ? 'ceed' : t.exam_relevance === 'NIFT' ? 'nift' : 'both',
                      timeMinutes: 25,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white border border-[#dddddd] hover:border-[#111111] text-xs font-semibold text-[#111111] cursor-pointer transition-colors"
                >
                  <span>Sketch: {t.category}</span>
                  <span className="font-mono-exam text-[#666666]">25m →</span>
                </button>
              ))}
          </div>
        </section>
      )}

      {/* Insights-Driven Max Score Strategy Banner */}
      {plan?.strategy_headline && (
        <section className="rounded-[16px] border border-[#111111]/15 bg-[#faf9f7] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-mono-exam font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#111111] text-white">
                {plan.strategy_phase || 'Adaptive Strategy'}
              </span>
              <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                Auto-Synced with Insights
              </span>
              <span className="text-sm font-bold text-[#111111]">{plan.strategy_headline}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('insights')}
              className="text-xs font-bold text-[#df2924] hover:underline cursor-pointer shrink-0"
            >
              Readiness &amp; Graphs →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {plan.gat_focus && (
              <div className="bg-white border border-[#dddddd] rounded-[10px] px-3.5 py-2.5">
                <div className="text-[10px] font-mono-exam uppercase tracking-wider text-[#666666] font-bold">
                  GAT / Part A Score Maximizer
                </div>
                <div className="text-[#111111] font-medium mt-0.5">{plan.gat_focus}</div>
              </div>
            )}
            {plan.cat_focus && (
              <div className="bg-white border border-[#dddddd] rounded-[10px] px-3.5 py-2.5">
                <div className="text-[10px] font-mono-exam uppercase tracking-wider text-[#666666] font-bold">
                  CAT / Part B Score Maximizer
                </div>
                <div className="text-[#111111] font-medium mt-0.5">{plan.cat_focus}</div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Time Budget & Exam Controls Bar */}
      <section className="juice-builder p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Daily Hours */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#111111] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#777777]" />
              Hours I Can Dedicate Today
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {HOUR_PRESETS.map((hr) => {
                const active = Math.abs((profile?.daily_hours ?? 3) - hr) < 0.05;
                return (
                  <button
                    key={hr}
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleProfileChange({ daily_hours: hr }, true)}
                    className={`juice-chip !px-3 !py-1.5 text-xs ${active ? 'active' : ''}`}
                  >
                    {hr}h
                  </button>
                );
              })}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Math.max(0.5, Math.min(12, parseFloat(customHours) || 3));
                  void handleProfileChange({ daily_hours: parsed }, true);
                }}
                className="inline-flex items-center gap-1 ml-1"
              >
                <input
                  aria-label="Custom daily study hours"
                  type="number"
                  min={0.5}
                  max={12}
                  step={0.5}
                  value={customHours}
                  onChange={(e) => setCustomHours(e.target.value)}
                  className="w-16 h-8 px-2 bg-white border-[1.5px] border-[#dddddd] rounded-[8px] font-mono-exam text-xs text-center focus:outline-none focus:border-[#111111]"
                />
                <button
                  type="submit"
                  disabled={busyAction}
                  className="text-xs font-semibold px-2.5 h-8 rounded-[8px] border border-[#dddddd] bg-white hover:border-[#111111] cursor-pointer"
                >
                  Apply
                </button>
              </form>
            </div>
          </div>

          {/* Target Exams Focus */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#111111] flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[#777777]" />
                Exams Ahead
              </span>
              <button
                type="button"
                onClick={() => setSetupOpen((v) => !v)}
                className="text-[11px] font-semibold text-[#df2924] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Edit Dates
                <ChevronDown className={`w-3 h-3 transition-transform ${setupOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'both', label: 'CEED + NIFT' },
                  { id: 'ceed', label: 'CEED Only' },
                  { id: 'nift', label: 'NIFT Only' },
                ] as { id: TargetExamsFocus; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleProfileChange({ target_exams: opt.id }, true)}
                  className={`juice-chip !px-3 !py-1.5 text-xs ${
                    profile?.target_exams === opt.id ? 'active' : ''
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {setupOpen && (
          <div className="pt-3 border-t border-[#dddddd] flex flex-wrap items-end gap-4">
            <div>
              <label htmlFor="ceed-date" className="block text-[11px] font-semibold text-[#555555] mb-1">
                Target CEED Exam Date
              </label>
              <input
                id="ceed-date"
                type="date"
                value={ceedDateInput}
                onChange={(e) => setCeedDateInput(e.target.value)}
                className="h-9 px-3 bg-white border border-[#dddddd] rounded-[8px] text-xs font-mono-exam"
              />
            </div>
            <div>
              <label htmlFor="nift-date" className="block text-[11px] font-semibold text-[#555555] mb-1">
                Target NIFT Exam Date
              </label>
              <input
                id="nift-date"
                type="date"
                value={niftDateInput}
                onChange={(e) => setNiftDateInput(e.target.value)}
                className="h-9 px-3 bg-white border border-[#dddddd] rounded-[8px] text-xs font-mono-exam"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                handleProfileChange(
                  { ceed_date: ceedDateInput, nift_date: niftDateInput },
                  true
                )
              }
              disabled={busyAction}
              className="juice-btn juice-btn-white !h-9 !px-4 !text-xs"
            >
              Save Exam Dates &amp; Re-balance
            </button>
          </div>
        )}
      </section>

      {/* Diagnostic Calibration Prompt + Section Strength Matrix */}
      <section className="juice-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-[16px] font-semibold text-[#111111] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#df2924]" />
              Your Topic Strengths &amp; Calibration
            </h2>
            <p className="text-xs text-[#666666]">
              Evaluated from your past Part A accuracy (3+ Qs/topic) &amp; completed sketches (1+/skill).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-semibold">
            <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
              {summary?.weak_count ?? 0} Weak
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
              {summary?.unassessed_count ?? 0} Unassessed
            </span>
            <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-900 border border-sky-200">
              {summary?.moderate_count ?? 0} Moderate
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
              {summary?.strong_count ?? 0} Strong
            </span>
            <button
              type="button"
              onClick={() => setMatrixOpen((v) => !v)}
              className="text-xs font-semibold text-[#111111] hover:text-[#df2924] ml-1 inline-flex items-center gap-1 cursor-pointer"
            >
              {matrixOpen ? 'Hide Matrix' : 'View All Sections'}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${matrixOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Highlight Unassessed Topics needing 10 diagnostic Qs */}
        {unassessedPartA.length > 0 && (
          <div className="rounded-[12px] bg-[#faf9f7] border border-[#dddddd] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-[#111111]">
              Don&apos;t know your baseline in {unassessedPartA.length} Part A{' '}
              {unassessedPartA.length === 1 ? 'topic' : 'topics'} yet — pick one to solve 10 diagnostic Qs:
            </div>
            <div className="flex flex-wrap gap-2">
              {unassessedPartA.slice(0, matrixOpen ? unassessedPartA.length : 5).map((t) => (
                <button
                  key={t.category}
                  type="button"
                  onClick={() =>
                    onLaunchPartADrill(
                      t.category,
                      undefined,
                      true,
                      10,
                      t.exam_relevance === 'NIFT' ? 'NIFT' : t.exam_relevance === 'CEED' ? 'CEED' : undefined
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-white border border-[#dddddd] hover:border-[#111111] text-xs font-medium text-[#111111] cursor-pointer transition-colors"
                >
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                    {t.exam_relevance}
                  </span>
                  <span>{t.category}</span>
                  <span className="text-[#df2924] font-semibold">10 Qs (10m) →</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {weakTopics.length > 0 && !matrixOpen && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#555555]">
            <span className="font-semibold text-[#111111]">Focus areas:</span>
            {weakTopics.map((w) => (
              <span
                key={`${w.track}-${w.category}`}
                className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 font-medium"
              >
                {w.category}
                {w.accuracy != null ? ` (${Math.round(w.accuracy)}%)` : ''}
              </span>
            ))}
          </div>
        )}

        {matrixOpen && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-[#dddddd]">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#777777]">
                Part A Sections ({partATopics.length})
              </div>
              <div className="divide-y divide-[#eeeeee] border border-[#dddddd] rounded-[12px] overflow-hidden">
                {partATopics.map((t) => {
                  const badge = levelBadge(t.level);
                  return (
                    <div
                      key={t.category}
                      className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111111] truncate">{t.category}</div>
                        <div className="text-[11px] text-[#777777]">{t.note}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onLaunchPartADrill(
                              t.category,
                              undefined,
                              t.level === 'unassessed',
                              t.level === 'unassessed' ? 10 : undefined,
                              t.exam_relevance === 'NIFT' ? 'NIFT' : t.exam_relevance === 'CEED' ? 'CEED' : undefined
                            )
                          }
                          className="text-[11px] font-semibold text-[#111111] hover:text-[#df2924] underline cursor-pointer"
                        >
                          {t.level === 'unassessed' ? '10 Qs (10m)' : '10 Qs'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#777777]">
                Part B &amp; CAT Sketching ({partBTopics.length})
              </div>
              <div className="divide-y divide-[#eeeeee] border border-[#dddddd] rounded-[12px] overflow-hidden">
                {partBTopics.map((t) => {
                  const badge = levelBadge(t.level);
                  return (
                    <div
                      key={t.category}
                      className="px-3.5 py-2.5 bg-white flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111111] truncate">{t.category}</div>
                        <div className="text-[11px] text-[#777777]">{t.note}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onLaunchSketchTask({
                              categories: [t.category],
                              examTrack:
                                t.exam_relevance === 'CEED'
                                  ? 'ceed'
                                  : t.exam_relevance === 'NIFT'
                                    ? 'nift'
                                    : 'both',
                              timeMinutes: 25,
                            })
                          }
                          className="text-[11px] font-semibold text-[#111111] hover:text-[#df2924] underline cursor-pointer"
                        >
                          Sketch
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Today's Editable Checklist */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-[220px]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#111111]">
              <span>
                Today&apos;s Checklist ({taskStats.done}/{taskStats.total} done • {taskStats.doneMin}/
                {taskStats.plannedMin} min)
              </span>
              <span className="font-mono-exam text-[#777777]">{pctDone}%</span>
            </div>
            <div className="h-2 bg-[#eceae4] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#2f6e49] transition-all duration-300"
                style={{ width: `${pctDone}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAddingTask((v) => !v)}
            className="juice-btn juice-btn-white !h-9 !px-3.5 !text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Custom Task
          </button>
        </div>

        {/* Add Custom Task Form */}
        {addingTask && (
          <form
            onSubmit={handleCreateCustomTask}
            className="juice-card p-5 space-y-3 border-[1.5px] border-[#111111]"
          >
            <div className="text-sm font-semibold text-[#111111]">Add Task to Today&apos;s Checklist</div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Practice 2-point perspective kitchen sketch + colour"
                className="sm:col-span-6 h-10 px-3 bg-white border border-[#dddddd] rounded-[10px] text-sm"
              />
              <select
                aria-label="New task type"
                value={newTrack}
                onChange={(e) => setNewTrack(e.target.value as 'part_a' | 'part_b' | 'custom')}
                className="sm:col-span-2 h-10 px-2.5 bg-white border border-[#dddddd] rounded-[10px] text-xs font-medium"
              >
                <option value="part_b">Sketching</option>
                <option value="part_a">Part A Drill</option>
                <option value="custom">Custom / Revision</option>
              </select>
              <select
                aria-label="New task exam"
                value={newExam}
                onChange={(e) => setNewExam(e.target.value as 'BOTH' | 'CEED' | 'NIFT')}
                className="sm:col-span-2 h-10 px-2.5 bg-white border border-[#dddddd] rounded-[10px] text-xs font-medium"
              >
                <option value="BOTH">CEED + NIFT</option>
                <option value="CEED">CEED</option>
                <option value="NIFT">NIFT</option>
              </select>
              <input
                aria-label="Task duration in minutes"
                type="number"
                min={1}
                max={240}
                value={newMinutes}
                onChange={(e) => setNewMinutes(Number(e.target.value))}
                className="sm:col-span-2 h-10 px-3 bg-white border border-[#dddddd] rounded-[10px] font-mono-exam text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {newTrack !== 'custom' && (
                <select
                  aria-label="New task category"
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value)}
                  className="sm:col-span-4 h-10 px-2.5 bg-white border border-[#dddddd] rounded-[10px] text-xs font-medium"
                >
                  {(newTrack === 'part_a'
                    ? (plan?.part_a_topics || []).map((t) => t.category)
                    : taxonomy.categories
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional note or focus constraint..."
                className={`${newTrack !== 'custom' ? 'sm:col-span-8' : 'sm:col-span-12'} h-10 px-3 bg-white border border-[#dddddd] rounded-[10px] text-xs`}
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button type="submit" disabled={busyAction} className="juice-btn juice-btn-primary !h-9 !px-4 !text-xs">
                Save Task
              </button>
              <button
                type="button"
                onClick={() => setAddingTask(false)}
                className="juice-btn juice-btn-white !h-9 !px-4 !text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Checklist Items */}
        <div className="space-y-3">
          {(plan?.tasks || []).map((task) => {
            const isDone = task.status === 'completed';
            const isEditing = editingTaskId === task.id;
            return (
              <div
                key={task.id}
                className={`juice-card p-4 sm:p-5 transition-colors ${
                  isDone ? 'bg-[#f7f6f4] opacity-85' : 'bg-white'
                }`}
              >
                {isEditing ? (
                  <form onSubmit={(e) => handleSaveTaskEdit(e, task.id)} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <input
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="sm:col-span-7 h-9 px-3 bg-white border border-[#dddddd] rounded-[8px] text-sm"
                      />
                      <select
                        value={editExam}
                        onChange={(e) => setEditExam(e.target.value)}
                        className="sm:col-span-3 h-9 px-2.5 bg-white border border-[#dddddd] rounded-[8px] text-xs"
                      >
                        <option value="BOTH">CEED + NIFT</option>
                        <option value="CEED">CEED</option>
                        <option value="NIFT">NIFT</option>
                      </select>
                      <div className="sm:col-span-2 flex items-center gap-1">
                        <input
                          aria-label="Edit task timer in minutes"
                          type="number"
                          min={1}
                          max={240}
                          value={editMinutes}
                          onChange={(e) => setEditMinutes(Number(e.target.value))}
                          className="w-full h-9 px-2.5 bg-white border border-[#dddddd] rounded-[8px] font-mono-exam text-xs"
                        />
                        <span className="text-[11px] font-mono-exam text-[#666666] shrink-0">min</span>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Task notes..."
                      className="w-full h-9 px-3 bg-white border border-[#dddddd] rounded-[8px] text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <button type="submit" className="juice-btn juice-btn-primary !h-8 !px-3.5 !text-xs">
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTaskId(null)}
                        className="juice-btn juice-btn-white !h-8 !px-3.5 !text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => handleToggleTaskDone(task)}
                        aria-label={isDone ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`}
                        className={`mt-0.5 w-6 h-6 rounded-[7px] border-2 flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          isDone
                            ? 'bg-[#2f6e49] border-[#2f6e49] text-white'
                            : 'bg-white border-[#111111] hover:bg-[#faf9f7]'
                        }`}
                      >
                        {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                            {task.exam}
                          </span>
                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-[#f5f4f2] border border-[#dddddd] text-[#444444]">
                            {task.track === 'part_b'
                              ? 'Sketch'
                              : task.track === 'part_a'
                                ? 'Part A'
                                : task.track === 'cbt'
                                  ? '1-Hr CBT'
                                  : task.track === 'gk'
                                    ? 'Current GK'
                                    : 'Custom'}
                          </span>
                          {task.is_diagnostic && (
                            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950">
                              Calibration
                            </span>
                          )}
                          {editingTimerTaskId === task.id ? (
                            <span className="inline-flex items-center gap-1 bg-white border border-[#111111] rounded-[7px] px-1.5 py-0.5">
                              <Clock className="w-3 h-3 text-[#df2924] shrink-0" />
                              <input
                                type="number"
                                min={1}
                                max={240}
                                autoFocus
                                aria-label={`Edit timer for ${task.title} in minutes`}
                                value={timerDraftMinutes}
                                onChange={(e) => setTimerDraftMinutes(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveInlineTimer(task.id);
                                  } else if (e.key === 'Escape') {
                                    setEditingTimerTaskId(null);
                                  }
                                }}
                                className="w-12 h-5 px-1 bg-transparent font-mono-exam text-[11px] font-bold text-[#111111] text-center focus:outline-none"
                              />
                              <span className="font-mono-exam text-[10.5px] text-[#666666]">min</span>
                              <button
                                type="button"
                                onClick={() => void handleSaveInlineTimer(task.id)}
                                aria-label="Save timer"
                                className="w-5 h-5 rounded bg-[#2f6e49] text-white inline-flex items-center justify-center cursor-pointer hover:opacity-90"
                              >
                                <Check className="w-3 h-3 stroke-[3]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTimerTaskId(null)}
                                aria-label="Cancel timer edit"
                                className="w-5 h-5 rounded text-[#666666] hover:text-[#111111] inline-flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTimerTaskId(task.id);
                                setTimerDraftMinutes(String(task.target_minutes));
                              }}
                              title="Click to edit timer duration"
                              aria-label={`Edit timer duration (${task.target_minutes} minutes)`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-[#faf9f7] border border-dashed border-[#cccccc] hover:border-[#111111] hover:bg-white font-mono-exam text-[11px] font-semibold text-[#444444] hover:text-[#111111] cursor-pointer transition-colors"
                            >
                              <Clock className="w-3 h-3 text-[#777777]" />
                              <span>{task.target_minutes} min</span>
                              <Edit3 className="w-2.5 h-2.5 text-[#888888]" />
                            </button>
                          )}
                          {task.target_questions > 0 && task.track !== 'part_b' && (
                            <span className="font-mono-exam text-[11px] font-semibold text-[#666666]">
                              · {task.target_questions} Qs
                            </span>
                          )}
                        </div>

                        <div
                          className={`text-[15px] font-semibold text-[#111111] ${
                            isDone ? 'line-through text-[#777777]' : ''
                          }`}
                        >
                          {task.title}
                        </div>
                        {task.notes && <p className="text-xs text-[#666666] leading-relaxed">{task.notes}</p>}
                      </div>
                    </div>

                    {/* Right actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pl-9 sm:pl-0">
                      {task.action_type === 'part_b_sketch' && (
                        <div className="inline-flex items-center gap-1">
                          <select
                            aria-label="Sketch self difficulty"
                            value={uploadDiff}
                            onChange={(e) => setUploadDiff(e.target.value as SelfDifficulty)}
                            className="h-8 px-2 rounded-[8px] border border-[#dddddd] bg-white text-[11px] text-[#555555]"
                            title="Difficulty rating when uploading drawing"
                          >
                            <option value="Easy">Easy</option>
                            <option value="Medium">Medium</option>
                            <option value="Hard">Hard</option>
                            <option value="Very Hard">Very Hard</option>
                          </select>
                          <button
                            type="button"
                            disabled={uploadingSketch}
                            onClick={() => triggerSketchUploadForTask(task)}
                            className="juice-btn juice-btn-white !h-8 !px-3 !text-xs"
                            title="Upload a photo of your paper sketch directly into My Sketchbook"
                          >
                            {uploadingSketch && uploadTargetTask?.id === task.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                            Upload Sketch
                          </button>
                        </div>
                      )}

                      {task.action_type !== 'custom' && (
                        <button
                          type="button"
                          onClick={() => handleLaunchTask(task)}
                          className="juice-btn juice-btn-primary !h-8 !px-3.5 !text-xs"
                        >
                          <Play className="w-3 h-3" />
                          Start
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => startEditingTask(task)}
                        aria-label="Edit task"
                        title="Edit task"
                        className="p-2 rounded-[8px] text-[#666666] hover:text-[#111111] hover:bg-[#f2f1ed] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task.id)}
                        aria-label="Delete task"
                        title="Delete task"
                        className="p-2 rounded-[8px] text-[#666666] hover:text-[#df2924] hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
