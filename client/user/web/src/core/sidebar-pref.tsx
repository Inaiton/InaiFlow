"use client";

import { createContext, useCallback, useContext, useSyncExternalStore, type ReactNode } from "react";

const COOKIE = "inaiflow_sb";
const EVT = "inaiflow:sb";
const Initial = createContext(false);

/** Sidebar state lives in a cookie so the server renders the right state on first paint (no post-hydration flip). */
export function SidebarPrefProvider({ initial, children }: { initial: boolean; children: ReactNode }) {
  return <Initial.Provider value={initial}>{children}</Initial.Provider>;
}

const subscribe = (l: () => void) => {
  window.addEventListener(EVT, l);
  return () => window.removeEventListener(EVT, l);
};
const read = () => document.cookie.split("; ").some((c) => c === `${COOKIE}=1`);

export function useSidebarCollapsed(): [boolean, () => void] {
  const initial = useContext(Initial);
  const collapsed = useSyncExternalStore(subscribe, read, () => initial);
  const toggle = useCallback(() => {
    document.cookie = `${COOKIE}=${collapsed ? 0 : 1}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new Event(EVT));
  }, [collapsed]);
  return [collapsed, toggle];
}
