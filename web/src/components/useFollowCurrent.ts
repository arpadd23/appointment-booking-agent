import { useLayoutEffect, useRef } from "react";

/**
 * Keeps the newest item of a scrolling pane in view: after each change of `key`, scrolls the pane
 * (never the page) so the last element marked `data-current` is visible.
 */
export function useFollowCurrent<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const pane = ref.current;
    if (!pane) return;
    const currents = pane.querySelectorAll<HTMLElement>("[data-current='true']");
    const target = currents[currents.length - 1];
    if (!target) {
      if (pane.scrollTop !== 0 && pane.querySelector("[data-item]") === null) pane.scrollTop = 0;
      return;
    }
    const paneBox = pane.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let delta = 0;
    if (box.bottom > paneBox.bottom) delta = box.bottom - paneBox.bottom + 16;
    if (box.top - delta < paneBox.top) delta = box.top - paneBox.top - 16;
    if (delta !== 0) pane.scrollTo({ top: pane.scrollTop + delta, behavior: reduce ? "auto" : "smooth" });
  }, [key]);
  return ref;
}
