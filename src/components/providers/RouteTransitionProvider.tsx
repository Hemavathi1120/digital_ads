"use client";

import React, { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, Variants } from "framer-motion";
import { LayoutRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AppShellHeader } from "@/components/layout/AppShellHeader";
import {
  classifyRouteTransition,
  clearRouteHintAfterCommit,
  EASE_CINEMATIC,
  getCurtainSeqSnapshot,
  getFreshRouteHint,
  getServerCurtainSeqSnapshot,
  notifyRouteHint,
  RouteTransitionSpec,
  subscribeCurtainSeq,
  triggerPortalCurtain,
  usePortalHeaderSnapshot,
} from "@/lib/navigation/routeTransitionStore";

function FrozenRoute({ children }: { children: React.ReactNode }) {
  const context = useContext(LayoutRouterContext);
  const [frozen] = useState(() => context);
  if (!frozen) return <>{children}</>;
  return (
    <LayoutRouterContext.Provider value={frozen}>
      {children}
    </LayoutRouterContext.Provider>
  );
}

const routeVariants: Variants = {
  initial: (spec: RouteTransitionSpec) => {
    switch (spec.kind) {
      case "project-open":
        return { opacity: 0, y: 28 };
      case "back":
        return { opacity: 0, x: -48 };
      case "dashboard":
        return { opacity: 0, scale: 0.974, y: 8 };
      case "curtain":
        return { opacity: 0, scale: 0.985, y: 12 };
      case "swipe-forward":
      default:
        return { opacity: 0, x: 52 };
    }
  },
  animate: (spec: RouteTransitionSpec) => ({
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    transition: {
      duration: spec.kind === "curtain" ? 0.44 : spec.kind === "project-open" ? 0.4 : 0.36,
      ease: EASE_CINEMATIC,
    },
  }),
  exit: (spec: RouteTransitionSpec) => {
    switch (spec.kind) {
      case "project-open":
        return {
          opacity: 0,
          y: -14,
          scale: 0.988,
          transition: { duration: 0.32, ease: EASE_CINEMATIC },
        };
      case "back":
        return {
          opacity: 0,
          x: 56,
          transition: { duration: 0.32, ease: EASE_CINEMATIC },
        };
      case "dashboard":
        return {
          opacity: 0,
          scale: 0.988,
          transition: { duration: 0.3, ease: EASE_CINEMATIC },
        };
      case "curtain":
        return {
          opacity: 0,
          scale: 0.99,
          transition: { duration: 0.34, ease: EASE_CINEMATIC },
        };
      case "swipe-forward":
      default:
        return {
          opacity: 0,
          x: -44,
          transition: { duration: 0.32, ease: EASE_CINEMATIC },
        };
    }
  },
};

const reducedMotionVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.16 } },
  exit: { opacity: 0, transition: { duration: 0.12 } },
};

function PortalCurtainVeil({ curtainKey }: { curtainKey: number }) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion || curtainKey <= 0) return null;

  return (
    <AnimatePresence>
      <motion.div
        key={`curtain-sweep-${curtainKey}`}
        aria-hidden
        initial={{ x: "-104%", opacity: 0.85 }}
        animate={{ x: "108%", opacity: [0.88, 0.92, 0] }}
        transition={{
          duration: 0.46,
          ease: EASE_CINEMATIC,
          times: [0, 0.42, 1],
        }}
        className="pointer-events-none fixed inset-0 z-30 will-change-transform"
        style={{
          background:
            "linear-gradient(108deg, transparent 0%, rgba(234,223,255,0.22) 18%, rgba(89,44,229,0.28) 46%, rgba(36,24,45,0.34) 68%, rgba(213,250,115,0.16) 86%, transparent 100%)",
          backdropFilter: "blur(6px)",
        }}
      />
    </AnimatePresence>
  );
}

export function RouteTransitionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const prefersReducedMotion = useReducedMotion();
  const portalHeader = usePortalHeaderSnapshot();
  const manualCurtainSeq = useSyncExternalStore(
    subscribeCurtainSeq,
    getCurtainSeqSnapshot,
    getServerCurtainSeqSnapshot
  );

  const [routeState, setRouteState] = useState<{
    pathname: string;
    prevPathname: string | null;
    spec: RouteTransitionSpec;
    routeCurtainKey: number;
  }>(() => ({
    pathname,
    prevPathname: null,
    spec: {
      kind: "dashboard",
      from: null,
      to: pathname,
      seq: 0,
    },
    routeCurtainKey: 0,
  }));

  if (pathname !== routeState.pathname) {
    const hint = getFreshRouteHint();
    const kind = classifyRouteTransition(routeState.pathname, pathname, hint);
    const nextSeq = routeState.spec.seq + 1;
    setRouteState({
      pathname,
      prevPathname: routeState.pathname,
      spec: {
        kind,
        from: routeState.pathname,
        to: pathname,
        projectId: hint?.projectId ?? null,
        seq: nextSeq,
      },
      routeCurtainKey:
        kind === "curtain" ? routeState.routeCurtainKey + 1 : routeState.routeCurtainKey,
    });
  }

  useEffect(() => {
    clearRouteHintAfterCommit();
  }, [pathname]);

  useEffect(() => {
    function handlePopState() {
      notifyRouteHint({ kind: "back" });
    }
    window.addEventListener("popstate", handlePopState, true);
    return () => {
      window.removeEventListener("popstate", handlePopState, true);
    };
  }, []);

  const activeCurtainKey = routeState.routeCurtainKey + manualCurtainSeq;

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      {/* Persistent Studio Ambient Canvas — stationary across portal page transitions */}
      {portalHeader && (
        <>
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 studio-dot-grid opacity-30 dark:opacity-20"
          />
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_12%_10%,rgba(89,44,229,0.09),transparent_42%),radial-gradient(circle_at_88%_88%,rgba(213,250,115,0.08),transparent_38%)] dark:bg-[radial-gradient(circle_at_12%_10%,rgba(89,44,229,0.22),transparent_46%),radial-gradient(circle_at_88%_88%,rgba(62,52,111,0.24),transparent_46%)]"
          />
          <AppShellHeader header={portalHeader} />
        </>
      )}

      <LayoutGroup id="datai2i-app-routes">
        <div className="relative flex flex-1 flex-col overflow-x-clip">
          <PortalCurtainVeil curtainKey={activeCurtainKey} />
          <AnimatePresence mode="popLayout" initial={false} custom={routeState.spec}>
            <motion.div
              key={pathname}
              custom={routeState.spec}
              variants={prefersReducedMotion ? reducedMotionVariants : routeVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex flex-1 flex-col will-change-[transform,opacity]"
            >
              <FrozenRoute>{children}</FrozenRoute>
            </motion.div>
          </AnimatePresence>
        </div>
      </LayoutGroup>
    </div>
  );
}

export function useRouteTransition() {
  return {
    notifyRouteHint,
    triggerPortalCurtain,
  };
}
