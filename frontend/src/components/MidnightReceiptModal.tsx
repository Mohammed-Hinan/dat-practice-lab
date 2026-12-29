import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, loadLocalStudyPlan } from '../api';
import { listSketchesForProfile } from '../utils/sketchStorage';
import { ReceiptPrinter, type ReceiptItem, type ReceiptMetrics } from './ui/receipt-printer';
import type { DailyReceiptResponse, StudyPlanProfile } from '../types';

export function toLocalIsoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftLocalIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return toLocalIsoDate(dt);
}

function formatReceiptDateLabel(iso: string, isMidnightRecap: boolean): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const formatted = dt.toLocaleDateString('en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return isMidnightRecap ? `${formatted} · 00:00 LOG` : `${formatted} · IN PROGRESS`;
}

function compactReceiptNumber(iso: string): string {
  return iso.replace(/-/g, '').slice(2);
}

function targetTagForProfile(profile?: Partial<StudyPlanProfile> | null): string {
  if (!profile) return 'NIFT · CEED';
  if (profile.target_exams === 'nift') return 'NIFT TARGET';
  if (profile.target_exams === 'ceed') return 'CEED TARGET';
  return 'NIFT · CEED';
}

interface MidnightReceiptModalProps {
  open: boolean;
  onClose: () => void;
  initialDateIso: string;
  todayIso: string;
  profileCode: string;
  displayName?: string;
  isMidnightAuto?: boolean;
}

