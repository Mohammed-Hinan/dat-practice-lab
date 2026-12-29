"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { cn } from "@/lib/utils";
import type { TargetExamsFocus } from "@/types";

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export interface ReceiptItem {
  name: string;
  detail?: string;
  minutes?: number;
  kind?: "task" | "part_a" | "cbt" | "sketch";
}

export interface ReceiptMetrics {
  tasksDone: number;
  questionsDone: number;
  questionsCorrect: number;
  sketchesDone: number;
  totalMinutes: number;
}

export interface ReceiptCalendarProps {
  /** YYYY-MM-DD of the receipt day; days <= referenceDateIso are striked as elapsed */
  referenceDateIso: string;
  /** YYYY-MM-DD dates with logged activity get a studied dot alongside the strike */
  activeDates?: string[];
  targetExams?: TargetExamsFocus;
  niftDate?: string;
  ceedDate?: string;
}

export interface ReceiptPrinterProps {
  store?: string;
  subtitle?: string;
  date?: string;
  receiptNumber?: string;
  targetTag?: string;
  message?: string;
  items?: ReceiptItem[];
  metrics?: ReceiptMetrics;
  calendar?: ReceiptCalendarProps;
  /** Print automatically when scrolled into view */
  autoPrint?: boolean;
  /** Pixels of serrated paper lip peeking out of the slot while idle */
  idlePeekPx?: number;
  /** Label shown on the OLED top screen */
  oledLabel?: string;
  /** Button label while ready to print */
  printLabel?: string;
  /** Optional key change resets paper back into the printer slot */
  resetKey?: string;
  onPrint?: () => void;
  onTear?: () => void;
  className?: string;
}

const DEFAULT_ITEMS: ReceiptItem[] = [
  { name: "Perspective Grid Warmup", detail: "Sketch", minutes: 20, kind: "task" },
  { name: "Part A · Visualization", detail: "10/12", minutes: 16, kind: "part_a" },
  { name: "NIFT Product Ergonomics", detail: "Part B", minutes: 35, kind: "sketch" },
];

type Phase = "idle" | "printing" | "printed" | "torn" | "leaving";

const TEAR = 74;
const HOLD = 0.24;
const REST = { y: 26, r: -1.8 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const TEETH_DOWN = "conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg)";
const TEETH_UP = "conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg)";

/** Motor feed keyframes: line by line with rhythmic pauses. */
const LINES = 21;
const feed = (() => {
  const at = [0];
  const times = [0];
  const weight = Array.from(
    { length: LINES },
    (_, i) => 1 + ((i * 7) % 5) * 0.13 + (i === 4 || i === 11 || i === 16 ? 0.9 : 0)
  );
  const sum = weight.reduce((a, b) => a + b, 0);
  let t = 0;
  weight.forEach((w, i) => {
    at.push((i + 1) / LINES, (i + 1) / LINES);
    times.push((t + Math.min(0.62, w * 0.6)) / sum, i === LINES - 1 ? 1 : (t + w) / sum);
    t += w;
  });
  return { at, times };
})();

function formatMinutesCompact(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m === 0) return "0m";
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h}h ${String(rem).padStart(2, "0")}m`;
  if (h > 0) return `${h}h 00m`;
  return `${m}m`;
}

function parseIsoParts(iso?: string): { y: number; m: number; d: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split("-").map((n) => parseInt(n, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return { y, m, d };
}

function diffDaysIso(fromIso: string, toIso: string): number | null {
  const a = parseIsoParts(fromIso);
  const b = parseIsoParts(toIso);
  if (!a || !b) return null;
  const t1 = Date.UTC(a.y, a.m - 1, a.d);
  const t2 = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((t2 - t1) / 86400000);
}

function buildMonthGrid(year: number, month1Based: number): Array<string | null> {
  const firstDowSun0 = new Date(Date.UTC(year, month1Based - 1, 1)).getUTCDay();
  const mondayFirstOffset = (firstDowSun0 + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < mondayFirstOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(`${year}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

const MONTH_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function formatExamShort(iso: string): string {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  return `${String(p.d).padStart(2, "0")} ${MONTH_SHORT[p.m - 1] || ""}`;
}

/* -------------------------------------------------------------------------- */
/*  Imprinted Thermal Calendar Subcomponent                                   */
/* -------------------------------------------------------------------------- */

