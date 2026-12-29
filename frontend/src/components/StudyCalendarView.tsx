import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Flame, Loader2, Star } from 'lucide-react';
import { api, loadLocalStudyPlan } from '../api';
import {
  TearOffCalendar,
  hasAnyStudyWork,
  isHeavyStudyDay,
  type CalendarExamMarker,
  type CalendarNotes,
} from './ui/tear-off-calendar';
import { ReceiptPrinter, type ReceiptItem } from './ui/receipt-printer';
import { toLocalIsoDate } from './MidnightReceiptModal';
import { listSketchesForProfile, type SketchRecord } from '../utils/sketchStorage';
import type { CalendarDaySummary, StudyPlanProfile } from '../types';

interface StudyCalendarViewProps {
  profileCode: string;
  displayName?: string;
  sketches?: SketchRecord[];
  refreshTrigger?: number;
}

function getNotesStorageKey(profileCode: string): string {
  return `dat_calendar_notes_v1:${profileCode}`;
}

function loadSavedCalendarNotes(profileCode: string): CalendarNotes {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getNotesStorageKey(profileCode));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as CalendarNotes) : {};
  } catch {
    return {};
  }
}

export const StudyCalendarView: React.FC<StudyCalendarViewProps> = ({
  profileCode,
  displayName,
  sketches: sketchesProp,
  refreshTrigger = 0,
}) => {
  const todayIso = toLocalIsoDate();
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [notes, setNotes] = useState<CalendarNotes>(() => loadSavedCalendarNotes(profileCode));
  const [backendDays, setBackendDays] = useState<Record<string, CalendarDaySummary>>({});
  const [loadedSketches, setLoadedSketches] = useState<SketchRecord[]>(sketchesProp || []);
  const [profile, setProfile] = useState<StudyPlanProfile | null>(() => {
    return loadLocalStudyPlan(profileCode)?.profile || null;
  });
  const [loadingMonth, setLoadingMonth] = useState(false);

  const sketches = sketchesProp ?? loadedSketches;

  useEffect(() => {
    setNotes(loadSavedCalendarNotes(profileCode));
  }, [profileCode]);

  useEffect(() => {
    if (sketchesProp !== undefined) return;
    let active = true;
    listSketchesForProfile(profileCode)
      .then((list) => {
        if (active) setLoadedSketches(list);
      })
      .catch(() => {
        if (active) setLoadedSketches([]);
      });
    return () => {
      active = false;
    };
  }, [profileCode, sketchesProp, refreshTrigger]);

  const handleNotesChange = (next: CalendarNotes) => {
    setNotes(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(getNotesStorageKey(profileCode), JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
    }
  };

  useEffect(() => {
    let active = true;
    setLoadingMonth(true);
    api
      .getCalendarMonth(
        viewMonth.getFullYear(),
        viewMonth.getMonth() + 1,
        new Date().getTimezoneOffset()
      )
      .then((res) => {
        if (!active) return;
        setProfile(res.profile);
        setBackendDays((prev) => ({ ...prev, ...(res.days || {}) }));
      })
      .catch(() => {
        // Keep cached/local data quietly
      })
      .finally(() => {
        if (active) setLoadingMonth(false);
      });

    return () => {
      active = false;
    };
  }, [viewMonth, profileCode, refreshTrigger]);

  const mergedWorkByDate = useMemo(() => {
    const map: Record<string, CalendarDaySummary> = {};
    for (const [k, v] of Object.entries(backendDays)) {
      map[k] = { ...v, items: [...(v.items || [])] };
    }

    // Merge local today checklist completions if backend wasn't synced/restarted
    const cachedPlan = loadLocalStudyPlan(profileCode);
    if (cachedPlan?.plan_date) {
      const d = cachedPlan.plan_date.slice(0, 10);
      const localDone = (cachedPlan.tasks || []).filter((t) => t.status === 'completed');
      if (localDone.length > 0 && (!map[d] || map[d].completed_tasks_count === 0)) {
        const cur = map[d] || {
          date: d,
          completed_tasks_count: 0,
          part_a_questions_count: 0,
          part_a_correct_count: 0,
          cbt_mocks_count: 0,
          sketches_logged_count: 0,
          total_minutes: 0,
          items: [],
        };
        let mins = 0;
        const addedItems = localDone.map((t) => {
          const tm = Math.max(1, t.target_minutes || 15);
          mins += tm;
          return {
            label: t.title,
            detail: t.category || t.exam,
            minutes: tm,
            kind: 'task' as const,
          };
        });
        map[d] = {
          ...cur,
          completed_tasks_count: localDone.length,
          total_minutes: Math.max(cur.total_minutes, mins),
          items: [...addedItems, ...cur.items],
        };
      }
    }

    // Merge IndexedDB sketches onto their creation date
    for (const sk of sketches) {
      const skDate = toLocalIsoDate(new Date(sk.created_at));
      if (!skDate) continue;
      const cur = map[skDate] || {
        date: skDate,
        completed_tasks_count: 0,
        part_a_questions_count: 0,
        part_a_correct_count: 0,
        cbt_mocks_count: 0,
        sketches_logged_count: 0,
        total_minutes: 0,
        items: [],
      };
      const title = sk.question_title || 'Studio Sketch';
      const dup = cur.items.some(
        (it) => it.kind === 'sketch' && it.label.toLowerCase() === title.toLowerCase()
      );
      if (!dup) {
        const mins =
          sk.time_spent_seconds > 0
            ? Math.max(5, Math.round(sk.time_spent_seconds / 60))
            : 15;
        map[skDate] = {
          ...cur,
          sketches_logged_count: cur.sketches_logged_count + 1,
          total_minutes: cur.total_minutes + mins,
          items: [
            ...cur.items,
            {
              label: title,
              detail: sk.category || 'Sketch',
              minutes: mins,
              kind: 'sketch',
            },
          ],
        };
      }
    }

    return map;
  }, [backendDays, profileCode, sketches]);

  const examMarkers = useMemo<Record<string, CalendarExamMarker>>(() => {
    const markers: Record<string, CalendarExamMarker> = {};
    const target = profile?.target_exams || 'both';
    const niftIso = (profile?.nift_date || '2027-01-10').slice(0, 10);
    const ceedIso = (profile?.ceed_date || '2027-01-17').slice(0, 10);

    if ((target === 'both' || target === 'nift') && niftIso) {
      markers[niftIso] = { label: 'NIFT', tone: 'nift' };
    }
    if ((target === 'both' || target === 'ceed') && ceedIso) {
      if (markers[ceedIso]) {
        markers[ceedIso] = { label: 'NIFT · CEED', tone: 'both' };
      } else {
        markers[ceedIso] = { label: 'CEED', tone: 'ceed' };
      }
    }
    return markers;
  }, [profile]);

  const monthPrefix = `${viewMonth.getFullYear()}-${String(viewMonth.getMonth() + 1).padStart(2, '0')}-`;
  const monthStats = useMemo(() => {
    let activeDays = 0;
    let heavyDays = 0;
    let totalMinutes = 0;
    for (const [dateKey, dayData] of Object.entries(mergedWorkByDate)) {
      if (!dateKey.startsWith(monthPrefix)) continue;
      if (hasAnyStudyWork(dayData)) {
        activeDays += 1;
        totalMinutes += dayData.total_minutes;
        if (isHeavyStudyDay(dayData)) heavyDays += 1;
      }
    }
    return { activeDays, heavyDays, totalMinutes };
  }, [mergedWorkByDate, monthPrefix]);

  const todaySummary = mergedWorkByDate[todayIso];
  const todayReceiptItems: ReceiptItem[] = useMemo(() => {
    const list = (todaySummary?.items || []).map((it) => ({
      name: it.label,
      detail: it.detail,
      minutes: it.minutes,
      kind: it.kind,
    }));
    if (list.length > 9) {
      return [
        ...list.slice(0, 8),
        { name: `+ ${list.length - 8} more logged items`, detail: '', minutes: 0, kind: 'task' },
      ];
    }
    return list;
  }, [todaySummary]);

  const activeDateKeys = useMemo(() => {
    return Object.entries(mergedWorkByDate)
      .filter(([, day]) => hasAnyStudyWork(day))
      .map(([d]) => d);
  }, [mergedWorkByDate]);

  const todayFormatted = useMemo(() => {
    const d = new Date();
    return `${d.toLocaleDateString('en-US', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })} · TODAY`;
  }, []);

  const targetTag =
    profile?.target_exams === 'nift'
      ? 'NIFT TARGET'
      : profile?.target_exams === 'ceed'
        ? 'CEED TARGET'
        : 'NIFT · CEED';

  return (
    <div className="space-y-6 pb-8">
      {/* Dedicated Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dddddd] pb-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#777777]">
            Study Log &amp; Target Exam Timeline
          </p>
          <h1 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.025em] text-[#111111] mt-1">
            Study Calendar
          </h1>
          <p className="text-sm text-[#666666] mt-1 max-w-2xl">
            Every active day, deep-work milestone, uploaded sketch, and target NIFT / CEED exam date — tear through months, pin notes, or print today&apos;s activity beside it.
          </p>
        </div>
      </header>

      {/* Studio Strip & Legend */}
      <div className="juice-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs text-[#555555]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#111111]">
            <Calendar className="w-4 h-4 text-[#df2924]" />
            {viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            {loadingMonth && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#777777]" />}
          </span>
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#4c9a6a]" />
            <strong className="text-[#111111]">{monthStats.activeDays}</strong> active days
          </span>
          <span className="inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-[#15803d]" />
            <strong className="text-[#111111]">{monthStats.heavyDays}</strong> deep-work days
          </span>
          <span className="font-mono-exam text-[#111111] font-semibold">
            {monthStats.totalMinutes}m logged
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#555555]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#4c9a6a]" />
            Studied
          </span>
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#15803d] text-white font-mono text-[10px] font-bold">
            ✓ 45m+
          </span>
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#111111] text-[#fde68a] font-mono text-[10px] font-bold">
            <Star className="w-2.5 h-2.5 fill-current" />
            Exam Date
          </span>
        </div>
      </div>

      {/* Side-by-Side Calendar + Today's Receipt Printer */}
      <div className="grid grid-cols-1 gap-6 items-start min-[1180px]:grid-cols-[minmax(0,1fr)_316px]">
        <div className="min-w-0 space-y-2.5">
          <TearOffCalendar
            accent="#df2924"
            notes={notes}
            onNotesChange={handleNotesChange}
            workByDate={mergedWorkByDate}
            examMarkers={examMarkers}
            onMonthChange={(m) => setViewMonth(m)}
          />
          <p className="text-center text-xs text-[#777777]">
            Click any date to inspect what you completed that day or pin a sticky note. Tear the top sheet right or pull down from the edge to flip to January exam dates.
          </p>
        </div>

        {/* Embedded Side Receipt Printer with idle serrated lip peeking out */}
        <aside className="flex flex-col items-center w-full max-w-[330px] mx-auto min-[1180px]:w-[316px] min-[1180px]:pt-1">
          <ReceiptPrinter
            store="DAT PRACTICE LAB"
            subtitle={`${(displayName || profileCode || 'STUDENT').toUpperCase()} · TODAY'S LOG`}
            date={todayFormatted}
            receiptNumber={todayIso.replace(/-/g, '').slice(2)}
            targetTag={targetTag}
            items={todayReceiptItems}
            metrics={{
              tasksDone: todaySummary?.completed_tasks_count ?? 0,
              questionsDone: todaySummary?.part_a_questions_count ?? 0,
              questionsCorrect: todaySummary?.part_a_correct_count ?? 0,
              sketchesDone: todaySummary?.sketches_logged_count ?? 0,
              totalMinutes: todaySummary?.total_minutes ?? 0,
            }}
            calendar={{
              referenceDateIso: todayIso,
              activeDates: activeDateKeys,
              targetExams: profile?.target_exams || 'both',
              niftDate: profile?.nift_date || '2027-01-10',
              ceedDate: profile?.ceed_date || '2027-01-17',
            }}
            oledLabel="Today's Activity"
            printLabel="Print today's activity"
            autoPrint={false}
            idlePeekPx={46}
            message="KEEP SKETCHING · SEE YOU AT 00:00"
          />
        </aside>
      </div>
    </div>
  );
};
