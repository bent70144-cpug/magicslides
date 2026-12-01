'use client';

import { create } from 'zustand';
import { GenParams, Outline, StoredDoc } from '@/lib/types';

export type View = 'home' | 'studio' | 'editor' | 'library';

interface AppState {
  view: View;
  params: GenParams | null;
  outline: Outline | null;
  current: StoredDoc | null;
  dirty: boolean;
  setView: (v: View) => void;
  setParams: (p: GenParams | null) => void;
  setOutline: (o: Outline | null) => void;
  startGeneration: (p: GenParams) => void;
  openDocument: (d: StoredDoc) => void;
  updateContent: (content: unknown) => void;
  updateTitle: (title: string) => void;
  markSaved: () => void;
  reset: () => void;
}

export const useApp = create<AppState>((set) => ({
  view: 'home',
  params: null,
  outline: null,
  current: null,
  dirty: false,

  setView: (view) => set({ view }),
  setParams: (params) => set({ params }),
  setOutline: (outline) => set({ outline }),

  startGeneration: (params) =>
    set({ params, outline: null, current: null, view: 'studio', dirty: false }),

  openDocument: (current) => set({ current, view: 'editor', dirty: false, params: null, outline: null }),

  updateContent: (content) =>
    set((s) => (s.current ? { current: { ...s.current, content }, dirty: true } : {})),

  updateTitle: (title) =>
    set((s) => (s.current ? { current: { ...s.current, title }, dirty: true } : {})),

  markSaved: () => set({ dirty: false }),

  reset: () => set({ view: 'home', params: null, outline: null, current: null, dirty: false }),
}));
