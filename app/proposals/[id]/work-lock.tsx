// app/proposals/[id]/work-lock.tsx — lets the parts of the proposal page know when one of them is
// busy. Every save changes the revision, so submitting while a section is still open or saving would
// either be refused or leave typed text behind.
"use client";

import { createContext, use, useEffect, useId, useState, type ReactNode } from "react";

const Lock = createContext<{ holder: string | null; setHolder: (change: (now: string | null) => string | null) => void }>({ holder: null, setHolder: () => {} });

export function WorkLock({ children }: { children: ReactNode }) {
  const [holder, setHolder] = useState<string | null>(null);
  return <Lock value={{ holder, setHolder }}>{children}</Lock>;
}

// Pass true while this part is working. Returns true while a different part is.
export function useWorkLock(working: boolean): boolean {
  const id = useId();
  const { holder, setHolder } = use(Lock);
  useEffect(() => {
    if (!working) return;
    setHolder((now) => now ?? id);
    return () => setHolder((now) => (now === id ? null : now)); // free it when done
  }, [working, id, setHolder]);
  return holder !== null && holder !== id;
}
