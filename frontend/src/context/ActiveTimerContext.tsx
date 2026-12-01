import React, { createContext, useContext, useState } from 'react';
import type { FocusState } from '@/components/ui/frosted-digital-clock';

export interface ActiveTimerInfo {
  label: string;
  remainingSeconds: number;
  totalSeconds: number;
  status: FocusState;
  isOvertime?: boolean;
  onToggle?: () => void;
}

interface ActiveTimerContextValue {
  activeTimer: ActiveTimerInfo | null;
  setActiveTimer: React.Dispatch<React.SetStateAction<ActiveTimerInfo | null>>;
}

const ActiveTimerContext = createContext<ActiveTimerContextValue>({
  activeTimer: null,
  setActiveTimer: () => {},
});

export const ActiveTimerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTimer, setActiveTimer] = useState<ActiveTimerInfo | null>(null);
  return (
    <ActiveTimerContext.Provider value={{ activeTimer, setActiveTimer }}>
      {children}
    </ActiveTimerContext.Provider>
  );
};

export const useActiveTimer = () => useContext(ActiveTimerContext);
