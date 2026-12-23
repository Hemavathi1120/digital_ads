"use client";

import React, { useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { cn } from "@/lib/utils";

export const TILE_STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.03,
    },
  },
};

export const TILE_STAGGER_ITEM = {
  hidden: { opacity: 0, y: 16, scale: 0.97 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export const LIVING_SPRING = {
  type: "spring" as const,
  stiffness: 290,
  damping: 28,
  mass: 0.9,
};

interface VerticalTileProps {
  layoutId?: string;
  onClick?: () => void;
  className?: string;
  accent?: "indigo" | "lime" | "amber" | "neutral";
  topLeft?: React.ReactNode;
  topRight?: React.ReactNode;
  visual: React.ReactNode;
  footer: React.ReactNode;
  backgroundImage?: string | null;
  interactive?: boolean;
  ariaLabel?: string;
}

export function VerticalTile({
  layoutId,
  onClick,
  className,
  accent = "indigo",
  topLeft,
  topRight,
  visual,
  footer,
  backgroundImage,
  interactive = true,
  ariaLabel,
}: VerticalTileProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 220, damping: 24 });
  const rotateY = useSpring(rawRotateY, { stiffness: 220, damping: 24 });

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!interactive || reducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    rawRotateX.set(Number((-py * 6).toFixed(2)));
    rawRotateY.set(Number((px * 6).toFixed(2)));
  }

  function handleMouseLeave() {
    rawRotateX.set(0);
    rawRotateY.set(0);
  }

  const accentBorder =
    accent === "lime"
      ? "hover:border-[#D5FA73]/70 border-[#D5FA73]/40"
      : accent === "amber"
      ? "hover:border-amber-400/70 border-amber-400/40"
      : accent === "indigo"
      ? "hover:border-[#592CE5]/55 dark:hover:border-[#EADFFF]/40 border-border"
      : "hover:border-border/90 border-border";

  const accentGlow =
    accent === "lime"
      ? "from-[#D5FA73]/18 via-transparent to-transparent"
      : accent === "amber"
      ? "from-amber-400/15 via-transparent to-transparent"
      : "from-[#592CE5]/16 via-[#3E346F]/8 to-transparent dark:from-[#592CE5]/25 dark:via-[#3E346F]/14";

  return (
    <motion.div
      ref={cardRef}
      layoutId={layoutId}
      layout
      onClick={onClick}
      onKeyDown={(e) => {
        if (interactive && onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      tabIndex={interactive && onClick ? 0 : undefined}
      role={interactive && onClick ? "button" : undefined}
      aria-label={ariaLabel}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      whileHover={interactive && !reducedMotion ? { y: -4 } : undefined}
      whileTap={interactive && !reducedMotion ? { scale: 0.985 } : undefined}
      transition={LIVING_SPRING}
      style={
        interactive && !reducedMotion
          ? {
              transformPerspective: 900,
              rotateX,
              rotateY,
            }
          : undefined
      }
      className={cn(
        "group relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden rounded-[22px] border bg-surface/95 p-3.5 shadow-[0_10px_28px_-12px_rgba(21,18,31,0.1)] ring-1 ring-inset ring-white/50 backdrop-blur-2xl transition-all duration-300 select-none hover:shadow-[0_20px_42px_-14px_rgba(62,52,111,0.22)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#592CE5] dark:bg-[#141020]/95 dark:ring-white/8 dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.65)] dark:hover:shadow-[0_20px_44px_-12px_rgba(89,44,229,0.28)]",
        interactive && onClick && "cursor-pointer",
        accentBorder,
        className
      )}
    >
      {/* Top optical specular highlight */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-8 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent dark:via-white/20"
      />
      {/* Studio backdrop image fading smoothly into bottom typography zone */}
      {backgroundImage && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={backgroundImage}
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-52 transition-all duration-500 ease-out group-hover:scale-105 group-hover:opacity-68 dark:opacity-55 dark:group-hover:opacity-72"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/88 via-[38%] to-surface/10 dark:from-[#100D19] dark:via-[#120E1D]/76 dark:via-[40%] dark:to-[#100D19]/15"
          />
        </>
      )}

      {/* Subtle studio top spotlight */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 bg-gradient-to-b opacity-55 transition-opacity duration-300 group-hover:opacity-90",
          accentGlow
        )}
      />

      {/* Top corner indicator */}
      <div
        className={cn(
          "relative z-10 flex min-h-6 items-center",
          topLeft ? "justify-between gap-2" : "justify-end"
        )}
      >
        {topLeft}
        {topRight}
      </div>

      {/* Upper / Central Showcase */}
      <div className="relative z-10 flex flex-1 items-center justify-center py-1">
        {visual}
      </div>

      {/* Seamless Bottom Title & Minimal Metadata */}
      <div className="relative z-10 space-y-1.5 pt-2">
        {footer}
      </div>
    </motion.div>
  );
}

