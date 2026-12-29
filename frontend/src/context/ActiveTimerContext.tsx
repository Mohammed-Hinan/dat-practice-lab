import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { FocusState } from '@/components/ui/frosted-digital-clock';
import type { NavSection } from '@/types';

const STORAGE_KEY = 'dat_practice_lab_bg_timers_v1';

export interface TimerMetaOptions {
  label: string;
  totalSeconds: number;
  initialElapsedSeconds?: number;
  tabSection?: NavSection;
}

export interface TimerEntry {
  key: string;
  label: string;
  totalSeconds: number;
  accumulatedSeconds: number;
  startedAtMs: number | null;
  status: FocusState;
  tabSection?: NavSection;
}

export interface ActiveTimerInfo {
  key: string;
  label: string;
  remainingSeconds: number;
  totalSeconds: number;
  elapsedSeconds: number;
  status: FocusState;
  isOvertime?: boolean;
  tabSection?: NavSection;
  onToggle?: () => void;
}

interface PersistedTimerState {
  timers: Record<string, TimerEntry>;
  activeKey: string | null;
}

function loadPersistedState(): PersistedTimerState {
  if (typeof window === 'undefined') return { timers: {}, activeKey: null };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { timers: {}, activeKey: null };
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    if (parsed && typeof parsed.timers === 'object' && parsed.timers) {
      return {
        timers: parsed.timers,
        activeKey: typeof parsed.activeKey === 'string' ? parsed.activeKey : null,
      };
    }
  } catch {
    // ignore corrupt storage
  }
  return { timers: {}, activeKey: null };
}

function computeElapsed(entry: TimerEntry | undefined, nowMs: number): number {
  if (!entry) return 0;
  if (entry.status === 'running' && entry.startedAtMs !== null) {
    const delta = Math.max(0, Math.floor((nowMs - entry.startedAtMs) / 1000));
    return entry.accumulatedSeconds + delta;
  }
  return entry.accumulatedSeconds;
}

interface ActiveTimerContextValue {
  activeTimer: ActiveTimerInfo | null;
  getTimer: (key: string) => TimerEntry | undefined;
  getElapsedSeconds: (key: string) => number;
  startOrResumeTimer: (key: string, opts: TimerMetaOptions) => void;
  pauseTimer: (key: string) => void;
  toggleTimer: (key: string, opts: TimerMetaOptions) => void;
  resetTimer: (key: string, totalSeconds?: number) => void;
  finishTimer: (key: string) => void;
  clearTimer: (key: string) => void;
  seedTimerIfAbsent: (key: string, opts: TimerMetaOptions & { status?: FocusState }) => void;
  updateTimerMeta: (key: string, patch: { label?: string; totalSeconds?: number }) => void;
}

const ActiveTimerContext = createContext<ActiveTimerContextValue>({
  activeTimer: null,
  getTimer: () => undefined,
  getElapsedSeconds: () => 0,
  startOrResumeTimer: () => {},
  pauseTimer: () => {},
  toggleTimer: () => {},
  resetTimer: () => {},
  finishTimer: () => {},
  clearTimer: () => {},
  seedTimerIfAbsent: () => {},
  updateTimerMeta: () => {},
});

