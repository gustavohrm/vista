import { useSyncExternalStore } from "react";

const COARSE_POINTER_QUERY = "(pointer: coarse)";

function queryOf(): MediaQueryList | null {
  return typeof window === "undefined" || typeof window.matchMedia !== "function"
    ? null
    : window.matchMedia(COARSE_POINTER_QUERY);
}

function subscribe(onChange: () => void): () => void {
  const query = queryOf();
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

const isCoarse = () => queryOf()?.matches ?? false;

/**
 * Whether the main pointer is a finger, as on a touch screen, where the table moves rows and columns
 * from its menus rather than by dragging. False where `matchMedia` isn't available.
 */
export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribe, isCoarse, () => false);
}
