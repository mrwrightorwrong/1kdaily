"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BrandLoader } from "./brand-loader";

/** Show only when a navigation is slow enough to be noticeable. */
const SHOW_AFTER_MS = 180;
const MIN_VISIBLE_MS = 350;

/**
 * Route-level brand scene for client navigations.
 *
 * Next keeps the previous page on screen until the route payload arrives, so a
 * slow navigation would otherwise look frozen. This overlay appears only after
 * a short delay (fast links never flash) and always clears on the new pathname.
 */
export function NavigationLoader() {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const showTimer = useRef<number | null>(null);
  const shownAt = useRef(0);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;

      const url = new URL(href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;

      if (showTimer.current) window.clearTimeout(showTimer.current);
      showTimer.current = window.setTimeout(() => {
        shownAt.current = Date.now();
        setVisible(true);
      }, SHOW_AFTER_MS);
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (showTimer.current) window.clearTimeout(showTimer.current);
    };
  }, []);

  useEffect(() => {
    if (showTimer.current) {
      window.clearTimeout(showTimer.current);
      showTimer.current = null;
    }
    if (!visible) return;

    const elapsed = Date.now() - shownAt.current;
    const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);
    const hide = window.setTimeout(() => setVisible(false), remaining);
    return () => window.clearTimeout(hide);
  }, [pathname, visible]);

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="navigation-loader"
          className="fixed inset-0 z-[95] grid place-items-center bg-canvas"
          initial={{ opacity: reduceMotion ? 1 : 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
        >
          <BrandLoader size="lg" message="Loading…" />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
