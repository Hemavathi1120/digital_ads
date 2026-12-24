"use client";

import React, { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Check,
  Clock,
  Eye,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
} from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { ProjectStatus } from "@/types/domain";

interface ProjectTunnelProps {
  status: ProjectStatus;
  publicationStatus: "draft" | "published";
  progress: number;
  ownerName: string | null;
  artDirectorName: string | null;
  publishedAt: string | null;
  claimedAt: string | null;
  lastActivityAt: string;
}

interface HologramStageTheme {
  key: string;
  num: string;
  label: string;
  topColor: string;
  bowlColor: string;
  beamColor: string;
  textColor: string;
}

const STAGES: HologramStageTheme[] = [
  {
    key: "published",
    num: "01",
    label: "Published",
    topColor: "#22C58B",
    bowlColor: "#148F64",
    beamColor: "#34D399",
    textColor: "#0D9468",
  },
  {
    key: "claimed",
    num: "02",
    label: "Claimed",
    topColor: "#0FB5B0",
    bowlColor: "#0B827E",
    beamColor: "#2DD4BF",
    textColor: "#0F766E",
  },
  {
    key: "in_progress",
    num: "03",
    label: "In Progress",
    topColor: "#0A94C8",
    bowlColor: "#076991",
    beamColor: "#38BDF8",
    textColor: "#0369A1",
  },
  {
    key: "submitted",
    num: "04",
    label: "Under Review",
    topColor: "#1371C8",
    bowlColor: "#0D4E8E",
    beamColor: "#60A5FA",
    textColor: "#1D4ED8",
  },
  {
    key: "internally_approved",
    num: "05",
    label: "Approved",
    topColor: "#1D4ED8",
    bowlColor: "#15369B",
    beamColor: "#818CF8",
    textColor: "#1E40AF",
  },
  {
    key: "completed",
    num: "06",
    label: "Completed",
    topColor: "#4F46E5",
    bowlColor: "#312A9E",
    beamColor: "#A78BFA",
    textColor: "#4338CA",
  },
];

function StageIcon({ stageKey, className }: { stageKey: string; className?: string }) {
  switch (stageKey) {
    case "published":
      return <Rocket className={className} />;
    case "claimed":
      return <UserCheck className={className} />;
    case "in_progress":
      return <Sparkles className={className} />;
    case "submitted":
      return <Eye className={className} />;
    case "internally_approved":
      return <ShieldCheck className={className} />;
    case "completed":
      return <Trophy className={className} />;
    default:
      return <Check className={className} />;
  }
}

function resolveStageIndex(status: ProjectStatus, pub: "draft" | "published"): number {
  if (pub === "draft") return -1;
  switch (status) {
    case "available":
      return 0;
    case "claimed":
      return 1;
    case "in_progress":
    case "revision_required":
      return 2;
    case "submitted":
    case "art_director_review":
      return 3;
    case "internally_approved":
    case "sent_to_client":
    case "client_approved":
      return 4;
    case "completed":
      return 5;
    default:
      return 0;
  }
}

type KittenMood = "waiting" | "walking" | "running" | "celebrating";

function resolveKittenState(
  status: ProjectStatus,
  pub: "draft" | "published",
  activeIdx: number
): { mood: KittenMood; xPercent: number; caption: string } {
  if (pub === "draft" || activeIdx <= 0) {
    return { mood: "waiting", xPercent: 8.33, caption: "Waiting on Published circle..." };
  }
  if (activeIdx === 1) {
    return { mood: "walking", xPercent: 25, caption: "Trotting on Claimed circle!" };
  }
  if (activeIdx === 2) {
    return {
      mood: "running",
      xPercent: 41.67,
      caption: status === "revision_required" ? "Hustling on Revision circle!" : "Sprinting on Production circle!",
    };
  }
  if (activeIdx === 3) {
    return { mood: "waiting", xPercent: 58.33, caption: "Waiting on Review circle..." };
  }
  if (activeIdx === 4) {
    return { mood: "walking", xPercent: 75, caption: "Prancing on Approved circle!" };
  }
  return { mood: "celebrating", xPercent: 91.67, caption: "Purr-fect! Completed!" };
}