export const ActiveTimerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedTimerState>(() => loadPersistedState());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const hasRunningTimer = useMemo(
    () => Object.values(state.timers).some((t) => t.status === 'running'),
    [state.timers]
  );

  // Persist timer state so reloads and tab switches never lose elapsed time
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  // Real wall-clock ticker while any timer is running + instant sync when returning to browser tab
  useEffect(() => {
    if (!hasRunningTimer) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    const onVisibility = () => {
      if (!document.hidden) {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [hasRunningTimer]);

  const startOrResumeTimer = useCallback((key: string, opts: TimerMetaOptions) => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      const nextTimers: Record<string, TimerEntry> = {};
      // Pause any other currently running timer so two sessions don't race silently
      for (const [k, entry] of Object.entries(prev.timers)) {
        if (k !== key && entry.status === 'running') {
          nextTimers[k] = {
            ...entry,
            accumulatedSeconds: computeElapsed(entry, now),
            startedAtMs: null,
            status: 'paused',
          };
        } else {
          nextTimers[k] = entry;
        }
      }

      const existing = nextTimers[key];
      const baseAccumulated = existing
        ? existing.status === 'running'
          ? computeElapsed(existing, now)
          : existing.accumulatedSeconds
        : Math.max(0, opts.initialElapsedSeconds ?? 0);

      nextTimers[key] = {
        key,
        label: opts.label,
        totalSeconds: opts.totalSeconds,
        accumulatedSeconds: baseAccumulated,
        startedAtMs: now,
        status: 'running',
        tabSection: opts.tabSection ?? existing?.tabSection,
      };
      return { timers: nextTimers, activeKey: key };
    });
  }, []);

  const pauseTimer = useCallback((key: string) => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      const existing = prev.timers[key];
      if (!existing || existing.status !== 'running') return prev;
      return {
        ...prev,
        timers: {
          ...prev.timers,
          [key]: {
            ...existing,
            accumulatedSeconds: computeElapsed(existing, now),
            startedAtMs: null,
            status: 'paused',
          },
        },
      };
    });
  }, []);

  const toggleTimer = useCallback(
    (key: string, opts: TimerMetaOptions) => {
      const existing = state.timers[key];
      if (existing?.status === 'running') {
        pauseTimer(key);
      } else {
        startOrResumeTimer(key, opts);
      }
    },
    [state.timers, pauseTimer, startOrResumeTimer]
  );

  const resetTimer = useCallback((key: string, totalSeconds?: number) => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      const existing = prev.timers[key];
      if (!existing) return prev;
      return {
        ...prev,
        timers: {
          ...prev.timers,
          [key]: {
            ...existing,
            totalSeconds: totalSeconds ?? existing.totalSeconds,
            accumulatedSeconds: 0,
            startedAtMs: null,
            status: 'paused',
          },
        },
      };
    });
  }, []);

  const finishTimer = useCallback((key: string) => {
    const now = Date.now();
    setNowMs(now);
    setState((prev) => {
      const existing = prev.timers[key];
      if (!existing) return prev;
      return {
        ...prev,
        timers: {
          ...prev.timers,
          [key]: {
            ...existing,
            accumulatedSeconds: computeElapsed(existing, now),
            startedAtMs: null,
            status: 'done',
          },
        },
      };
    });
  }, []);

  const clearTimer = useCallback((key: string) => {
    setState((prev) => {
      if (!prev.timers[key] && prev.activeKey !== key) return prev;
      const nextTimers = { ...prev.timers };
      delete nextTimers[key];
      const nextActiveKey =
        prev.activeKey === key
          ? Object.values(nextTimers).find((t) => t.status !== 'off')?.key ?? null
          : prev.activeKey;
      return { timers: nextTimers, activeKey: nextActiveKey };
    });
  }, []);

  const seedTimerIfAbsent = useCallback(
    (key: string, opts: TimerMetaOptions & { status?: FocusState }) => {
      setState((prev) => {
        const existing = prev.timers[key];
        if (existing) {
          if (opts.status === 'done' && existing.status !== 'done') {
            return {
              ...prev,
              timers: {
                ...prev.timers,
                [key]: { ...existing, status: 'done', startedAtMs: null },
              },
              activeKey: key,
            };
          }
          return prev.activeKey === key ? prev : { ...prev, activeKey: key };
        }
        return {
          timers: {
            ...prev.timers,
            [key]: {
              key,
              label: opts.label,
              totalSeconds: opts.totalSeconds,
              accumulatedSeconds: Math.max(0, opts.initialElapsedSeconds ?? 0),
              startedAtMs: null,
              status: opts.status ?? 'off',
              tabSection: opts.tabSection,
            },
          },
          activeKey: opts.status && opts.status !== 'off' ? key : prev.activeKey,
        };
      });
    },
    []
  );

  const updateTimerMeta = useCallback((key: string, patch: { label?: string; totalSeconds?: number }) => {
    setState((prev) => {
      const existing = prev.timers[key];
      if (!existing) return prev;
      const nextLabel = patch.label ?? existing.label;
      const nextTotal = patch.totalSeconds ?? existing.totalSeconds;
      if (nextLabel === existing.label && nextTotal === existing.totalSeconds) return prev;
      return {
        ...prev,
        timers: {
          ...prev.timers,
          [key]: {
            ...existing,
            label: nextLabel,
            totalSeconds: nextTotal,
          },
        },
      };
    });
  }, []);

  const getTimer = useCallback((key: string) => state.timers[key], [state.timers]);

  const getElapsedSeconds = useCallback(
    (key: string) => computeElapsed(state.timers[key], nowMs),
    [state.timers, nowMs]
  );

  const activeTimer: ActiveTimerInfo | null = useMemo(() => {
    // Prefer whichever timer is currently running, otherwise the activeKey if started
    const runningEntry = Object.values(state.timers).find((t) => t.status === 'running');
    const chosen =
      runningEntry ||
      (state.activeKey && state.timers[state.activeKey] && state.timers[state.activeKey].status !== 'off'
        ? state.timers[state.activeKey]
        : null);

    if (!chosen) return null;

    const elapsed = computeElapsed(chosen, nowMs);
    const remaining = Math.max(0, chosen.totalSeconds - elapsed);
    const isOvertime = elapsed > chosen.totalSeconds;

    return {
      key: chosen.key,
      label: chosen.label,
      remainingSeconds: isOvertime ? elapsed - chosen.totalSeconds : remaining,
      totalSeconds: chosen.totalSeconds,
      elapsedSeconds: elapsed,
      status: chosen.status,
      isOvertime,
      tabSection: chosen.tabSection,
      onToggle:
        chosen.status === 'done'
          ? undefined
          : () =>
              toggleTimer(chosen.key, {
                label: chosen.label,
                totalSeconds: chosen.totalSeconds,
                tabSection: chosen.tabSection,
              }),
    };
  }, [state.timers, state.activeKey, nowMs, toggleTimer]);

  return (
    <ActiveTimerContext.Provider
      value={{
        activeTimer,
        getTimer,
        getElapsedSeconds,
        startOrResumeTimer,
        pauseTimer,
        toggleTimer,
        resetTimer,
        finishTimer,
        clearTimer,
        seedTimerIfAbsent,
        updateTimerMeta,
      }}
    >
      {children}
    </ActiveTimerContext.Provider>
  );
};

export const useActiveTimer = () => useContext(ActiveTimerContext);