function ImprintedReceiptCalendar({
  referenceDateIso,
  activeDates = [],
  targetExams = "both",
  niftDate = "2027-01-10",
  ceedDate = "2027-01-17",
}: ReceiptCalendarProps) {
  const refParts = parseIsoParts(referenceDateIso);
  const activeSet = useMemo(() => new Set(activeDates.map((d) => d.slice(0, 10))), [activeDates]);

  const targets = useMemo(() => {
    const list: Array<{ tag: "NIFT" | "CEED"; iso: string; daysLeft: number | null }> = [];
    if ((targetExams === "both" || targetExams === "nift") && niftDate) {
      list.push({ tag: "NIFT", iso: niftDate.slice(0, 10), daysLeft: diffDaysIso(referenceDateIso, niftDate) });
    }
    if ((targetExams === "both" || targetExams === "ceed") && ceedDate) {
      list.push({ tag: "CEED", iso: ceedDate.slice(0, 10), daysLeft: diffDaysIso(referenceDateIso, ceedDate) });
    }
    return list;
  }, [targetExams, niftDate, ceedDate, referenceDateIso]);

  const monthsToShow = useMemo(() => {
    if (!refParts) return [];
    const curKey = `${refParts.y}-${String(refParts.m).padStart(2, "0")}`;
    const nextY = refParts.m === 12 ? refParts.y + 1 : refParts.y;
    const nextM = refParts.m === 12 ? 1 : refParts.m + 1;
    const nextKey = `${nextY}-${String(nextM).padStart(2, "0")}`;

    const list: Array<{ y: number; m: number; label: string }> = [
      { y: refParts.y, m: refParts.m, label: `${MONTH_SHORT[refParts.m - 1]} ${refParts.y}` },
    ];

    const hasNextMonthExam = targets.some((t) => t.iso.slice(0, 7) === nextKey);
    const futureMonthTarget = targets
      .filter((t) => t.iso.slice(0, 7) > curKey)
      .sort((a, b) => a.iso.localeCompare(b.iso))[0];

    if (hasNextMonthExam) {
      list.push({ y: nextY, m: nextM, label: `${MONTH_SHORT[nextM - 1]} ${nextY}` });
    } else if (futureMonthTarget) {
      const fp = parseIsoParts(futureMonthTarget.iso);
      if (fp) {
        list.push({ y: fp.y, m: fp.m, label: `${MONTH_SHORT[fp.m - 1]} ${fp.y}` });
      }
    }
    return list;
  }, [refParts, targets]);

  if (!refParts) return null;

  return (
    <div className="mt-2.5 pt-2.5 border-t border-dashed border-[#2a2926]/35">
      <div className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.04em] text-[#2a2926]/75 mb-2">
        <span className="shrink-0">Calendar</span>
        <span className="tabular-nums text-right">
          {targets
            .filter((t) => t.daysLeft !== null && t.daysLeft >= 0)
            .map((t) => `${t.tag} D-${t.daysLeft}`)
            .join(" · ") || "TIMELINE"}
        </span>
      </div>

      <div className="space-y-2.5">
        {monthsToShow.map((mo, idx) => {
          const cells = buildMonthGrid(mo.y, mo.m);
          return (
            <div key={`${mo.y}-${mo.m}`} className={idx > 0 ? "pt-2 border-t border-dotted border-[#2a2926]/25" : ""}>
              <div className="text-[10.5px] font-bold tracking-[0.08em] mb-1">
                {mo.label}
              </div>
              <div className="grid grid-cols-7 text-center text-[9px] leading-[13px] text-[#2a2926]/60 mb-0.5">
                {["M", "T", "W", "T", "F", "S", "S"].map((dow, di) => (
                  <span key={`${mo.m}-d-${di}`}>{dow}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-0.5 text-center text-[10.5px] leading-[17px] tabular-nums">
                {cells.map((dayIso, ci) => {
                  if (!dayIso) return <span key={`e-${ci}`} />;
                  const dayNum = parseInt(dayIso.slice(8, 10), 10);
                  const examMatches = targets.filter((t) => t.iso === dayIso);
                  const isExam = examMatches.length > 0;
                  const isToday = dayIso === referenceDateIso;
                  const isElapsed = dayIso <= referenceDateIso;
                  const isStudied = activeSet.has(dayIso);

                  if (isExam) {
                    return (
                      <span
                        key={dayIso}
                        title={examMatches.map((e) => e.tag).join(" / ")}
                        className="relative mx-auto inline-flex h-[17px] min-w-[20px] items-center justify-center rounded-[2.5px] bg-[#2a2926] px-0.5 font-bold text-[#fffdf8]"
                      >
                        {dayNum}
                      </span>
                    );
                  }

                  return (
                    <span
                      key={dayIso}
                      className={cn(
                        "relative inline-flex h-[17px] items-center justify-center",
                        isElapsed ? "text-[#2a2926]/65" : "text-[#2a2926]",
                        isToday && "font-bold text-[#2a2926]",
                        isStudied && "font-semibold text-[#2a2926]"
                      )}
                    >
                      <span className={cn(isElapsed && "line-through decoration-[#2a2926]/85 decoration-[1.5px]")}>
                        {dayNum}
                      </span>
                      {isStudied && (
                        <span
                          aria-hidden
                          className="absolute bottom-[0.5px] left-1/2 h-[2.5px] w-[2.5px] -translate-x-1/2 rounded-full bg-[#2a2926]"
                        />
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Thermal legend + explicit target dates */}
      <div className="mt-2 pt-1.5 border-t border-dotted border-[#2a2926]/25 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[9.5px] text-[#2a2926]/80">
        <span>× Elapsed · • Studied · ■ Exam</span>
        <span className="font-semibold tabular-nums">
          {targets.map((t) => `${t.tag} ${formatExamShort(t.iso)}`).join(" | ")}
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

export function ReceiptPrinter({
  store = "DAT PRACTICE LAB",
  subtitle = "12:00 AM STUDY RECEIPT",
  date = "Tue 29 Dec 2026 · 00:00",
  receiptNumber = "261229",
  targetTag = "NIFT · CEED",
  message = "KEEP SKETCHING · SEE YOU AT 00:00",
  items = DEFAULT_ITEMS,
  metrics,
  calendar,
  autoPrint = true,
  idlePeekPx = 46,
  oledLabel = "Focus Logged",
  printLabel = "Print receipt",
  resetKey,
  onPrint,
  onTear,
  className,
}: ReceiptPrinterProps) {
  const reduce = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const seen = useInView(root, { once: true, amount: 0.2 });
  const [phase, setPhase] = useState<Phase>("idle");
  const now = useRef<Phase>("idle");
  const go = (p: Phase) => {
    now.current = p;
    setPhase(p);
  };

  const totalMinutes = metrics
    ? metrics.totalMinutes
    : items.reduce((s, it) => s + (it.minutes ?? 0), 0);
  const oledMain = totalMinutes > 0 ? formatMinutesCompact(totalMinutes) : `${items.length} Done`;

  const seed = [...receiptNumber].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);

  /* ---- Paper Motion ---- */
  const fed = useMotionValue(0);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const r = useMotionValue(0);
  const fade = useMotionValue(1);
  const grip = useMotionValue(0);
  const paper = useTransform(
    [fed, x, y, r],
    ([f, dx, dy, deg]: number[]) => {
      const peek = (1 - f) * idlePeekPx;
      return `translate(${dx.toFixed(2)}px, calc(${((f - 1) * 100).toFixed(2)}% + ${(dy + peek).toFixed(2)}px)) rotate(${deg.toFixed(2)}deg)`;
    }
  );

  const print = useCallback(() => {
    if (now.current !== "idle") return;
    onPrint?.();
    if (reduce) {
      fed.set(1);
      return go("printed");
    }
    go("printing");
    animate(fed, feed.at, {
      duration: 2.1,
      times: feed.times,
      ease: "linear",
      onComplete: () => go("printed"),
    });
  }, [fed, onPrint, reduce]);

  // Reset when resetKey changes (e.g. switching between Yesterday and Today receipt)
  const prevResetKey = useRef(resetKey);
  useEffect(() => {
    if (prevResetKey.current === resetKey) return;
    prevResetKey.current = resetKey;
    fed.stop();
    x.stop();
    y.stop();
    r.stop();
    fade.stop();
    fed.set(0);
    x.set(0);
    y.set(0);
    r.set(0);
    fade.set(1);
    go("idle");
    if (autoPrint) {
      const id = window.setTimeout(() => {
        print();
      }, 180);
      return () => window.clearTimeout(id);
    }
  }, [resetKey, autoPrint, print, fed, x, y, r, fade]);

  const started = useRef(false);
  useEffect(() => {
    if (!autoPrint || !seen || started.current) return;
    const id = window.setTimeout(() => {
      started.current = true;
      print();
    }, 300);
    return () => window.clearTimeout(id);
  }, [autoPrint, seen, print]);

  const settle = (vx = 0, vy = 0) => {
    const s = reduce ? { duration: 0 } : { type: "spring" as const, duration: 0.55, bounce: 0.24 };
    animate(y, REST.y, { ...s, velocity: vy });
    animate(x, 0, { ...s, velocity: vx });
    animate(r, REST.r, s);
  };
  const tear = () => {
    go("torn");
    if ("vibrate" in navigator) navigator.vibrate?.([8, 14, 12]);
    onTear?.();
  };
  const next = () => {
    go("leaving");
    const out = {
      duration: reduce ? 0.12 : 0.24,
      ease: [0.4, 0, 0.8, 0.6] as [number, number, number, number],
    };
    if (!reduce) animate(y, REST.y + 90, out);
    animate(fade, 0, {
      ...out,
      onComplete: () => {
        fed.set(0);
        x.set(0);
        y.set(0);
        r.set(0);
        fade.set(1);
        go("idle");
      },
    });
  };

  /* ---- Pull-to-tear ---- */
  const drag = useRef<{
    id: number;
    sx: number;
    sy: number;
    bx: number;
    by: number;
    dx: number;
    dy: number;
    free: boolean;
    held: number;
  } | null>(null);
  const follow = () => {
    const d = drag.current;
    if (!d) return;
    if (!d.free) {
      const pull = d.dy < 0 ? d.dy * 0.06 : d.dy * HOLD;
      y.set(pull);
      x.set(d.dx * 0.03);
      r.set(clamp(-d.dx * 0.014 * clamp(d.dy / TEAR, 0, 1), -2.4, 2.4));
    } else {
      const g = grip.get();
      y.set(d.by + d.dy - g * d.held);
      x.set(d.bx + d.dx * (1 - g * 0.97));
      r.set(clamp(d.dx * 0.035, -9, 9) * (1 - g) + r.get() * g);
    }
  };
  useMotionValueEvent(grip, "change", follow);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((phase !== "printed" && phase !== "torn") || drag.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    [x, y, r].forEach((m) => m.stop());
    grip.stop();
    grip.set(0);
    drag.current = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      bx: x.get(),
      by: phase === "torn" ? y.get() : 0,
      dx: 0,
      dy: 0,
      free: phase === "torn",
      held: 0,
    };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dx = e.clientX - d.sx;
    d.dy = e.clientY - d.sy;
    if (!d.free && d.dy > TEAR) {
      d.held = d.dy * (1 - HOLD);
      d.free = true;
      grip.set(1);
      if (reduce) grip.set(0);
      else animate(grip, 0, { type: "spring", duration: 0.32, bounce: 0.2 });
      tear();
    }
    follow();
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    grip.stop();
    if (d.free) return settle(x.getVelocity(), y.getVelocity());
    const s = { type: "spring" as const, duration: 0.4, bounce: 0.3 };
    animate(y, 0, s);
    animate(x, 0, s);
    animate(r, 0, s);
  };

  const action = {
    idle: printLabel,
    printing: "Printing",
    printed: "Tear off",
    torn: "New receipt",
    leaving: "New receipt",
  }[phase];
  const press = () => {
    if (phase === "idle") print();
    else if (phase === "printed") {
      tear();
      settle(0, 240);
    } else if (phase === "torn") next();
  };
  const status = {
    idle: "Ready",
    printing: "Printing",
    printed: "Pull to tear",
    torn: "Filed",
    leaving: "Ready",
  }[phase];
  const out = phase === "printed" || phase === "torn";
  const cut = phase === "torn" || phase === "leaving";
  const rule = "my-2.5 border-t border-dashed border-[#2a2926]/35";
  const line = "flex justify-between gap-3";

  return (
    <div ref={root} className={cn("relative w-full max-w-[350px] select-none pb-12", className)}>
      {/* ------------------------------ Printer Chassis (Minimal) ------------------------------ */}
      <motion.div
        className="relative rounded-[28px] bg-[linear-gradient(180deg,#2f6b52,#1d4a38_46%,#143427)] p-4 pb-8 text-[#eaf5ee] shadow-[inset_0_1.5px_0_rgba(255,255,255,0.38),inset_0_-3px_6px_rgba(0,0,0,0.4),0_26px_40px_-22px_rgba(12,44,32,0.85)]"
        animate={{ y: phase === "printing" && !reduce ? [0, 0.7, 0, 0.5, 0] : 0 }}
        transition={phase === "printing" ? { duration: 0.22, repeat: Infinity, ease: "linear" } : { duration: 0.1 }}
      >
        <div className="flex h-[68px] items-center justify-between rounded-[16px] bg-[#0c1712] px-4 shadow-[inset_0_2px_7px_rgba(0,0,0,0.9),0_1px_0_rgba(255,255,255,0.16)]">
          <div>
            <p className="text-[11.5px] text-[#a9cdb8]">{oledLabel}</p>
            <p className="text-[24px] font-semibold leading-7 tracking-[-0.03em] tabular-nums text-[#d6fbe4]">
              {oledMain}
            </p>
          </div>
          <p role="status" className="flex items-center gap-2 text-[12.5px] text-[#a9cdb8]">
            {status}
            <span
              aria-hidden
              className={cn(
                "size-2 rounded-full transition-[background-color,box-shadow] duration-200",
                phase === "printing"
                  ? "animate-pulse bg-[#ffc14d] shadow-[0_0_8px_#ffc14d]"
                  : "bg-[#53e08d] shadow-[0_0_8px_#53e08d]"
              )}
            />
          </p>
        </div>

        <button
          type="button"
          onClick={press}
          aria-disabled={phase === "printing" || phase === "leaving"}
          className={cn(
            "relative mt-3 h-[46px] w-full overflow-hidden rounded-[14px] bg-[linear-gradient(180deg,#fff8e8,#efe2c4)] text-[14.5px] font-semibold tracking-[-0.015em] text-[#1d3a2d] shadow-[inset_0_1px_0_#fff,0_3px_0_#0e271c,0_10px_16px_-6px_rgba(0,0,0,0.5)] outline-none transition-[transform,box-shadow] duration-100 active:translate-y-[2px] active:shadow-[inset_0_1px_0_#fff,0_1px_0_#0e271c,0_4px_8px_-4px_rgba(0,0,0,0.5)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1d4a38] cursor-pointer",
            phase === "printing" && "cursor-default"
          )}
        >
          <AnimatePresence initial={false}>
            <motion.span
              key={action}
              className={cn("absolute inset-0 grid place-items-center", phase === "printing" && "text-[#1d3a2d]/65")}
              initial={{ opacity: 0, y: reduce ? 0 : 10, filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: reduce ? 0 : -10, filter: "blur(3px)" }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            >
              {action}
            </motion.span>
          </AnimatePresence>
        </button>

        {/* Slot + torn stub */}
        <div
          aria-hidden
          className="absolute inset-x-6 bottom-[12px] h-[11px] rounded-full bg-[#050b08] shadow-[inset_0_2px_4px_#000,0_1px_0_rgba(255,255,255,0.22)]"
        >
          {cut && (
            <span
              className="absolute inset-x-[15px] top-[5px] h-[8px] bg-[#e9e3d4]"
              style={{
                mask: `${TEETH_DOWN} 50%/9px 100%`,
                WebkitMask: `${TEETH_DOWN} 50%/9px 100%`,
              }}
            />
          )}
        </div>
      </motion.div>

      {/* ------------------------------- Paper ------------------------------- */}
      <div className="relative -mt-[18px] px-[34px]" style={{ clipPath: "inset(0 -120px -1200px -120px)" }}>
        <motion.div
          role="group"
          aria-label={`Study receipt ${receiptNumber}`}
          aria-hidden={!out}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ transform: paper, opacity: fade, transformOrigin: "50% 0%" }}
          className={cn(
            "will-change-transform",
            out && "cursor-grab active:cursor-grabbing",
            phase === "printed" ? "touch-none" : "touch-pan-y"
          )}
        >
          <div className="[filter:drop-shadow(0_1px_1px_rgba(40,30,10,0.2))_drop-shadow(0_16px_16px_rgba(40,30,10,0.2))]">
            {!cut && <span aria-hidden className="absolute inset-x-0 -top-12 h-[49px] bg-[#f3eee2]" />}
            <div
              className="relative bg-[linear-gradient(180deg,#f3eee2,#fffdf8_40%,#f7f3e8)] px-4 pb-7 pt-6 font-mono text-[11.5px] leading-[18px] text-[#2a2926]"
              style={
                cut
                  ? {
                      mask: `${TEETH_UP} top/9px 51% repeat-x,${TEETH_DOWN} bottom/9px 51% repeat-x`,
                      WebkitMask: `${TEETH_UP} top/9px 51% repeat-x,${TEETH_DOWN} bottom/9px 51% repeat-x`,
                    }
                  : {
                      mask: `${TEETH_DOWN} 50%/9px 100%`,
                      WebkitMask: `${TEETH_DOWN} 50%/9px 100%`,
                    }
              }
            >
              <p className="text-center font-sans text-[17.5px] font-bold leading-5 tracking-[-0.03em]">
                {store}
              </p>
              <p className="mt-0.5 text-center text-[10.5px] tracking-[0.06em] text-[#2a2926]/80">
                {subtitle}
              </p>
              <div className={rule} />

              <p className={line}>
                <span>Log #{receiptNumber}</span>
                <span>{targetTag}</span>
              </p>
              <p className="text-[11px] text-[#2a2926]/85">{date}</p>

              <div className={rule} />
              {items.length > 0 ? (
                <div className="space-y-1">
                  {items.map((it, idx) => {
                    const showCompactDetail =
                      it.detail &&
                      (it.kind === "part_a" || it.kind === "cbt") &&
                      it.detail.length <= 14;
                    const rightParts = [
                      showCompactDetail ? it.detail : "",
                      it.minutes && it.minutes > 0 ? `${it.minutes}m` : "",
                    ].filter(Boolean);
                    return (
                      <div key={`${it.name}-${idx}`} className={line}>
                        <span className="min-w-0 flex-1 truncate">
                          ✓ {it.name}
                        </span>
                        <span className="shrink-0 tabular-nums text-[#2a2926]/85">
                          {rightParts.join(" · ")}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-1 text-center text-[11px] text-[#2a2926]/75">
                  NO SESSIONS LOGGED TODAY · FRESH START READY
                </div>
              )}

              <div className={rule} />
              {metrics && (
                <>
                  <p className={line}>
                    <span>Tasks Checked</span>
                    <span className="tabular-nums">{metrics.tasksDone}</span>
                  </p>
                  <p className={line}>
                    <span>Questions Practiced</span>
                    <span className="tabular-nums">
                      {metrics.questionsDone}
                      {metrics.questionsDone > 0 ? ` (${metrics.questionsCorrect}✓)` : ""}
                    </span>
                  </p>
                  <p className={line}>
                    <span>Sketches Drawn</span>
                    <span className="tabular-nums">{metrics.sketchesDone}</span>
                  </p>
                </>
              )}
              <p className={cn(line, "mt-1.5 text-[15px] font-bold leading-5")}>
                <span>TOTAL FOCUS</span>
                <span className="tabular-nums tracking-[-0.02em]">{formatMinutesCompact(totalMinutes)}</span>
              </p>

              {calendar && <ImprintedReceiptCalendar {...calendar} />}

              <svg viewBox="0 0 220 30" preserveAspectRatio="none" className="mt-3.5 h-[30px] w-full" aria-hidden>
                {Array.from({ length: 55 }, (_, i) => (
                  <rect
                    key={i}
                    x={i * 4}
                    width={[1.3, 2.6, 1.3, 3.2, 0, 2][(i * 13 + seed + ((i * i) % 7)) % 6]}
                    height={30}
                    fill="#2a2926"
                  />
                ))}
              </svg>
              <p className="mt-1.5 text-center text-[10px] tracking-[0.06em]">{message}</p>
            </div>
          </div>
        </motion.div>
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-[34px] top-0 h-[18px] bg-[linear-gradient(180deg,rgba(40,32,16,0.42),rgba(40,32,16,0))] transition-opacity duration-150",
            (phase === "idle" || cut) && "opacity-0"
          )}
        />
      </div>
    </div>
  );
}

export default ReceiptPrinter;