function CuteTunnelKitten({
  mood,
  xPercent,
  caption,
  isRevision,
}: {
  mood: KittenMood;
  xPercent: number;
  caption: string;
  isRevision: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const isSeated = mood === "waiting" || mood === "celebrating";
  const patrolClass = prefersReducedMotion
    ? ""
    : mood === "running"
    ? "dt-kitty-patrol-run"
    : mood === "walking"
    ? "dt-kitty-patrol-walk"
    : "";

  return (
    <motion.div
      aria-hidden
      initial={false}
      animate={{ left: `${xPercent}%` }}
      transition={{ type: "spring", stiffness: 105, damping: 18 }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="absolute bottom-[23px] z-30 hidden -translate-x-1/2 cursor-default select-none sm:block"
    >
      {/* Native 60fps SVG bone keyframes with exact viewBox pivots */}
      <style>{`
        @keyframes dtKittyPatrolWalk {
          0%   { transform: translateX(-7px) scaleX(1); }
          44%  { transform: translateX(7px) scaleX(1); }
          50%  { transform: translateX(7px) scaleX(-1); }
          94%  { transform: translateX(-7px) scaleX(-1); }
          100% { transform: translateX(-7px) scaleX(1); }
        }
        @keyframes dtKittyPatrolRun {
          0%   { transform: translateX(-11px) scaleX(1); }
          44%  { transform: translateX(11px) scaleX(1); }
          50%  { transform: translateX(11px) scaleX(-1); }
          94%  { transform: translateX(-11px) scaleX(-1); }
          100% { transform: translateX(-11px) scaleX(1); }
        }
        @keyframes dtKittySitSquish {
          0%, 100% { transform: translateY(0px) scaleX(1) scaleY(1); }
          50%      { transform: translateY(1.2px) scaleX(1.035) scaleY(0.96); }
        }
        @keyframes dtKittyCelebrateBounce {
          0%, 100% { transform: translateY(0px) scaleX(1.05) scaleY(0.94); }
          40%      { transform: translateY(-7px) scaleX(0.96) scaleY(1.05); }
          75%      { transform: translateY(-2px) scaleX(1.02) scaleY(0.98); }
        }
        @keyframes dtKittyWalkBob {
          0%, 50%, 100% { transform: translateY(0px) rotate(0deg); }
          25%           { transform: translateY(-2.4px) rotate(-1.5deg); }
          75%           { transform: translateY(-2.4px) rotate(1.5deg); }
        }
        @keyframes dtKittyGallopBody {
          0%, 100% { transform: translateY(1px) scaleX(1.08) scaleY(0.9) rotate(4deg); }
          32%      { transform: translateY(-7.5px) scaleX(1.03) scaleY(0.98) rotate(-8deg); }
          62%      { transform: translateY(-8.5px) scaleX(0.98) scaleY(1.02) rotate(-2deg); }
          84%      { transform: translateY(-1px) scaleX(1.05) scaleY(0.94) rotate(6deg); }
        }
        @keyframes dtKittyTailSway {
          0%, 100% { transform: rotate(-10deg); }
          50%      { transform: rotate(15deg); }
        }
        @keyframes dtKittyTailWagFast {
          0%, 100% { transform: rotate(-16deg); }
          50%      { transform: rotate(22deg); }
        }
        @keyframes dtKittyHeadLook {
          0%, 100% { transform: rotate(-14deg) translateY(0px); }
          45%      { transform: rotate(-6deg) translateY(-1px); }
          75%      { transform: rotate(-17deg) translateY(0.5px); }
        }
        @keyframes dtKittyHeadRun {
          0%, 100% { transform: rotate(3deg) translateY(0px); }
          50%      { transform: rotate(-4deg) translateY(-1.5px); }
        }
        @keyframes dtKittyPawBatA {
          0%, 100% { transform: rotate(4deg); }
          45%      { transform: rotate(-22deg); }
          70%      { transform: rotate(-8deg); }
        }
        @keyframes dtKittyPawBatB {
          0%, 100% { transform: rotate(-16deg); }
          50%      { transform: rotate(10deg); }
        }
        @keyframes dtKittyLegWalkA {
          0%, 100% { transform: rotate(-24deg) translateY(-1px); }
          50%      { transform: rotate(22deg) translateY(0px); }
        }
        @keyframes dtKittyLegWalkB {
          0%, 100% { transform: rotate(22deg) translateY(0px); }
          50%      { transform: rotate(-24deg) translateY(-1px); }
        }
        @keyframes dtKittyLegRunFront {
          0%, 100% { transform: rotate(26deg); }
          40%      { transform: rotate(-38deg); }
          75%      { transform: rotate(-14deg); }
        }
        @keyframes dtKittyLegRunBack {
          0%, 100% { transform: rotate(-30deg); }
          40%      { transform: rotate(40deg); }
          75%      { transform: rotate(12deg); }
        }
        @keyframes dtKittyEarTwitch {
          0%, 82%, 100% { transform: rotate(0deg); }
          88%           { transform: rotate(-12deg); }
          94%           { transform: rotate(4deg); }
        }
        @keyframes dtButterflyFlight {
          0%, 100% { transform: translate(0px, 0px) rotate(-6deg); }
          25%      { transform: translate(6px, -6px) rotate(8deg); }
          50%      { transform: translate(11px, -1px) rotate(12deg); }
          75%      { transform: translate(4px, -7px) rotate(-4deg); }
        }
        @keyframes dtButterflyChaseFlight {
          0%, 100% { transform: translate(0px, 0px) rotate(6deg); }
          50%      { transform: translate(6px, -6px) rotate(-8deg); }
        }
        @keyframes dtButterflyFlap {
          0%, 100% { transform: scaleX(1) scaleY(1); }
          50%      { transform: scaleX(0.32) scaleY(1.06); }
        }
        @keyframes dtSparkleRise {
          0%   { opacity: 0; transform: translateY(4px) scale(0.5); }
          35%  { opacity: 1; transform: translateY(-4px) scale(1.05); }
          100% { opacity: 0; transform: translateY(-14px) scale(0.7); }
        }
        @keyframes dtDustTrail {
          0%   { opacity: 0.9; transform: translateX(0px) scale(0.55); }
          100% { opacity: 0; transform: translateX(-18px) translateY(-3px) scale(1.25); }
        }

        .dt-kitty-patrol-walk { animation: dtKittyPatrolWalk 3.8s ease-in-out infinite; }
        .dt-kitty-patrol-run  { animation: dtKittyPatrolRun 2.2s linear infinite; }

        .dt-kitty-sit-body    { transform-box: view-box; transform-origin: 44px 74px; animation: dtKittySitSquish 2.1s ease-in-out infinite; }
        .dt-kitty-celeb-body  { transform-box: view-box; transform-origin: 44px 74px; animation: dtKittyCelebrateBounce 0.65s ease-in-out infinite; }
        .dt-kitty-walk-body   { transform-box: view-box; transform-origin: 44px 66px; animation: dtKittyWalkBob 0.56s ease-in-out infinite; }
        .dt-kitty-run-body    { transform-box: view-box; transform-origin: 44px 64px; animation: dtKittyGallopBody 0.42s ease-in-out infinite; }

        .dt-kitty-tail-soft   { transform-box: view-box; transform-origin: 24px 64px; animation: dtKittyTailSway 1.7s ease-in-out infinite; }
        .dt-kitty-tail-fast   { transform-box: view-box; transform-origin: 24px 62px; animation: dtKittyTailWagFast 0.45s ease-in-out infinite; }

        .dt-kitty-head-sit    { transform-box: view-box; transform-origin: 45px 46px; animation: dtKittyHeadLook 2.6s ease-in-out infinite; }
        .dt-kitty-head-walk   { transform-box: view-box; transform-origin: 54px 42px; animation: dtKittyHeadRun 0.56s ease-in-out infinite; }
        .dt-kitty-head-run    { transform-box: view-box; transform-origin: 56px 40px; animation: dtKittyHeadRun 0.42s ease-in-out infinite; }

        .dt-kitty-bat-a       { transform-box: view-box; transform-origin: 42px 52px; animation: dtKittyPawBatA 0.85s ease-in-out infinite; }
        .dt-kitty-bat-b       { transform-box: view-box; transform-origin: 54px 51px; animation: dtKittyPawBatB 0.85s ease-in-out infinite; }

        .dt-kitty-leg-walk-fl { transform-box: view-box; transform-origin: 55px 60px; animation: dtKittyLegWalkA 0.56s ease-in-out infinite; }
        .dt-kitty-leg-walk-fr { transform-box: view-box; transform-origin: 48px 60px; animation: dtKittyLegWalkB 0.56s ease-in-out infinite; }
        .dt-kitty-leg-walk-bl { transform-box: view-box; transform-origin: 34px 59px; animation: dtKittyLegWalkB 0.56s ease-in-out infinite; }
        .dt-kitty-leg-walk-br { transform-box: view-box; transform-origin: 28px 59px; animation: dtKittyLegWalkA 0.56s ease-in-out infinite; }

        .dt-kitty-leg-run-fl  { transform-box: view-box; transform-origin: 56px 59px; animation: dtKittyLegRunFront 0.42s ease-in-out infinite; }
        .dt-kitty-leg-run-fr  { transform-box: view-box; transform-origin: 50px 59px; animation: dtKittyLegRunFront 0.42s ease-in-out -0.09s infinite; }
        .dt-kitty-leg-run-bl  { transform-box: view-box; transform-origin: 32px 59px; animation: dtKittyLegRunBack 0.42s ease-in-out infinite; }
        .dt-kitty-leg-run-br  { transform-box: view-box; transform-origin: 26px 59px; animation: dtKittyLegRunBack 0.42s ease-in-out -0.09s infinite; }

        .dt-kitty-ear-l       { transform-box: view-box; transform-origin: 31px 28px; animation: dtKittyEarTwitch 3.4s ease-in-out infinite; }

        .dt-butterfly-idle    { transform-box: view-box; transform-origin: 72px 16px; animation: dtButterflyFlight 2.6s ease-in-out infinite; }
        .dt-butterfly-chase   { transform-box: view-box; transform-origin: 82px 22px; animation: dtButterflyChaseFlight 0.65s ease-in-out infinite; }
        .dt-butterfly-flap    { transform-box: view-box; transform-origin: 9px 7px; animation: dtButterflyFlap 0.2s ease-in-out infinite; }

        .dt-dust-1            { transform-box: view-box; animation: dtDustTrail 0.42s ease-out infinite; }
        .dt-dust-2            { transform-box: view-box; animation: dtDustTrail 0.42s ease-out -0.21s infinite; }
        .dt-sparkle-1         { transform-box: view-box; animation: dtSparkleRise 1.3s ease-out infinite; }
        .dt-sparkle-2         { transform-box: view-box; animation: dtSparkleRise 1.3s ease-out -0.65s infinite; }
      `}</style>

      {/* Cute stage-aware mini-hover caption */}
      <AnimatePresence>
        {hovered && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.92 }}
            className="pointer-events-none absolute bottom-full left-1/2 z-[60] mb-1 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#592CE5]/25 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-foreground shadow-md dark:border-white/15 dark:bg-[#171324]"
          >
            {caption}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Patrol & Direction-Flip Wrapper */}
      <div className={cn("relative flex items-end", patrolClass)}>
        {/* Detailed Cel-Shaded Chubby White & Silver-Gray Striped Kitten + Fluttering Butterfly */}
        <svg
          viewBox="0 0 96 84"
          className="h-[40px] w-[46px] overflow-visible drop-shadow-[0_3px_5px_rgba(30,25,48,0.22)]"
          fill="none"
        >
          {/* Dynamic Ground Shadow */}
          <ellipse
            cx="43"
            cy="79"
            rx={mood === "running" ? 17 : 18}
            ry="3.1"
            fill="rgba(30, 25, 48, 0.16)"
          />

          {/* Speed Dust Clouds when Running */}
          {!prefersReducedMotion && mood === "running" && (
            <g>
              <circle
                cx="16"
                cy="74"
                r="3.2"
                fill={isRevision ? "#FBBF24" : "#93C5FD"}
                fillOpacity="0.65"
                className="dt-dust-1"
              />
              <circle
                cx="12"
                cy="70"
                r="2.2"
                fill={isRevision ? "#FDE68A" : "#C4B5FD"}
                fillOpacity="0.7"
                className="dt-dust-2"
              />
              <path
                d="M 4 64 L 13 64 M 7 58 L 15 58"
                stroke={isRevision ? "#F59E0B" : "#8B5CF6"}
                strokeOpacity="0.5"
                strokeWidth="1.8"
                strokeLinecap="round"
                className="dt-dust-1"
              />
            </g>
          )}

          {/* Celebration Hearts & Sparkles */}
          {!prefersReducedMotion && mood === "celebrating" && (
            <g>
              <path
                d="M 18 28 C 18 26 15.5 25.5 15.5 27.5 C 15.5 29.5 18 31 18 31 C 18 31 20.5 29.5 20.5 27.5 C 20.5 25.5 18 26 18 28 Z"
                fill="#FB7185"
                className="dt-sparkle-1"
              />
              <path
                d="M 76 34 L 77.2 31 L 78.4 34 L 81.4 35.2 L 78.4 36.4 L 77.2 39.4 L 76 36.4 L 73 35.2 Z"
                fill="#FACC15"
                className="dt-sparkle-2"
              />
            </g>
          )}

          {/* Fluttering Yellow Butterfly (matches reference artwork) */}
          <g className={prefersReducedMotion ? "" : isSeated ? "dt-butterfly-idle" : "dt-butterfly-chase"}>
            <g transform={isSeated ? "translate(62 4)" : "translate(74 14)"}>
              {/* Antennae */}
              <path d="M 9.8 5.2 Q 11.5 2 13 2.5 M 8.8 5.2 Q 7.5 2 6 2.6" stroke="#27242A" strokeWidth="1" strokeLinecap="round" />
              <g className={prefersReducedMotion ? "" : "dt-butterfly-flap"}>
                {/* Upper Wings */}
                <ellipse cx="4.5" cy="5.5" rx="4.2" ry="2.8" transform="rotate(-24 4.5 5.5)" fill="#FACC15" stroke="#27242A" strokeWidth="1.35" />
                <ellipse cx="13.5" cy="5.5" rx="4.2" ry="2.8" transform="rotate(24 13.5 5.5)" fill="#FACC15" stroke="#27242A" strokeWidth="1.35" />
                {/* Lower Wings */}
                <ellipse cx="5" cy="10.2" rx="3.4" ry="2.3" transform="rotate(18 5 10.2)" fill="#FDE047" stroke="#27242A" strokeWidth="1.35" />
                <ellipse cx="13" cy="10.2" rx="3.4" ry="2.3" transform="rotate(-18 13 10.2)" fill="#FDE047" stroke="#27242A" strokeWidth="1.35" />
                {/* Cute Coral Wing Spots */}
                <circle cx="4" cy="5.4" r="1.05" fill="#FB7185" />
                <circle cx="14" cy="5.4" r="1.05" fill="#FB7185" />
                <circle cx="5" cy="10.2" r="0.8" fill="#FB7185" />
                <circle cx="13" cy="10.2" r="0.8" fill="#FB7185" />
              </g>
              {/* Plump Brown Butterfly Body */}
              <ellipse cx="9" cy="8" rx="1.6" ry="4.2" fill="#6B4F43" stroke="#27242A" strokeWidth="1.15" />
            </g>
          </g>

          {isSeated ? (
            /* EXACT REFERENCE POSE: Chubby Seated White Kitten Playing with Butterfly */
            <g
              className={
                prefersReducedMotion
                  ? ""
                  : mood === "celebrating"
                  ? "dt-kitty-celeb-body"
                  : "dt-kitty-sit-body"
              }
            >
              {/* Striped Silver-Gray Tail Swaying Behind */}
              <g className={prefersReducedMotion ? "" : mood === "celebrating" ? "dt-kitty-tail-fast" : "dt-kitty-tail-soft"}>
                <path
                  d="M 24 68 C 14 63 12 48 14.5 34 C 15.5 29 21 29.5 21.5 34.5 C 22.2 44 23.5 55 28 63 Z"
                  fill="#D5D4DC"
                  stroke="#27242A"
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path d="M 14.6 39.5 Q 18 41.2 21.3 39.8" stroke="#ACAAB8" strokeWidth="3.2" strokeLinecap="round" />
                <path d="M 14.6 47.5 Q 18.2 49 21.8 47.5" stroke="#ACAAB8" strokeWidth="3.2" strokeLinecap="round" />
                <path d="M 16.5 55.5 Q 20 57 23.6 55.2" stroke="#ACAAB8" strokeWidth="3.2" strokeLinecap="round" />
              </g>

              {/* Far Right Front Paw Reaching Up at Butterfly */}
              <g className={prefersReducedMotion ? "" : "dt-kitty-bat-b"}>
                <path
                  d="M 52 50 C 59 47 64 46 66 48.5 C 67.5 50.5 65 54 61 54 C 57 54 53 53.5 50 53"
                  fill="#FFFFFF"
                  stroke="#27242A"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <ellipse cx="63.2" cy="50.5" rx="1.2" ry="1.4" fill="#F7A8C8" />
                <path d="M 64.5 49.5 L 66 49.5 M 64.5 51.5 L 66 51.5" stroke="#27242A" strokeWidth="1.1" strokeLinecap="round" />
              </g>

              {/* Far Right Hind Paw Showing Toe Beans */}
              <ellipse cx="60" cy="70.5" rx="6.5" ry="5.8" fill="#FFFFFF" stroke="#27242A" strokeWidth="2.1" />
              <ellipse cx="61" cy="71.5" rx="1.9" ry="1.7" fill="#F7A8C8" />
              <circle cx="58.6" cy="68" r="0.9" fill="#F7A8C8" />
              <circle cx="61.2" cy="67.2" r="0.9" fill="#F7A8C8" />
              <circle cx="63.6" cy="68.2" r="0.9" fill="#F7A8C8" />

              {/* Plump Pear-Shaped Snow-White Belly/Torso */}
              <path
                d="M 22 65 C 21 51 28 41 42 42 C 53 43 60 53 59.5 66 C 59 74 49 77 37 77 C 27 77 22.5 72 22 65 Z"
                fill="#FFFFFF"
                stroke="#27242A"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {/* Soft Cel-Shade Underbelly Curve */}
              <path
                d="M 25 69 C 31 74.5 48 75.5 56.5 70 C 55 74.5 46 76.2 36 76 C 28 75.8 25.5 72.5 25 69 Z"
                fill="#E8E8EE"
              />

              {/* Foreground Left Arm Batting Across Belly Toward Butterfly */}
              <g className={prefersReducedMotion ? "" : "dt-kitty-bat-a"}>
                <path
                  d="M 38 50.5 C 46 50.5 54 53 58 56 C 59.5 57.5 58.2 61.5 54.5 61 C 49 60 42.5 57 37 56"
                  fill="#FFFFFF"
                  stroke="#27242A"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M 55.2 57 L 57.6 57.4 M 54.8 59 L 57 59.4" stroke="#27242A" strokeWidth="1.1" strokeLinecap="round" />
              </g>

              {/* Cute Curved Foreground Hind Foot w/ Pink Paw Pad & 3 Toe Beans */}
              <path
                d="M 35 66 C 36 60 43.5 59.5 46.5 63.5 C 49 67 48.5 74.5 43 76 C 37.5 77 34 71.5 35 66 Z"
                fill="#FFFFFF"
                stroke="#27242A"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <ellipse cx="42" cy="70.6" rx="2.3" ry="2" fill="#F7A8C8" />
              <circle cx="38.8" cy="66.2" r="1.05" fill="#F7A8C8" />
              <circle cx="41.8" cy="65.2" r="1.05" fill="#F7A8C8" />
              <circle cx="44.8" cy="66.4" r="1.05" fill="#F7A8C8" />

              {/* Expressive Tilted Head Looking Up at Butterfly */}
              <g className={prefersReducedMotion ? "" : "dt-kitty-head-sit"}>
                {/* Left Far Ear */}
                <g className={prefersReducedMotion ? "" : "dt-kitty-ear-l"}>
                  <path d="M 31 28 L 29.5 14 L 42 22.5 Z" fill="#D5D4DC" stroke="#27242A" strokeWidth="2.1" strokeLinejoin="round" />
                  <path d="M 32.5 25.5 L 31.8 18 L 38.5 22.5 Z" fill="#F7A8C8" fillOpacity="0.65" />
                </g>

                {/* Head Base */}
                <path
                  d="M 27 35 C 27 23.5 36.5 18.5 47.5 19.5 C 58 20.5 64 28 63 36.5 C 62 43.5 55.5 47.5 45.5 47.5 C 34 47.5 27 43 27 35 Z"
                  fill="#FFFFFF"
                  stroke="#27242A"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />

                {/* Silver-Gray Crown & Back Cheek Tabby Patch */}
                <path
                  d="M 28.2 35 C 28.2 25 35.5 20.3 45 20.4 C 41.5 26 40.5 34 41.2 46.2 C 32.5 45.5 28.2 41 28.2 35 Z"
                  fill="#D5D4DC"
                />
                {/* Cute Cheek Puff Jaw Contour */}
                <path
                  d="M 27 35 C 27 23.5 36.5 18.5 47.5 19.5 C 58 20.5 64 28 63 36.5 C 62 43.5 55.5 47.5 45.5 47.5 C 34 47.5 27 43 27 35 Z"
                  fill="none"
                  stroke="#27242A"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />

                {/* Gray Forehead Tabby Stripes */}
                <path d="M 38.5 21.5 L 40.5 26 M 43.5 20.5 L 44.5 25.5 M 48.5 21.2 L 48.2 25.5" stroke="#ACAAB8" strokeWidth="2.2" strokeLinecap="round" />

                {/* Foreground Right Ear w/ Fuzzy Inner Ear Flaps */}
                <path d="M 24 31.5 L 18 19.5 L 33 25 Z" fill="#D5D4DC" stroke="#27242A" strokeWidth="2.1" strokeLinejoin="round" />
                <path d="M 23.5 29.5 L 20.2 22.8 L 29.5 26 Z" fill="#E5E5ED" stroke="#27242A" strokeWidth="1.2" strokeLinejoin="round" />

                {/* Rosy Pink Cheeks */}
                <ellipse cx="42" cy="39.5" rx="3" ry="1.9" fill="#F7A8C8" fillOpacity="0.85" />
                <ellipse cx="58.5" cy="36.2" rx="2.7" ry="1.75" fill="#F7A8C8" fillOpacity="0.85" />

                {/* Joyful Thick ^ ^ Kawaii Eyes */}
                <path d="M 41.5 33.8 Q 44.5 29.2 47.8 33.2" stroke="#27242A" strokeWidth="2.5" strokeLinecap="round" fill="none" />
                <path d="M 52.8 31.5 Q 55.5 27.2 58.6 31.2" stroke="#27242A" strokeWidth="2.5" strokeLinecap="round" fill="none" />

                {/* Cute Button Nose + Dimpled Cheeks + Happy Pink Open Mouth */}
                <ellipse cx="51.2" cy="35.2" rx="1.6" ry="1.1" fill="#8C7A82" stroke="#27242A" strokeWidth="1" />
                <path d="M 47.6 36.2 Q 49.5 38.2 51.2 36.2 Q 52.8 38.2 54.6 36" stroke="#27242A" strokeWidth="1.6" strokeLinecap="round" fill="none" />
                <path d="M 49.6 37.3 Q 51.5 41.6 53.6 37.1 Z" fill="#5C232C" stroke="#27242A" strokeWidth="1.2" />
                <ellipse cx="51.6" cy="38.8" rx="1.2" ry="0.9" fill="#FB7185" />
              </g>
            </g>
          ) : (
            /* ANIMATED WALKING / GALLOPING CHUBBY WHITE KITTEN CHASING BUTTERFLY */
            <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-run-body" : "dt-kitty-walk-body"}>
              {/* Flowing Striped Silver-Gray Tail */}
              <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-tail-fast" : "dt-kitty-tail-soft"}>
                <path
                  d="M 24 58 C 12 55 8 44 10.5 33 C 11.5 28.5 17 29 17.5 34 C 18.2 42 20 50 26 54.5 Z"
                  fill="#D5D4DC"
                  stroke="#27242A"
                  strokeWidth="2.1"
                  strokeLinejoin="round"
                />
                <path d="M 10.5 37.5 Q 14 39 17.2 37.8" stroke="#ACAAB8" strokeWidth="3" strokeLinecap="round" />
                <path d="M 11.2 44.5 Q 14.8 46 18 44.5" stroke="#ACAAB8" strokeWidth="3" strokeLinecap="round" />
                <path d="M 14 51.2 Q 17.5 52.5 20.8 50.8" stroke="#ACAAB8" strokeWidth="3" strokeLinecap="round" />
              </g>

              {/* Far Back Leg */}
              <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-leg-run-br" : "dt-kitty-leg-walk-br"}>
                <path
                  d="M 24 56 C 22 63 21 69 24.5 72.5 C 27.5 74.5 31 72 30.5 67.5 L 30 57 Z"
                  fill="#E8E8EE"
                  stroke="#27242A"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </g>

              {/* Far Front Leg */}
              <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-leg-run-fr" : "dt-kitty-leg-walk-fr"}>
                <path
                  d="M 48 56 C 48.5 63 49 70 52 72.5 C 55 74 58 71.5 56.8 67 L 54.5 56 Z"
                  fill="#E8E8EE"
                  stroke="#27242A"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </g>

              {/* Plump Torso */}
              <path
                d="M 21 53 C 20.5 42.5 30 37.5 44 38.5 C 56 39.5 62 46.5 61 56 C 60 64 51 67 39 66.5 C 27 66 21.5 61 21 53 Z"
                fill="#FFFFFF"
                stroke="#27242A"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {/* Soft Underbelly Shade */}
              <path
                d="M 27 61 C 34 65 49 65.5 56 60.5 C 53.5 64 46 65.5 38 65.5 C 31.5 65.2 28.5 63.5 27 61 Z"
                fill="#E8E8EE"
              />

              {/* Near Back Hind Leg (curved thigh + white paw w/ pink pad when leaping) */}
              <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-leg-run-bl" : "dt-kitty-leg-walk-bl"}>
                <path
                  d="M 29 53 C 25 56.5 24 64.5 27 71.5 C 29 75.5 34.5 75.5 35.5 71.5 C 36 67 36.5 61 36 55"
                  fill="#FFFFFF"
                  stroke="#27242A"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {mood === "running" && (
                  <circle cx="30.5" cy="72" r="1.4" fill="#F7A8C8" />
                )}
              </g>

              {/* Near Front Paws */}
              <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-leg-run-fl" : "dt-kitty-leg-walk-fl"}>
                <path
                  d="M 52 54 C 52.5 61.5 54 69 57 72.5 C 59.5 75 64 73.5 63 69 C 62 64.5 59.5 58 58 53"
                  fill="#FFFFFF"
                  stroke="#27242A"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {mood === "running" && (
                  <circle cx="59.8" cy="71.2" r="1.35" fill="#F7A8C8" />
                )}
              </g>

              {/* Animated Expressive Head Looking Forward at Butterfly */}
              <g className={prefersReducedMotion ? "" : mood === "running" ? "dt-kitty-head-run" : "dt-kitty-head-walk"}>
                {/* Far Ear */}
                <path d="M 57 22 L 62 10 L 66 24 Z" fill="#D5D4DC" stroke="#27242A" strokeWidth="2.1" strokeLinejoin="round" />
                <path d="M 59 21 L 61.8 14 L 64.2 21.5 Z" fill="#F7A8C8" fillOpacity="0.65" />

                {/* Round Fluffy Head */}
                <path
                  d="M 38 34 C 38 22 46.5 17 57 17.5 C 67 18 72.5 25.5 71.5 34.5 C 70.5 42 63.5 46 54 46 C 44 46 38 41.5 38 34 Z"
                  fill="#FFFFFF"
                  stroke="#27242A"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />

                {/* Silver-Gray Crown Patch */}
                <path
                  d="M 39.2 34 C 39.2 23.5 46 18.5 55.5 18.6 C 52 24.5 51.2 32.5 51.8 44.8 C 43.2 44 39.2 39.8 39.2 34 Z"
                  fill="#D5D4DC"
                />
                <path
                  d="M 38 34 C 38 22 46.5 17 57 17.5 C 67 18 72.5 25.5 71.5 34.5 C 70.5 42 63.5 46 54 46 C 44 46 38 41.5 38 34 Z"
                  fill="none"
                  stroke="#27242A"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />

                {/* Gray Tabby Stripes */}
                <path d="M 49.5 19.5 L 51.2 24 M 54.2 18.5 L 55.2 23.5 M 59 19 L 58.6 23.5" stroke="#ACAAB8" strokeWidth="2.1" strokeLinecap="round" />

                {/* Near Ear */}
                <g className={prefersReducedMotion ? "" : "dt-kitty-ear-l"}>
                  <path d="M 36.5 28.5 L 33 15 L 46.5 21 Z" fill="#D5D4DC" stroke="#27242A" strokeWidth="2.1" strokeLinejoin="round" />
                  <path d="M 37.5 26 L 35.4 18.5 L 43.5 22 Z" fill="#E5E5ED" stroke="#27242A" strokeWidth="1.2" strokeLinejoin="round" />
                </g>

                {/* Rosy Cheeks */}
                <ellipse cx="52.5" cy="38" rx="2.7" ry="1.7" fill="#F7A8C8" fillOpacity="0.85" />
                <ellipse cx="67.5" cy="36.2" rx="2.4" ry="1.6" fill="#F7A8C8" fillOpacity="0.85" />

                {/* Sparkle Open Eyes when Running, Joyful ^ ^ Eyes when Trotting */}
                {mood === "running" ? (
                  <g>
                    <circle cx="55.5" cy="31.5" r="2.6" fill="#27242A" />
                    <circle cx="65.2" cy="30.8" r="2.6" fill="#27242A" />
                    <circle cx="56.3" cy="30.5" r="0.95" fill="#FFFFFF" />
                    <circle cx="66" cy="29.8" r="0.95" fill="#FFFFFF" />
                    <circle cx="54.7" cy="32.4" r="0.45" fill="#FFFFFF" />
                    <circle cx="64.4" cy="31.7" r="0.45" fill="#FFFFFF" />
                  </g>
                ) : (
                  <g stroke="#27242A" strokeWidth="2.4" strokeLinecap="round" fill="none">
                    <path d="M 52.8 32.5 Q 55.4 28.2 58.2 32.2" />
                    <path d="M 62.6 31.6 Q 65 27.6 67.6 31.4" />
                  </g>
                )}

                {/* Tiny Nose + Happy Mouth & Tongue */}
                <ellipse cx="61.2" cy="34.5" rx="1.45" ry="1" fill="#8C7A82" stroke="#27242A" strokeWidth="0.95" />
                <path d="M 57.8 35.6 Q 59.5 37.5 61.2 35.6 Q 62.8 37.5 64.5 35.4" stroke="#27242A" strokeWidth="1.5" strokeLinecap="round" fill="none" />
                <path d="M 59.8 36.6 Q 61.4 40.4 63.2 36.5 Z" fill="#FB7185" stroke="#27242A" strokeWidth="1.15" />
              </g>
            </g>
          )}
        </svg>
      </div>
    </motion.div>
  );
}

