import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Filter,
  HelpCircle,
  History,
  Layers,
  MonitorCheck,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api, formatDuration } from '../api';
import { useActiveTimer } from '../context/ActiveTimerContext';
import type {
  PartAAttemptRecord,
  PartACBTPaper,
  PartAQuestion,
  PartAStudyNote,
} from '../types';
import { FrostedDigitalClock } from './ui/frosted-digital-clock';

type StudioTab = 'cbt' | 'prep';
type QuestionVisitStatus = 'not_visited' | 'not_answered' | 'answered' | 'marked' | 'answered_marked';

function normalizeAnswer(qType: string, raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (qType === 'MSQ') {
    return s
      .split(',')
      .map((x) => x.trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
  }
  if (qType === 'NAT') {
    const num = parseFloat(s);
    return Number.isFinite(num) ? String(num) : s;
  }
  return s.toUpperCase();
}

function isAnswerCorrect(q: PartAQuestion, userAns: string): boolean {
  const u = normalizeAnswer(q.question_type, userAns);
  if (!u) return false;
  const rawCorrect = (q.correct_answer || '').trim();

  if (q.question_type === 'NAT') {
    const un = parseFloat(u);
    if (!Number.isFinite(un)) return false;
    const rangeMatch = rawCorrect.match(/^\s*([\-0-9.]+)\s+to\s+([\-0-9.]+)\s*$/i);
    if (rangeMatch) {
      const lo = parseFloat(rangeMatch[1]);
      const hi = parseFloat(rangeMatch[2]);
      return un >= lo - 0.001 && un <= hi + 0.001;
    }
    const cn = parseFloat(rawCorrect);
    if (Number.isFinite(cn)) {
      return Math.abs(un - cn) < 0.01;
    }
    return u === normalizeAnswer('NAT', rawCorrect);
  }

  // Handle alternative official keys like "A or B", "A, B, D (or B, D)"
  const cleaned = rawCorrect.replace(/[()]/g, '');
  const variants = cleaned.split(/\s+or\s+/i).map((v) => normalizeAnswer(q.question_type, v));
  return variants.includes(u);
}

export const PartAStudio: React.FC = () => {
  const [tab, setTab] = useState<StudioTab>('cbt');
  const [papers, setPapers] = useState<PartACBTPaper[]>([]);
  const [allQuestions, setAllQuestions] = useState<PartAQuestion[]>([]);
  const [studyNotes, setStudyNotes] = useState<PartAStudyNote[]>([]);
  const [attempts, setAttempts] = useState<PartAAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const {
    getTimer,
    getElapsedSeconds,
    startOrResumeTimer,
    resetTimer,
    toggleTimer,
    pauseTimer,
    finishTimer,
    updateTimerMeta,
  } = useActiveTimer();

  // CBT Exam Runner State
  const [activePaper, setActivePaper] = useState<PartACBTPaper | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [visited, setVisited] = useState<Record<string, boolean>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'correct' | 'unattempted'>('all');
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  const cbtTimerKey = activePaper ? `part_a:${activePaper.id}` : '';
  const cbtEntry = cbtTimerKey ? getTimer(cbtTimerKey) : undefined;
  const examRunning = cbtEntry?.status === 'running';
  const elapsedSeconds = cbtTimerKey ? getElapsedSeconds(cbtTimerKey) : 0;

  // Prep Lab State
  const [prepExam, setPrepExam] = useState<'ALL' | 'CEED' | 'NIFT'>('ALL');
  const [prepSection, setPrepSection] = useState<string>('ALL');
  const [prepType, setPrepType] = useState<string>('ALL');
  const [prepResponses, setPrepResponses] = useState<Record<string, string>>({});
  const [prepChecked, setPrepChecked] = useState<Record<string, boolean>>({});
  const [notesOpen, setNotesOpen] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [pList, qList, nList, aList] = await Promise.all([
        api.getPartAPapers(),
        api.getPartAQuestions(),
        api.getPartAStudyNotes(),
        api.getPartAAttempts(),
      ]);
      setPapers(pList);
      setAllQuestions(qList);
      setStudyNotes(nList);
      setAttempts(aList);
    } catch {
      // ignore quietly
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Keep CBT timer label updated in Side Menu Panel
  useEffect(() => {
    if (!activePaper || !cbtTimerKey) return;
    updateTimerMeta(cbtTimerKey, {
      label: `${activePaper.exam} CBT • Q${currentIdx + 1}/${activePaper.questions.length}`,
      totalSeconds: activePaper.duration_minutes * 60,
    });
  }, [activePaper, cbtTimerKey, currentIdx, updateTimerMeta]);

  const startCBTExam = (paper: PartACBTPaper) => {
    setActivePaper(paper);
    setCurrentIdx(0);
    setResponses({});
    setMarked({});
    setVisited(paper.questions[0] ? { [paper.questions[0].id]: true } : {});
    setExamSubmitted(false);
    setConfirmSubmitOpen(false);
    setReviewFilter('all');
    const key = `part_a:${paper.id}`;
    const totalSec = paper.duration_minutes * 60;
    resetTimer(key, totalSec);
    startOrResumeTimer(key, {
      label: `${paper.exam} CBT • Q1/${paper.questions.length}`,
      totalSeconds: totalSec,
      initialElapsedSeconds: 0,
      tabSection: 'part_a',
    });
  };

  const navigateToQuestion = (idx: number) => {
    if (!activePaper) return;
    const q = activePaper.questions[idx];
    if (!q) return;
    setCurrentIdx(idx);
    setVisited((prev) => ({ ...prev, [q.id]: true }));
  };

  const getQuestionStatus = (q: PartAQuestion): QuestionVisitStatus => {
    const hasAns = Boolean((responses[q.id] || '').trim());
    const isMarked = Boolean(marked[q.id]);
    const isVis = Boolean(visited[q.id]);
    if (hasAns && isMarked) return 'answered_marked';
    if (isMarked) return 'marked';
    if (hasAns) return 'answered';
    if (isVis) return 'not_answered';
    return 'not_visited';
  };

  const handleSaveAndNext = () => {
    if (!activePaper) return;
    const q = activePaper.questions[currentIdx];
    if (q) {
      setMarked((prev) => {
        const next = { ...prev };
        delete next[q.id];
        return next;
      });
    }
    if (currentIdx < activePaper.questions.length - 1) {
      navigateToQuestion(currentIdx + 1);
    }
  };

  const handleMarkForReviewAndNext = () => {
    if (!activePaper) return;
    const q = activePaper.questions[currentIdx];
    if (q) {
      setMarked((prev) => ({ ...prev, [q.id]: true }));
    }
    if (currentIdx < activePaper.questions.length - 1) {
      navigateToQuestion(currentIdx + 1);
    }
  };

  const handleClearResponse = () => {
    if (!activePaper) return;
    const q = activePaper.questions[currentIdx];
    if (!q) return;
    setResponses((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
  };

  const handleSubmitExam = async () => {
    if (!activePaper) return;
    if (cbtTimerKey) {
      finishTimer(cbtTimerKey);
    }
    setExamSubmitted(true);
    setConfirmSubmitOpen(false);

    let attempted = 0;
    let correct = 0;
    let wrong = 0;
    let totalScore = 0;
    const breakdown: Record<string, { total: number; correct: number; wrong: number; score: number }> = {};

    for (const q of activePaper.questions) {
      const groupKey = activePaper.group_by === 'question_type' ? q.question_type : q.section;
      if (!breakdown[groupKey]) {
        breakdown[groupKey] = { total: 0, correct: 0, wrong: 0, score: 0 };
      }
      breakdown[groupKey].total += 1;

      const userAns = (responses[q.id] || '').trim();
      if (!userAns) continue;

      attempted += 1;
      if (isAnswerCorrect(q, userAns)) {
        correct += 1;
        totalScore += q.marks;
        breakdown[groupKey].correct += 1;
        breakdown[groupKey].score = Math.round((breakdown[groupKey].score + q.marks) * 100) / 100;
      } else {
        wrong += 1;
        totalScore -= q.negative_marks;
        breakdown[groupKey].wrong += 1;
        breakdown[groupKey].score = Math.round((breakdown[groupKey].score - q.negative_marks) * 100) / 100;
      }
    }

    totalScore = Math.round(totalScore * 100) / 100;

    try {
      await api.savePartAAttempt({
        paper_id: activePaper.id,
        paper_title: activePaper.title,
        exam: activePaper.exam,
        total_questions: activePaper.questions.length,
        attempted_count: attempted,
        correct_count: correct,
        wrong_count: wrong,
        score: totalScore,
        max_score: activePaper.total_marks,
        time_spent_seconds: elapsedSeconds,
        section_breakdown: breakdown,
      });
      const updatedAttempts = await api.getPartAAttempts();
      setAttempts(updatedAttempts);
    } catch {
      // non-fatal
    }
  };

  // Filtered Prep Lab questions
  const prepSections = useMemo(() => {
    const base = prepExam === 'ALL' ? allQuestions : allQuestions.filter((q) => q.exam === prepExam);
    return Array.from(new Set(base.map((q) => q.section)));
  }, [allQuestions, prepExam]);

  const filteredPrepQuestions = useMemo(() => {
    return allQuestions.filter((q) => {
      if (prepExam !== 'ALL' && q.exam !== prepExam) return false;
      if (prepSection !== 'ALL' && q.section !== prepSection) return false;
      if (prepType !== 'ALL' && q.question_type !== prepType) return false;
      return true;
    });
  }, [allQuestions, prepExam, prepSection, prepType]);

  // ============================================================================
  // LIVE CBT EXAM INTERFACE (TCS iON / IIT Bombay Style)
  // ============================================================================
  if (activePaper && !examSubmitted) {
    const currentQ = activePaper.questions[currentIdx];
    const totalSec = activePaper.duration_minutes * 60;
    const remaining = Math.max(0, totalSec - elapsedSeconds);
    const isOvertime = elapsedSeconds > totalSec;

    // Status counts for palette legend
    const counts = {
      answered: 0,
      not_answered: 0,
      not_visited: 0,
      marked: 0,
      answered_marked: 0,
    };
    for (const q of activePaper.questions) {
      counts[getQuestionStatus(q)] += 1;
    }

    const activeSection = currentQ
      ? activePaper.group_by === 'question_type'
        ? currentQ.question_type
        : currentQ.section
      : '';

    const jumpToSection = (sec: string) => {
      const idx = activePaper.questions.findIndex((q) =>
        activePaper.group_by === 'question_type' ? q.question_type === sec : q.section === sec
      );
      if (idx >= 0) navigateToQuestion(idx);
    };

    const toggleMSQOption = (optLetter: string) => {
      if (!currentQ) return;
      const cur = (responses[currentQ.id] || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      const next = cur.includes(optLetter)
        ? cur.filter((x) => x !== optLetter)
        : [...cur, optLetter].sort();
      setResponses((prev) => ({ ...prev, [currentQ.id]: next.join(',') }));
    };

    const appendNATChar = (ch: string) => {
      if (!currentQ) return;
      const cur = responses[currentQ.id] || '';
      if (ch === 'BACK') {
        setResponses((prev) => ({ ...prev, [currentQ.id]: cur.slice(0, -1) }));
        return;
      }
      if (ch === 'CLR') {
        setResponses((prev) => ({ ...prev, [currentQ.id]: '' }));
        return;
      }
      if (ch === '.' && cur.includes('.')) return;
      if (ch === '-' && cur.length > 0) return;
      setResponses((prev) => ({ ...prev, [currentQ.id]: cur + ch }));
    };

    return (
      <div className="space-y-4">
        {/* Top CBT Exam Header Strip */}
        <div className="bg-[#18181B] text-white rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/30">
                {activePaper.exam} CBT Simulator
              </span>
              <span className="text-xs text-stone-400 font-mono-exam">{activePaper.marking_summary}</span>
            </div>
            <h1 className="font-serif-editorial text-lg font-medium truncate">{activePaper.title}</h1>
          </div>

          <div className="flex items-center gap-3">
            <FrostedDigitalClock
              width={185}
              compact
              backgroundColor="transparent"
              faceColor="#27272A"
              frameColor="#3F3F46"
              digitColor="#F4F4F5"
              glow
              frost={0.55}
              showFrostControl={false}
              showFocus={false}
              shadow={false}
              externalRemainingSeconds={isOvertime ? elapsedSeconds - totalSec : remaining}
              externalTotalSeconds={totalSec}
              externalFocusState={examRunning ? 'running' : 'paused'}
              externalLabel={isOvertime ? 'OVERTIME' : 'TIME LEFT'}
              isOvertime={isOvertime}
              onClockClick={() => {
                if (cbtTimerKey && activePaper) {
                  toggleTimer(cbtTimerKey, {
                    label: `${activePaper.exam} CBT • Q${currentIdx + 1}/${activePaper.questions.length}`,
                    totalSeconds: activePaper.duration_minutes * 60,
                    tabSection: 'part_a',
                  });
                }
              }}
            />

            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              Submit Exam
            </button>
          </div>
        </div>

        {/* Section Tabs Bar */}
        <div className="bg-white border border-[#E4E1DA] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mr-1">
              Sections:
            </span>
            {activePaper.sections.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => jumpToSection(sec)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeSection === sec
                    ? 'bg-[#1E3A5F] text-white'
                    : 'bg-[#FAF9F6] text-[#44403C] border border-[#E4E1DA] hover:bg-stone-100'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              if (cbtTimerKey) pauseTimer(cbtTimerKey);
              setActivePaper(null);
            }}
            className="text-xs font-medium text-[#78716C] hover:text-rose-700 cursor-pointer"
          >
            Exit Exam
          </button>
        </div>

        {/* Submit Confirmation Banner */}
        {confirmSubmitOpen && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Submit {activePaper.exam} CBT Examination?</p>
                <p className="text-amber-800 mt-0.5">
                  Answered: <strong>{counts.answered + counts.answered_marked}</strong> / {activePaper.questions.length} •{' '}
                  Unanswered: <strong>{counts.not_answered + counts.not_visited + counts.marked}</strong>.
                  Once submitted, your score and official explanations will be unlocked.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-semibold text-amber-900 cursor-pointer"
              >
                Resume Test
              </button>
              <button
                type="button"
                onClick={handleSubmitExam}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer hover:bg-emerald-800"
              >
                Confirm & Score Exam
              </button>
            </div>
          </div>
        )}

        {/* Main 2-Column CBT Grid: Question Area (left) + Palette (right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Active Question Area */}
          {currentQ && (
            <div className="lg:col-span-8 bg-white border border-[#E4E1DA] rounded-xl overflow-hidden flex flex-col justify-between min-h-[480px]">
              <div>
                {/* Question Top Meta */}
                <div className="px-6 py-3.5 bg-[#FAF9F6] border-b border-[#E4E1DA] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-exam text-xs font-bold px-2.5 py-1 rounded bg-[#1E3A5F] text-white">
                      Question No. {currentIdx + 1}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-stone-200 text-stone-800">
                      {currentQ.question_type}
                    </span>
                    <span className="text-xs text-[#57534E]">
                      {currentQ.section} • {currentQ.exam} {currentQ.year}
                    </span>
                  </div>
                  <div className="font-mono-exam text-xs font-semibold">
                    <span className="text-emerald-700">+{currentQ.marks}</span>
                    <span className="text-[#78716C] mx-1">/</span>
                    <span className={currentQ.negative_marks > 0 ? 'text-rose-700' : 'text-[#78716C]'}>
                      -{currentQ.negative_marks}
                    </span>
                  </div>
                </div>

                {/* Question Body */}
                <div className="p-6 space-y-6">
                  <p className="text-[15px] leading-relaxed text-[#18181B] whitespace-pre-line font-medium">
                    {currentQ.question_text}
                  </p>

                  {/* NAT Numeric Input + Virtual Keypad */}
                  {currentQ.question_type === 'NAT' && (
                    <div className="space-y-3 max-w-xs">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                        Enter Numerical Answer
                      </label>
                      <input
                        type="text"
                        value={responses[currentQ.id] || ''}
                        onChange={(e) =>
                          setResponses((prev) => ({
                            ...prev,
                            [currentQ.id]: e.target.value.replace(/[^0-9.\-]/g, ''),
                          }))
                        }
                        placeholder="Type number..."
                        className="w-full font-mono-exam text-lg font-bold px-4 py-2.5 rounded-lg border-2 border-[#1E3A5F]/40 bg-[#FAF9F6] focus:outline-none focus:border-[#1E3A5F]"
                      />
                      <div className="grid grid-cols-3 gap-1.5 bg-[#FAF9F6] p-2.5 rounded-xl border border-[#E4E1DA]">
                        {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '-', 'BACK', 'CLR'].map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => appendNATChar(key)}
                            className={`py-2 rounded-lg font-mono-exam text-xs font-bold border cursor-pointer transition-colors ${
                              key === 'CLR' || key === 'BACK'
                                ? 'bg-stone-200 border-stone-300 text-stone-800 hover:bg-stone-300'
                                : 'bg-white border-[#D8D4CB] text-[#18181B] hover:bg-stone-50'
                            } ${key === 'CLR' ? 'col-span-2' : ''}`}
                          >
                            {key === 'BACK' ? '⌫ Backspace' : key === 'CLR' ? 'Clear' : key}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* MSQ Checkboxes */}
                  {currentQ.question_type === 'MSQ' && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                        Multiple Select (Select ALL correct options)
                      </p>
                      {currentQ.options.map((opt, oIdx) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        const selected = (responses[currentQ.id] || '')
                          .split(',')
                          .map((x) => x.trim())
                          .includes(letter);
                        return (
                          <button
                            key={letter}
                            type="button"
                            onClick={() => toggleMSQOption(letter)}
                            className={`w-full text-left p-3.5 rounded-lg border flex items-start gap-3 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#1E3A5F]/10 border-[#1E3A5F] text-[#18181B]'
                                : 'bg-white border-[#E4E1DA] hover:bg-[#FAF9F6]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => {}}
                              className="mt-1 rounded border-stone-300 text-[#1E3A5F] cursor-pointer"
                            />
                            <span className="font-mono-exam text-xs font-bold mt-0.5 text-[#1E3A5F]">
                              ({letter})
                            </span>
                            <span className="text-sm leading-relaxed">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* MCQ Radio Options */}
                  {currentQ.question_type === 'MCQ' && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
                        Select One Option
                      </p>
                      {currentQ.options.map((opt, oIdx) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        const selected = responses[currentQ.id] === letter;
                        return (
                          <button
                            key={letter}
                            type="button"
                            onClick={() => setResponses((prev) => ({ ...prev, [currentQ.id]: letter }))}
                            className={`w-full text-left p-3.5 rounded-lg border flex items-start gap-3 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#1E3A5F]/10 border-[#1E3A5F] text-[#18181B]'
                                : 'bg-white border-[#E4E1DA] hover:bg-[#FAF9F6]'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`q_${currentQ.id}`}
                              checked={selected}
                              onChange={() => {}}
                              className="mt-1 text-[#1E3A5F] cursor-pointer"
                            />
                            <span className="font-mono-exam text-xs font-bold mt-0.5 text-[#1E3A5F]">
                              ({letter})
                            </span>
                            <span className="text-sm leading-relaxed">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* TCS iON Bottom Action Bar */}
              <div className="px-6 py-3.5 bg-[#FAF9F6] border-t border-[#E4E1DA] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMarkForReviewAndNext}
                    className="px-3.5 py-2 rounded-lg border border-purple-300 bg-purple-50 text-purple-900 text-xs font-semibold hover:bg-purple-100 cursor-pointer"
                  >
                    Mark for Review & Next
                  </button>
                  <button
                    type="button"
                    onClick={handleClearResponse}
                    className="px-3.5 py-2 rounded-lg border border-[#D8D4CB] bg-white text-[#44403C] text-xs font-semibold hover:bg-stone-50 cursor-pointer"
                  >
                    Clear Response
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveAndNext}
                  className="px-5 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-bold hover:bg-[#162C49] cursor-pointer"
                >
                  {currentIdx < activePaper.questions.length - 1 ? 'Save & Next →' : 'Save Response'}
                </button>
              </div>
            </div>
          )}

          {/* Right: Question Palette */}
          <aside className="lg:col-span-4 bg-white border border-[#E4E1DA] rounded-xl p-4 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#18181B] border-b border-[#E4E1DA] pb-2">
              Question Palette
            </div>

            {/* Status Legend */}
            <div className="grid grid-cols-2 gap-2 text-[11px] text-[#44403C]">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded bg-emerald-600 text-white font-mono-exam text-[10px] font-bold flex items-center justify-center">
                  {counts.answered}
                </span>
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded bg-rose-600 text-white font-mono-exam text-[10px] font-bold flex items-center justify-center">
                  {counts.not_answered}
                </span>
                <span>Not Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded bg-stone-200 text-stone-800 font-mono-exam text-[10px] font-bold flex items-center justify-center">
                  {counts.not_visited}
                </span>
                <span>Not Visited</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded bg-purple-600 text-white font-mono-exam text-[10px] font-bold flex items-center justify-center">
                  {counts.marked}
                </span>
                <span>Marked</span>
              </div>
              <div className="col-span-2 flex items-center gap-1.5">
                <span className="relative w-5 h-5 rounded bg-purple-600 text-white font-mono-exam text-[10px] font-bold flex items-center justify-center">
                  {counts.answered_marked}
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-white" />
                </span>
                <span>Answered & Marked for Review (Evaluated)</span>
              </div>
            </div>

            {/* Numbered Grid */}
            <div className="border-t border-[#E4E1DA] pt-3 max-h-[340px] overflow-y-auto">
              <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-1.5">
                {activePaper.questions.map((q, idx) => {
                  const st = getQuestionStatus(q);
                  const isCur = idx === currentIdx;
                  const paletteStyle =
                    st === 'answered'
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : st === 'not_answered'
                        ? 'bg-rose-600 text-white border-rose-700'
                        : st === 'marked' || st === 'answered_marked'
                          ? 'bg-purple-600 text-white border-purple-700'
                          : 'bg-stone-100 text-stone-800 border-stone-300';

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => navigateToQuestion(idx)}
                      className={`relative h-9 rounded-lg border font-mono-exam text-xs font-bold cursor-pointer transition-all ${paletteStyle} ${
                        isCur ? 'ring-2 ring-offset-1 ring-[#18181B]' : ''
                      }`}
                    >
                      {idx + 1}
                      {st === 'answered_marked' && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-white" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // ============================================================================
  // POST-EXAM SCOREBOARD & SOLUTION REVIEW
  // ============================================================================
  if (activePaper && examSubmitted) {
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;
    let totalScore = 0;
    let negDeducted = 0;

    const evaluated = activePaper.questions.map((q, idx) => {
      const userAns = (responses[q.id] || '').trim();
      if (!userAns) {
        unattempted += 1;
        return { q, idx, userAns: '', status: 'unattempted' as const, delta: 0 };
      }
      if (isAnswerCorrect(q, userAns)) {
        correct += 1;
        totalScore += q.marks;
        return { q, idx, userAns, status: 'correct' as const, delta: q.marks };
      }
      wrong += 1;
      totalScore -= q.negative_marks;
      negDeducted += q.negative_marks;
      return { q, idx, userAns, status: 'wrong' as const, delta: -q.negative_marks };
    });

    totalScore = Math.round(totalScore * 100) / 100;
    const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;

    const filteredReview = evaluated.filter((item) => {
      if (reviewFilter === 'all') return true;
      return item.status === reviewFilter;
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActivePaper(null)}
            className="text-xs font-semibold text-[#1E3A5F] hover:underline cursor-pointer"
          >
            ← Back to Part A CBT Lobby
          </button>
          <button
            type="button"
            onClick={() => startCBTExam(activePaper)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retake Exam
          </button>
        </div>

        {/* Score Summary Card */}
        <div className="bg-white border border-[#E4E1DA] rounded-xl p-6 space-y-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-700">
              CBT Score Report • Official Answer Key
            </span>
            <h1 className="font-serif-editorial text-2xl font-medium text-[#18181B] mt-1">
              {activePaper.title}
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 rounded-lg bg-[#1E3A5F]/5 border border-[#1E3A5F]/20">
              <div className="text-[11px] text-[#57534E]">Net Score</div>
              <div className="font-mono-exam text-xl font-bold text-[#1E3A5F] mt-0.5">
                {totalScore} <span className="text-xs font-normal text-[#78716C]">/ {activePaper.total_marks}</span>
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAF9F6] border border-[#E4E1DA]">
              <div className="text-[11px] text-[#57534E]">Accuracy</div>
              <div className="font-mono-exam text-xl font-bold text-[#18181B] mt-0.5">{accuracy}%</div>
            </div>
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-[11px] text-emerald-800">Correct</div>
              <div className="font-mono-exam text-xl font-bold text-emerald-800 mt-0.5">{correct}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200">
              <div className="text-[11px] text-rose-800">Wrong (-{Math.round(negDeducted * 100) / 100})</div>
              <div className="font-mono-exam text-xl font-bold text-rose-800 mt-0.5">{wrong}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-stone-100 border border-stone-200">
              <div className="text-[11px] text-stone-700">Unattempted</div>
              <div className="font-mono-exam text-xl font-bold text-stone-800 mt-0.5">{unattempted}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#FAF9F6] border border-[#E4E1DA]">
              <div className="text-[11px] text-[#57534E]">Time Taken</div>
              <div className="font-mono-exam text-xl font-bold text-[#18181B] mt-0.5">
                {formatDuration(elapsedSeconds)}
              </div>
            </div>
          </div>
        </div>

        {/* Solution Review Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif-editorial text-xl font-medium">Question-by-Question Solution Review</h2>
          <div className="flex gap-1.5">
            {(['all', 'wrong', 'correct', 'unattempted'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setReviewFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer border ${
                  reviewFilter === f
                    ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                    : 'bg-white text-[#44403C] border-[#D8D4CB]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          {filteredReview.map(({ q, idx, userAns, status, delta }) => (
            <div key={q.id} className="bg-white border border-[#E4E1DA] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-exam text-xs font-bold px-2 py-0.5 rounded bg-stone-900 text-white">
                    Q{idx + 1}
                  </span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                    {q.question_type}
                  </span>
                  <span className="text-xs text-[#78716C]">
                    {q.section} • {q.exam} {q.year}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full ${
                    status === 'correct'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : status === 'wrong'
                        ? 'bg-rose-50 text-rose-800 border border-rose-200'
                        : 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {status === 'correct' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : status === 'wrong' ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <HelpCircle className="w-3.5 h-3.5" />
                  )}
                  {status === 'correct' ? `+${delta} marks` : status === 'wrong' ? `${delta} marks` : 'Unattempted'}
                </span>
              </div>

              <p className="text-sm text-[#18181B] whitespace-pre-line leading-relaxed">{q.question_text}</p>

              {q.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {q.options.map((opt, oIdx) => {
                    const letter = String.fromCharCode(65 + oIdx);
                    const officialLetters = q.correct_answer
                      .replace(/[()]/g, '')
                      .split(/\s*(?:,|or)\s*/i)
                      .map((x) => x.trim().toUpperCase())
                      .filter(Boolean);
                    const isOfficial = officialLetters.includes(letter);
                    const isUser = userAns.split(',').includes(letter);
                    return (
                      <div
                        key={letter}
                        className={`p-2.5 rounded-lg border ${
                          isOfficial
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium'
                            : isUser
                              ? 'bg-rose-50 border-rose-300 text-rose-950'
                              : 'bg-[#FAF9F6] border-[#E4E1DA] text-[#44403C]'
                        }`}
                      >
                        <span className="font-mono-exam font-bold mr-1.5">({letter})</span>
                        {opt}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-lg bg-[#FAF9F6] border border-[#E4E1DA] p-3.5 text-xs space-y-1">
                <div className="flex flex-wrap gap-4 font-mono-exam">
                  <span>
                    Your Answer:{' '}
                    <strong className={status === 'correct' ? 'text-emerald-700' : 'text-rose-700'}>
                      {userAns || '—'}
                    </strong>
                  </span>
                  <span>
                    Official Key: <strong className="text-emerald-700">{q.correct_answer}</strong>
                  </span>
                </div>
                <p className="text-[#44403C] leading-relaxed pt-1">{q.explanation}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ============================================================================
  // LOBBY + QUESTION PREP STUDIO
  // ============================================================================
  return (
    <div className="space-y-6">
      <header className="border-b border-[#E4E1DA] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#78716C]">
            NIFT GAT & CEED Part A • Real Past Papers
          </p>
          <h1 className="font-serif-editorial text-3xl font-medium text-[#18181B] mt-1">
            Part A CBT Exam & Prep Studio
          </h1>
          <p className="text-sm text-[#57534E] mt-1 max-w-2xl">
            Practise verified past IIT Bombay CEED Part A (NAT, MSQ, MCQ) and NIFT GAT papers inside a realistic
            TCS iON-style computer-based exam interface, or drill individual topics with instant solutions.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex rounded-xl border border-[#D8D4CB] bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setTab('cbt')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'cbt' ? 'bg-[#1E3A5F] text-white' : 'text-[#44403C] hover:bg-stone-50'
            }`}
          >
            <MonitorCheck className="w-3.5 h-3.5" />
            CBT Mock Exams
          </button>
          <button
            type="button"
            onClick={() => setTab('prep')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              tab === 'prep' ? 'bg-[#1E3A5F] text-white' : 'text-[#44403C] hover:bg-stone-50'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Question Prep & Notes ({allQuestions.length})
          </button>
        </div>
      </header>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#78716C]">Loading verified CEED & NIFT Part A papers...</div>
      ) : tab === 'cbt' ? (
        <div className="space-y-8">
          {/* Available CBT Papers */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {papers.map((paper) => (
              <div
                key={paper.id}
                className="bg-white border border-[#E4E1DA] hover:border-[#1E3A5F]/50 rounded-xl p-5 flex flex-col justify-between space-y-4 shadow-xs transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                        paper.exam === 'CEED'
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-sky-50 text-sky-900 border-sky-200'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      {paper.exam} Official CBT Format
                    </span>
                    <span className="font-mono-exam text-xs font-bold text-[#1E3A5F] px-2 py-0.5 rounded bg-[#1E3A5F]/10">
                      {paper.duration_minutes}m • {paper.questions.length} Qs • {paper.total_marks} Marks
                    </span>
                  </div>

                  <h2 className="font-serif-editorial text-xl font-semibold text-[#18181B]">
                    {paper.title}
                  </h2>
                  <p className="text-xs text-[#57534E] leading-relaxed">{paper.description}</p>
                  <p className="font-mono-exam text-[11px] text-[#78716C]">{paper.marking_summary}</p>
                </div>

                <div className="pt-3 border-t border-[#E4E1DA] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
                    <Layers className="w-3.5 h-3.5" />
                    <span>{paper.sections.join(' • ')}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => startCBTExam(paper)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] cursor-pointer shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start CBT Exam
                  </button>
                </div>
              </div>
            ))}
          </section>

          {/* Past CBT Attempts Log */}
          <section className="bg-white border border-[#E4E1DA] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#1E3A5F]" />
              <h2 className="font-serif-editorial text-xl font-medium">Past CBT Attempts</h2>
            </div>

            {attempts.length === 0 ? (
              <p className="text-xs text-[#78716C] py-4">
                No CBT attempts logged yet. Launch any CEED Part A or NIFT GAT exam above to record your score.
              </p>
            ) : (
              <div className="divide-y divide-[#ECEAE4]">
                {attempts.map((a) => (
                  <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-semibold text-[#18181B]">{a.paper_title}</div>
                      <div className="text-[#78716C] mt-0.5">
                        {a.exam} • Attempted {a.attempted_count}/{a.total_questions} • Correct {a.correct_count} • Wrong{' '}
                        {a.wrong_count}
                      </div>
                    </div>
                    <div className="flex items-center gap-4 font-mono-exam">
                      <span className="font-bold text-[#1E3A5F] text-sm">
                        {a.score} / {a.max_score}
                      </span>
                      <span className="text-[#78716C]">{formatDuration(a.time_spent_seconds)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* TAB 2: QUESTION PREP & STUDY LAB */
        <div className="space-y-6">
          {/* Collapsible Cheat Sheets */}
          <div className="bg-white border border-[#E4E1DA] rounded-xl p-4 space-y-3">
            <button
              type="button"
              onClick={() => setNotesOpen((o) => !o)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1E3A5F]">
                <Award className="w-4 h-4" />
                High-Yield Part A Formulas, Design History & Shortcut Notes ({studyNotes.length} Guides)
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#78716C]">
                {notesOpen ? 'Hide' : 'Expand'}
                {notesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </span>
            </button>

            {notesOpen && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                {studyNotes.map((note) => (
                  <div key={note.id} className="rounded-lg border border-[#E4E1DA] bg-[#FAF9F6] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#18181B]">{note.title}</h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-[#D8D4CB] text-[#1E3A5F]">
                        {note.badge}
                      </span>
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-[#44403C] leading-relaxed">
                      {note.key_concepts.map((c, ci) => (
                        <li key={ci}>{c}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Filter Bar */}
          <div className="bg-white border border-[#E4E1DA] rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#78716C]">
              <Filter className="w-3.5 h-3.5" />
              Filter:
            </div>

            <select
              value={prepExam}
              onChange={(e) => {
                setPrepExam(e.target.value as 'ALL' | 'CEED' | 'NIFT');
                setPrepSection('ALL');
              }}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white font-medium"
            >
              <option value="ALL">All Exams (CEED & NIFT)</option>
              <option value="CEED">CEED Part A Only</option>
              <option value="NIFT">NIFT GAT Only</option>
            </select>

            <select
              value={prepSection}
              onChange={(e) => setPrepSection(e.target.value)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white font-medium"
            >
              <option value="ALL">All Sections</option>
              {prepSections.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={prepType}
              onChange={(e) => setPrepType(e.target.value)}
              className="text-xs px-3 py-1.5 rounded-lg border border-[#D8D4CB] bg-white font-medium"
            >
              <option value="ALL">All Types (NAT / MSQ / MCQ)</option>
              <option value="NAT">NAT (Numerical)</option>
              <option value="MSQ">MSQ (Multiple Select)</option>
              <option value="MCQ">MCQ (Single Choice)</option>
            </select>

            <span className="ml-auto text-xs font-mono-exam text-[#78716C]">
              Showing {filteredPrepQuestions.length} real questions
            </span>
          </div>

          {/* Interactive Practice Cards */}
          <div className="space-y-4">
            {filteredPrepQuestions.map((q, idx) => {
              const userAns = prepResponses[q.id] || '';
              const checked = Boolean(prepChecked[q.id]);
              const correct = checked && isAnswerCorrect(q, userAns);

              return (
                <div key={q.id} className="bg-white border border-[#E4E1DA] rounded-xl p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-exam text-xs font-bold px-2 py-0.5 rounded bg-[#1E3A5F] text-white">
                        #{idx + 1}
                      </span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-stone-100 border border-stone-200">
                        {q.exam} {q.year}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200">
                        {q.question_type}
                      </span>
                      <span className="text-xs text-[#78716C]">{q.section}</span>
                    </div>
                    <span className="font-mono-exam text-xs text-[#78716C]">
                      +{q.marks} / -{q.negative_marks}
                    </span>
                  </div>

                  <p className="text-sm text-[#18181B] whitespace-pre-line leading-relaxed font-medium">
                    {q.question_text}
                  </p>

                  {q.question_type === 'NAT' ? (
                    <input
                      type="text"
                      value={userAns}
                      disabled={checked}
                      onChange={(e) =>
                        setPrepResponses((prev) => ({
                          ...prev,
                          [q.id]: e.target.value.replace(/[^0-9.\-]/g, ''),
                        }))
                      }
                      placeholder="Enter numerical answer..."
                      className="w-48 font-mono-exam text-sm px-3 py-2 rounded-lg border border-[#D8D4CB] bg-[#FAF9F6]"
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        const isSelected =
                          q.question_type === 'MSQ'
                            ? userAns
                                .split(',')
                                .map((x) => x.trim())
                                .includes(letter)
                            : userAns === letter;
                        const officialLetters = q.correct_answer
                      .replace(/[()]/g, '')
                      .split(/\s*(?:,|or)\s*/i)
                      .map((x) => x.trim().toUpperCase())
                      .filter(Boolean);
                    const isOfficial = officialLetters.includes(letter);

                        return (
                          <button
                            key={letter}
                            type="button"
                            disabled={checked}
                            onClick={() => {
                              if (q.question_type === 'MSQ') {
                                const cur = userAns
                                  .split(',')
                                  .map((x) => x.trim())
                                  .filter(Boolean);
                                const next = cur.includes(letter)
                                  ? cur.filter((x) => x !== letter)
                                  : [...cur, letter].sort();
                                setPrepResponses((prev) => ({ ...prev, [q.id]: next.join(',') }));
                              } else {
                                setPrepResponses((prev) => ({ ...prev, [q.id]: letter }));
                              }
                            }}
                            className={`text-left p-2.5 rounded-lg border text-xs flex items-start gap-2 cursor-pointer transition-colors ${
                              checked && isOfficial
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                                : checked && isSelected && !isOfficial
                                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                                  : isSelected
                                    ? 'bg-[#1E3A5F]/10 border-[#1E3A5F] text-[#18181B] font-medium'
                                    : 'bg-[#FAF9F6] border-[#E4E1DA] hover:bg-stone-100'
                            }`}
                          >
                            <span className="font-mono-exam font-bold text-[#1E3A5F]">({letter})</span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {!checked ? (
                      <button
                        type="button"
                        onClick={() => setPrepChecked((prev) => ({ ...prev, [q.id]: true }))}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Check Answer & View Explanation
                      </button>
                    ) : (
                      <div className="w-full rounded-lg border p-3.5 text-xs space-y-1.5 bg-[#FAF9F6] border-[#E4E1DA]">
                        <div className="flex items-center justify-between">
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              correct ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {correct ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                            {correct ? 'Correct!' : `Incorrect (Official Key: ${q.correct_answer})`}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPrepChecked((prev) => ({ ...prev, [q.id]: false }));
                              setPrepResponses((prev) => ({ ...prev, [q.id]: '' }));
                            }}
                            className="text-[#1E3A5F] hover:underline font-medium cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                        <p className="text-[#44403C] leading-relaxed">{q.explanation}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
