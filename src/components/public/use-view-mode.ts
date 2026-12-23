"use client";

import { useCallback, useSyncExternalStore } from "react";

export type ViewMode = "3d" | "2d";

const KEY = "view-mode";
const listeners = new Set<() => void>();
let choice: ViewMode | null | undefined;
let detected: ViewMode | undefined;
let failed = false;

function detect(): ViewMode {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "2d";
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && (memory <= 3 || navigator.hardwareConcurrency <= 4)) return "2d";
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "2d";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|software|basic render/i.test(renderer) ? "2d" : "3d";
}

function read(): ViewMode {
  if (failed) return "2d";
  if (choice === undefined) {
    try {
      const saved = localStorage.getItem(KEY);
      choice = saved === "2d" || saved === "3d" ? saved : null;
    } catch {
      choice = null;
    }
  }
  detected ??= detect();
  return choice ?? detected;
}

const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useViewMode() {
  const mode = useSyncExternalStore<ViewMode | null>(subscribe, read, () => null);
  const choose = useCallback((next: ViewMode) => {
    failed = false;
    choice = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private browsing may block storage; the choice still applies to this visit.
    }
    notify();
  }, []);
  const fail = useCallback(() => {
    failed = true;
    notify();
  }, []);
  return { mode, choose, fail };
}