function HologramPuckSvg({
  stageKey,
  topColor,
  bowlColor,
  isReached,
  isActive,
}: {
  stageKey: string;
  topColor: string;
  bowlColor: string;
  isReached: boolean;
  isActive: boolean;
}) {
  const fillTop = isReached ? topColor : "#E2E8F0";
  const fillBowl = isReached ? bowlColor : "#CBD5E1";
  const iconStrokeClass = isReached
    ? "text-white"
    : "text-slate-500/80 dark:text-slate-600";

  return (
    <div className="relative flex h-[40px] w-[62px] items-center justify-center sm:w-[68px]">
      <svg
        viewBox="0 0 88 56"
        className="h-full w-full overflow-visible"
        aria-hidden
      >
        {/* Ground Soft Shadow */}
        <ellipse
          cx="44"
          cy="45"
          rx="32"
          ry="8.5"
          fill={isActive ? topColor : "#0F172A"}
          fillOpacity={isActive ? 0.22 : isReached ? 0.14 : 0.08}
        />

        {/* Curved 3D Hemisphere Bowl */}
        <path
          d="M 10 21 C 10 47, 78 47, 78 21 Z"
          fill={fillBowl}
        />

        {/* Subtle Left Specular Highlight on Bowl */}
        <path
          d="M 14 23 C 16 37, 27 42, 34 43 C 23 39, 17 33, 15 23 Z"
          fill="#FFFFFF"
          fillOpacity={isReached ? 0.18 : 0.35}
        />

        {/* Isometric Circular Top Face */}
        <ellipse
          cx="44"
          cy="21"
          rx="34"
          ry="15.5"
          fill={fillTop}
          stroke={isReached ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.85)"}
          strokeWidth="1.5"
        />

        {/* Inner Engraved White Ring */}
        <ellipse
          cx="44"
          cy="21"
          rx="27"
          ry="11.5"
          fill="none"
          stroke={isReached ? "rgba(255,255,255,0.62)" : "rgba(100,116,139,0.28)"}
          strokeWidth="1.35"
        />
      </svg>

      {/* Tilted Isometric Line-Art Icon Centered on Top Face */}
      <div
        style={{ transform: "perspective(180px) rotateX(48deg)" }}
        className="pointer-events-none absolute top-[5px] flex items-center justify-center"
      >
        <StageIcon
          stageKey={stageKey}
          className={cn("h-[17px] w-[17px] stroke-[2.2]", iconStrokeClass)}
        />
      </div>
    </div>
  );
}

