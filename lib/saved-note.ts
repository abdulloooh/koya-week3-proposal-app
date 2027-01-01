// lib/saved-note.ts — keeps a half-written note in this browser until it is sent, so a refusal,
// a refresh or a closed tab does not lose it. Nothing here reaches the server.
"use client";

import { useSyncExternalStore } from "react";

const CHANGED = "saved-note"; // tells this page that the note changed

function subscribe(update: () => void) {
  window.addEventListener(CHANGED, update);
  window.addEventListener("storage", update); // the same note changed in another tab
  return () => {
    window.removeEventListener(CHANGED, update);
    window.removeEventListener("storage", update);
  };
}

// The key includes the person, so two people sharing a browser do not get each other's note.
export function useSavedNote(userId: string, proposalId: string): [string, (note: string) => void] {
  const key = `note:${userId}:${proposalId}`;
  const note = useSyncExternalStore(subscribe, () => localStorage.getItem(key) ?? "", () => "");
  return [note, (value) => {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    window.dispatchEvent(new Event(CHANGED));
  }];
}