export const MidnightReceiptModal: React.FC<MidnightReceiptModalProps> = ({
  open,
  onClose,
  initialDateIso,
  todayIso,
  profileCode,
  displayName,
  isMidnightAuto = false,
}) => {
  const yesterdayIso = shiftLocalIsoDate(todayIso, -1);
  const [selectedDate, setSelectedDate] = useState<string>(initialDateIso || todayIso);
  const [receipt, setReceipt] = useState<DailyReceiptResponse | null>(null);
  const [localItems, setLocalItems] = useState<ReceiptItem[]>([]);
  const [localMetrics, setLocalMetrics] = useState<ReceiptMetrics | null>(null);
  const [localActiveDates, setLocalActiveDates] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedDate(initialDateIso || todayIso);
    }
  }, [open, initialDateIso, todayIso]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setReady(false);

    (async () => {
      const [apiRes, sketchesRes] = await Promise.allSettled([
        api.getDailyReceipt(selectedDate, new Date().getTimezoneOffset()),
        listSketchesForProfile(profileCode),
      ]);
      if (!active) return;

      const cachedPlan = loadLocalStudyPlan(profileCode);
      const fallbackProfile: StudyPlanProfile = cachedPlan?.profile || {
        profile_code: profileCode,
        daily_hours: 3,
        target_exams: 'both',
        ceed_date: '2027-01-17',
        nift_date: '2027-01-10',
        updated_at: new Date().toISOString(),
      };

      const data: DailyReceiptResponse =
        apiRes.status === 'fulfilled'
          ? apiRes.value
          : {
              receipt_date: selectedDate,
              profile: fallbackProfile,
              completed_tasks_count: 0,
              part_a_questions_count: 0,
              part_a_correct_count: 0,
              cbt_mocks_count: 0,
              sketches_logged_count: 0,
              total_minutes: 0,
              items: [],
              active_dates: [],
            };

      // Fallback merge with cached completed tasks if backend tasks for selectedDate aren't present
      let mergedItems: ReceiptItem[] = (data.items || []).map((it) => ({
        name: it.label,
        detail: it.detail,
        minutes: it.minutes,
        kind: it.kind,
      }));
      let tasksDone = data.completed_tasks_count;
      let totalMinutes = data.total_minutes;
      let sketchesDone = data.sketches_logged_count;
      const activeDateSet = new Set<string>(data.active_dates || []);

      if (
        cachedPlan &&
        cachedPlan.plan_date === selectedDate &&
        tasksDone === 0
      ) {
        const localCompleted = (cachedPlan.tasks || []).filter((t) => t.status === 'completed');
        if (localCompleted.length > 0) {
          tasksDone = localCompleted.length;
          let localTaskMins = 0;
          for (const t of localCompleted) {
            const mins = Math.max(1, t.target_minutes || 15);
            localTaskMins += mins;
            mergedItems.unshift({
              name: t.title,
              detail: t.category || t.exam,
              minutes: mins,
              kind: 'task',
            });
          }
          totalMinutes = Math.max(totalMinutes, localTaskMins);
          activeDateSet.add(selectedDate);
        }
      }

      // Merge IndexedDB sketches saved locally (ensures uploaded sketches always reflect on receipt)
      if (sketchesRes.status === 'fulfilled') {
        const sketches = sketchesRes.value || [];
        let extraSketchesForDay = 0;
        let extraSketchMinutes = 0;
        for (const sk of sketches) {
          const skIso = toLocalIsoDate(new Date(sk.created_at));
          if (skIso) activeDateSet.add(skIso);
          if (skIso === selectedDate) {
            // Avoid duplicating if practice_attempts already listed this question title
            const alreadyListed = mergedItems.some(
              (m) =>
                m.kind === 'sketch' &&
                m.name.toLowerCase() === (sk.question_title || '').toLowerCase()
            );
            if (!alreadyListed) {
              const mins =
                sk.time_spent_seconds > 0
                  ? Math.max(5, Math.round(sk.time_spent_seconds / 60))
                  : 15;
              extraSketchesForDay += 1;
              extraSketchMinutes += mins;
              mergedItems.push({
                name: sk.question_title || 'Studio Sketch',
                detail: sk.category || 'Sketch',
                minutes: mins,
                kind: 'sketch',
              });
            }
          }
        }
        if (extraSketchesForDay > 0) {
          sketchesDone += extraSketchesForDay;
          if (data.sketches_logged_count === 0) {
            totalMinutes = Math.max(totalMinutes, extraSketchMinutes);
          }
        }
      }

      // Keep receipt sleek & printable
      if (mergedItems.length > 9) {
        const extra = mergedItems.length - 8;
        mergedItems = [
          ...mergedItems.slice(0, 8),
          { name: `+ ${extra} more logged items`, detail: '', minutes: 0, kind: 'task' },
        ];
      }

      setReceipt(data);
      setLocalItems(mergedItems);
      setLocalMetrics({
        tasksDone,
        questionsDone: data.part_a_questions_count,
        questionsCorrect: data.part_a_correct_count,
        sketchesDone,
        totalMinutes,
      });
      setLocalActiveDates(Array.from(activeDateSet));
      setReady(true);
    })();

    return () => {
      active = false;
    };
  }, [open, selectedDate, profileCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const prof = receipt?.profile;
  const studentTag = (displayName || profileCode || 'STUDENT').toUpperCase();
  const isYesterday = selectedDate === yesterdayIso;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1a1917]/55 backdrop-blur-[3px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Study Receipt"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="min-h-full flex flex-col items-center justify-start px-4 pt-6 sm:pt-10 pb-28">
        {/* Top thermal strip bar matching receipt language */}
        <div className="w-full max-w-[350px] mb-3 flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-[#f7f3e8] border border-dashed border-[#2a2926]/40 text-[#2a2926] font-mono text-[11px] shadow-md">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayIso)}
              className={`px-2 py-1 rounded-[6px] transition-colors cursor-pointer ${
                selectedDate === yesterdayIso
                  ? 'bg-[#2a2926] text-[#f7f3e8] font-bold'
                  : 'text-[#2a2926]/75 hover:bg-[#2a2926]/10'
              }`}
            >
              12 AM ({yesterdayIso.slice(5)})
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayIso)}
              className={`px-2 py-1 rounded-[6px] transition-colors cursor-pointer ${
                selectedDate === todayIso
                  ? 'bg-[#2a2926] text-[#f7f3e8] font-bold'
                  : 'text-[#2a2926]/75 hover:bg-[#2a2926]/10'
              }`}
            >
              Today ({todayIso.slice(5)})
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study receipt"
            className="p-1 rounded-[6px] text-[#2a2926]/80 hover:text-[#2a2926] hover:bg-[#2a2926]/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ReceiptPrinter
          store="DAT PRACTICE LAB"
          subtitle={
            isMidnightAuto && isYesterday
              ? `${studentTag} · 12:00 AM SUMMARY`
              : `${studentTag} · DAILY RECEIPT`
          }
          date={formatReceiptDateLabel(selectedDate, isYesterday)}
          receiptNumber={compactReceiptNumber(selectedDate)}
          targetTag={targetTagForProfile(prof)}
          items={localItems}
          metrics={
            localMetrics || {
              tasksDone: 0,
              questionsDone: 0,
              questionsCorrect: 0,
              sketchesDone: 0,
              totalMinutes: 0,
            }
          }
          calendar={{
            referenceDateIso: selectedDate,
            activeDates: localActiveDates,
            targetExams: prof?.target_exams || 'both',
            niftDate: prof?.nift_date || '2027-01-10',
            ceedDate: prof?.ceed_date || '2027-01-17',
          }}
          message="KEEP SKETCHING · SEE YOU AT 00:00"
          autoPrint={ready}
          resetKey={`${selectedDate}-${ready ? 'ready' : 'loading'}`}
        />
      </div>
    </div>
  );
};