export function ProjectTunnel({
  status,
  publicationStatus,
  progress,
  ownerName,
  artDirectorName,
  publishedAt,
  claimedAt,
  lastActivityAt,
}: ProjectTunnelProps) {
  const activeIdx = resolveStageIndex(status, publicationStatus);
  const isRevision = status === "revision_required";
  const clampedProgress = Math.min(100, Math.max(0, progress));
  const [hoveredStageKey, setHoveredStageKey] = useState<string | null>(null);
  const [hoveredProgress, setHoveredProgress] = useState(false);

  const activeStageLabel =
    publicationStatus === "draft"
      ? "Private Draft"
      : isRevision
      ? "Revision Required"
      : STAGES[Math.max(0, activeIdx)]?.label ?? "Published";

  const STAGE_DESCRIPTIONS: Record<string, string> = {
    published: "Brief published by Art Director and visible to studio.",
    claimed: ownerName
      ? `Exclusively claimed by ${ownerName}.`
      : "Awaiting team member claim.",
    in_progress: revisionActiveLabel(isRevision),
    submitted: "Deliverable submitted for Art Director review.",
    internally_approved: "Approved internally and ready for client delivery.",
    completed: "Final client approval recorded & engagement completed.",
  };

  const stageFillPercent = activeIdx <= 0 ? 0 : Math.min(100, (activeIdx / (STAGES.length - 1)) * 100);

  return (
    <div className="space-y-2">
      {isRevision && (
        <motion.div
          initial={{ opacity: 0, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-50/85 px-2.5 py-1 text-[11px] text-amber-950 dark:border-amber-600/40 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <RotateCcw className="h-3 w-3 shrink-0" />
          <span>
            <strong>Revision Loop Active:</strong> Returned from review back to Production.
          </span>
        </motion.div>
      )}

      {publicationStatus === "draft" ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
          Private <strong>Draft</strong> — publish so team members can claim and start work.
        </div>
      ) : (
        <div className="flex items-center gap-3.5">
          {/* Spacious 3D Isometric Hologram Bowls */}
          <div className="relative h-[112px] flex-1">
            {/* Clean Illuminated Floor Connector Thread Between Circle Centers */}
            <div className="pointer-events-none absolute left-[8.33%] right-[8.33%] bottom-[15px] h-[3px] rounded-full bg-slate-200/80 dark:bg-white/10">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${stageFillPercent}%` }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className={cn(
                  "h-full rounded-full shadow-[0_0_8px_rgba(89,44,229,0.28)]",
                  isRevision
                    ? "bg-gradient-to-r from-amber-500 to-amber-300"
                    : "bg-gradient-to-r from-[#22C58B] via-[#0A94C8] to-[#4F46E5]"
                )}
              />
            </div>

            {/* Stage-Aware Cute Animated Studio Kitten Along Track */}
            {(() => {
              const kitten = resolveKittenState(status, publicationStatus, activeIdx);
              return (
                <CuteTunnelKitten
                  mood={kitten.mood}
                  xPercent={kitten.xPercent}
                  caption={kitten.caption}
                  isRevision={isRevision}
                />
              );
            })()}

            <div className="relative z-10 grid h-full grid-cols-6 items-end pb-1">
              {STAGES.map((stage, idx) => {
                const done = idx < activeIdx || (idx === 5 && status === "completed");
                const active = idx === activeIdx && status !== "completed";
                const revisionActive = isRevision && idx === 2;
                const isReached = done || active || revisionActive;
                const isHovered = hoveredStageKey === stage.key;

                const topColor = revisionActive ? "#F59E0B" : stage.topColor;
                const bowlColor = revisionActive ? "#B45309" : stage.bowlColor;
                const beamColor = revisionActive ? "#FBBF24" : stage.beamColor;
                const textColor = revisionActive ? "#D97706" : stage.textColor;

                const timestamp =
                  idx === 0 && publishedAt
                    ? formatDateTime(publishedAt)
                    : idx === 1 && claimedAt
                    ? formatDateTime(claimedAt)
                    : active
                    ? formatDateTime(lastActivityAt)
                    : null;

                const stateLabel = revisionActive
                  ? "Revision Loop"
                  : done
                  ? "Completed"
                  : active
                  ? "Active Stage"
                  : "Pending";

                return (
                  <motion.div
                    key={stage.key}
                    onMouseEnter={() => setHoveredStageKey(stage.key)}
                    onMouseLeave={() =>
                      setHoveredStageKey((prev) => (prev === stage.key ? null : prev))
                    }
                    onFocus={() => setHoveredStageKey(stage.key)}
                    onBlur={() =>
                      setHoveredStageKey((prev) => (prev === stage.key ? null : prev))
                    }
                    tabIndex={0}
                    aria-label={`${stage.num} ${revisionActive ? "Revision Required" : stage.label} (${stateLabel})`}
                    whileHover={{ y: -3, scale: 1.05 }}
                    transition={{ type: "spring", stiffness: 360, damping: 22 }}
                    className={cn(
                      "group relative flex h-full cursor-default flex-col items-center justify-end outline-none",
                      isHovered && "z-50"
                    )}
                  >
                    {/* Hologram Light Beam Cone + Spacious Step Header */}
                    <div className="relative -mb-2.5 flex w-full max-w-[112px] flex-col items-center">
                      {/* Floating Projection Text Above Beam with Generous Breathing Gap */}
                      <div className="pointer-events-none mb-3 flex flex-col items-center text-center leading-none">
                        <span
                          style={{ color: isReached ? textColor : undefined }}
                          className={cn(
                            "font-heading text-[10.5px] font-extrabold tracking-tight tabular-nums",
                            !isReached && "text-slate-400 dark:text-white/35"
                          )}
                        >
                          {stage.num}
                        </span>
                        <span
                          className={cn(
                            "mt-1 max-w-[104px] truncate text-[9.5px] font-bold tracking-tight sm:text-[10.5px]",
                            isReached
                              ? "text-[#1E1930] dark:text-white"
                              : "text-muted-foreground/70"
                          )}
                        >
                          {revisionActive ? "Revision" : stage.label}
                        </span>
                      </div>

                      {/* Conical Translucent Projection Beam */}
                      <div
                        aria-hidden
                        style={{
                          clipPath: "polygon(6% 0%, 94% 0%, 58% 100%, 42% 100%)",
                          background: isReached
                            ? `linear-gradient(180deg, transparent 0%, ${beamColor}40 48%, ${beamColor}85 100%)`
                            : "linear-gradient(180deg, transparent 0%, rgba(148,163,184,0.12) 60%, rgba(148,163,184,0.28) 100%)",
                        }}
                        className={cn(
                          "h-[38px] w-[74px] transition-opacity duration-200",
                          active || revisionActive
                            ? "opacity-100"
                            : isReached
                            ? "opacity-80 group-hover:opacity-100"
                            : "opacity-45 group-hover:opacity-75"
                        )}
                      />
                    </div>

                    {/* 3D Isometric Hemisphere Bowl Base */}
                    <div className="relative">
                      {(active || revisionActive || (idx === 5 && status === "completed")) && (
                        <div
                          aria-hidden
                          style={{ backgroundColor: beamColor }}
                          className="pointer-events-none absolute inset-x-2 top-1 h-4 rounded-full opacity-55 blur-md animate-pulse"
                        />
                      )}
                      <HologramPuckSvg
                        stageKey={stage.key}
                        topColor={topColor}
                        bowlColor={bowlColor}
                        isReached={isReached}
                        isActive={active || revisionActive}
                      />
                    </div>

                    {/* Hover-Only Details Popover */}
                    <AnimatePresence>
                      {isHovered && (
                        <motion.div
                          initial={{ opacity: 0, y: 5, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 5, scale: 0.96 }}
                          transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                          className={cn(
                            "pointer-events-none absolute top-full z-[70] mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-3 text-left text-[11px] font-normal shadow-[0_20px_48px_-12px_rgba(21,18,31,0.3)] ring-1 ring-inset ring-white dark:border-[#EADFFF]/20 dark:bg-[#171324] dark:ring-white/10",
                            idx <= 1 ? "left-0" : idx >= 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
                            <span className="font-heading font-bold text-foreground">
                              {stage.num} · {revisionActive ? "Revision Required" : stage.label}
                            </span>
                            <span
                              style={
                                isReached
                                  ? { backgroundColor: `${beamColor}22`, color: textColor }
                                  : undefined
                              }
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[9.5px] font-semibold",
                                !isReached && "bg-muted text-muted-foreground"
                              )}
                            >
                              {stateLabel}
                            </span>
                          </div>

                          <p className="mt-1.5 leading-relaxed text-muted-foreground">
                            {STAGE_DESCRIPTIONS[stage.key]}
                          </p>

                          <div className="mt-2 space-y-1 border-t border-border/50 pt-1.5 text-[10.5px] text-muted-foreground">
                            {idx === 0 && artDirectorName && (
                              <p className="flex justify-between gap-2">
                                <span>Published by</span>
                                <strong className="font-medium text-foreground">{artDirectorName}</strong>
                              </p>
                            )}
                            {idx >= 1 && idx <= 4 && ownerName && (
                              <p className="flex justify-between gap-2">
                                <span>Responsible</span>
                                <strong className="font-medium text-foreground">{ownerName}</strong>
                              </p>
                            )}
                            <p className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                Timestamp
                              </span>
                              <span className="font-medium text-foreground">
                                {timestamp ?? "Awaiting stage"}
                              </span>
                            </p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
            </div>
          </div>

          {/* Right Percentage Pill (Hover for overall summary) */}
          <div
            className="relative z-40 shrink-0"
            onMouseEnter={() => setHoveredProgress(true)}
            onMouseLeave={() => setHoveredProgress(false)}
          >
            <span className="inline-flex cursor-default items-center rounded-full border border-[#3E346F]/15 bg-gradient-to-b from-[#FAF8FF] to-[#EFEAFF] px-2.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-[#2A1F5D] shadow-2xs dark:border-[#EADFFF]/20 dark:from-[#261E46] dark:to-[#1C1636] dark:text-[#EADFFF]">
              {clampedProgress}%
            </span>

            <AnimatePresence>
              {hoveredProgress && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute right-0 top-full z-[70] mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-3 text-[11px] shadow-[0_20px_48px_-12px_rgba(21,18,31,0.3)] ring-1 ring-inset ring-white dark:border-[#EADFFF]/20 dark:bg-[#171324] dark:ring-white/10"
                >
                  <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                    <span className="font-heading font-bold text-foreground">
                      {activeStageLabel}
                    </span>
                    <span className="rounded-full bg-[#592CE5]/12 px-2 py-0.5 font-mono text-[10px] font-bold text-[#3E346F] dark:bg-[#D5FA73]/15 dark:text-[#D5FA73]">
                      {clampedProgress}% Complete
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-muted-foreground">
                    {artDirectorName && (
                      <p className="flex justify-between gap-2">
                        <span>Art Director</span>
                        <strong className="font-medium text-foreground">{artDirectorName}</strong>
                      </p>
                    )}
                    <p className="flex justify-between gap-2">
                      <span>Owner</span>
                      <strong className="font-medium text-foreground">
                        {ownerName || "Unassigned"}
                      </strong>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span>Last Activity</span>
                      <span className="text-foreground">{formatDateTime(lastActivityAt)}</span>
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}

function revisionActiveLabel(isRevision: boolean): string {
  return isRevision
    ? "Revision requested — active updates underway by responsible team member."
    : "Creative production, assets, and prompt versions in progress.";
}
