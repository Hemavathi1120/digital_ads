"use client";

import React from "react";
import { Check, Layers, MessageSquareQuote, Palette, ShieldAlert, Sparkles, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DELIVERABLE_FORMAT_PRESETS,
  StructuredClientRequirements,
} from "@/lib/brief-requirements";
import { cn } from "@/lib/utils";
import { ProjectPriority } from "@/types/domain";

interface ClientRequirementsFormFieldsProps {
  value: StructuredClientRequirements;
  onChange: (next: StructuredClientRequirements) => void;
  priority?: ProjectPriority;
  onPriorityChange?: (next: ProjectPriority) => void;
  deadline: string;
  onDeadlineChange: (next: string) => void;
  additionalInstructions: string;
  onAdditionalInstructionsChange: (next: string) => void;
  mainLabel?: string;
}

export function ClientRequirementsFormFields({
  value,
  onChange,
  priority,
  onPriorityChange,
  deadline,
  onDeadlineChange,
  additionalInstructions,
  onAdditionalInstructionsChange,
  mainLabel = "Core Deliverables & Requirements *",
}: ClientRequirementsFormFieldsProps) {
  function toggleFormat(format: string) {
    const exists = value.formats.includes(format);
    onChange({
      ...value,
      formats: exists
        ? value.formats.filter((item) => item !== format)
        : [...value.formats, format],
    });
  }

  return (
    <div className="space-y-4">
      {/* Essential / Very Important Required Details */}
      <div className="space-y-3 rounded-2xl border border-[#592CE5]/25 bg-surface/80 p-3.5 shadow-2xs dark:border-[#EADFFF]/20">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
          <div className="flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
            <span className="font-heading text-xs font-bold text-foreground">
              Essential Brief Details
            </span>
          </div>
          <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-300">
            Required *
          </span>
        </div>

        <div className={cn("grid grid-cols-1 gap-3", onPriorityChange ? "sm:grid-cols-2" : "")}>
          {onPriorityChange && priority && (
            <div>
              <label className="mb-1 block font-medium">Priority *</label>
              <Select
                value={priority}
                onChange={(e) => onPriorityChange(e.target.value as ProjectPriority)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </div>
          )}
          <div>
            <label className="mb-1 block font-medium">Target Deadline *</label>
            <Input
              type="date"
              value={deadline}
              onChange={(e) => onDeadlineChange(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium">{mainLabel}</label>
          <Textarea
            rows={3}
            value={value.mainBrief}
            onChange={(e) => onChange({ ...value, mainBrief: e.target.value })}
            placeholder="Describe exact deliverables, campaign scope, scenes, pages, and key objectives..."
          />
        </div>

        <div>
          <label className="mb-1 block font-medium">
            Target Audience &amp; Product / Offer Focus *
          </label>
          <Input
            value={value.targetAudience}
            onChange={(e) => onChange({ ...value, targetAudience: e.target.value })}
            placeholder="e.g. Urban homeowners aged 28–45 looking for luxury 3BHK villas with 0% downpayment"
          />
        </div>

        <div className="space-y-2">
          <label className="block font-medium">Deliverable Formats &amp; Aspect Ratios *</label>
          <div className="flex flex-wrap gap-1.5">
            {DELIVERABLE_FORMAT_PRESETS.map((fmt) => {
              const active = value.formats.includes(fmt);
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => toggleFormat(fmt)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "border-[#592CE5] bg-[#592CE5] text-white shadow-2xs"
                      : "border-border bg-muted/40 text-foreground hover:border-[#592CE5]/45 hover:bg-muted"
                  )}
                >
                  {active && <Check className="h-3 w-3" />}
                  <span>{fmt}</span>
                </button>
              );
            })}
          </div>
          <Input
            value={value.customFormat}
            onChange={(e) => onChange({ ...value, customFormat: e.target.value })}
            placeholder="Other format or dimensions (optional, e.g. 1920x1080 hero banner)"
          />
        </div>
      </div>

      {/* Helpful / Less Critical Optional Details */}
      <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/20 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-heading text-xs font-semibold text-foreground">
              Creative Context &amp; Notes
            </span>
          </div>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            Optional
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium text-foreground/90">
              Visual Style &amp; Brand Tone
            </label>
            <Input
              value={value.brandTone}
              onChange={(e) => onChange({ ...value, brandTone: e.target.value })}
              placeholder="e.g. Warm editorial luxury, high-contrast minimal"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-foreground/90">
              Quantity / Video Duration
            </label>
            <Input
              value={value.quantityDuration}
              onChange={(e) => onChange({ ...value, quantityDuration: e.target.value })}
              placeholder="e.g. 3 Reels (20–30s each) + 4 static ads"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium text-foreground/90">
            Key Message, Hook &amp; Call-to-Action
          </label>
          <Input
            value={value.keyMessageCta}
            onChange={(e) => onChange({ ...value, keyMessageCta: e.target.value })}
            placeholder="e.g. Headline hook + 'Book a private site visit today'"
          />
        </div>

        <div>
          <label className="mb-1 block font-medium text-foreground/90">
            Dos, Don&apos;ts &amp; Restrictions
          </label>
          <Input
            value={value.avoidRestrictions}
            onChange={(e) => onChange({ ...value, avoidRestrictions: e.target.value })}
            placeholder="e.g. Avoid stock neon effects, no unverified discount claims"
          />
        </div>

        <div>
          <label className="mb-1 block font-medium text-foreground/90">
            Additional Instructions
          </label>
          <Textarea
            rows={2}
            value={additionalInstructions}
            onChange={(e) => onAdditionalInstructionsChange(e.target.value)}
            placeholder="Any extra references, links, or workflow notes..."
          />
        </div>
      </div>
    </div>
  );
}

export function ClientRequirementsSummaryView({
  parsed,
  additionalInstructions,
}: {
  parsed: StructuredClientRequirements;
  additionalInstructions?: string | null;
}) {
  const allFormats = [
    ...parsed.formats,
    ...parsed.customFormat
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ];

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface/70 p-4">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#592CE5] dark:text-[#D5FA73]">
          Core Deliverables Brief
        </p>
        <p className="mt-1 whitespace-pre-wrap leading-relaxed text-foreground/90">
          {parsed.mainBrief || "—"}
        </p>
      </div>

      {parsed.targetAudience && (
        <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Target className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
            Target Audience &amp; Product Focus
          </p>
          <p className="mt-1 whitespace-pre-wrap text-foreground/85">{parsed.targetAudience}</p>
        </div>
      )}

      {allFormats.length > 0 && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <Layers className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
            Deliverable Formats &amp; Aspect Ratios
          </p>
          <div className="flex flex-wrap gap-1.5">
            {allFormats.map((fmt) => (
              <Badge key={fmt} variant="indigo">
                {fmt}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {(parsed.brandTone || parsed.quantityDuration || parsed.keyMessageCta || parsed.avoidRestrictions) && (
        <div className="grid grid-cols-1 gap-2.5 border-t border-border/60 pt-3 sm:grid-cols-2">
          {parsed.brandTone && (
            <div className="rounded-xl border border-border/60 bg-background/60 p-2.5">
              <p className="flex items-center gap-1 text-[10.5px] font-semibold text-muted-foreground">
                <Palette className="h-3 w-3" />
                Visual Style &amp; Tone
              </p>
              <p className="mt-0.5 text-foreground">{parsed.brandTone}</p>
            </div>
          )}
          {parsed.quantityDuration && (
            <div className="rounded-xl border border-border/60 bg-background/60 p-2.5">
              <p className="flex items-center gap-1 text-[10.5px] font-semibold text-muted-foreground">
                <Layers className="h-3 w-3" />
                Quantity / Duration
              </p>
              <p className="mt-0.5 text-foreground">{parsed.quantityDuration}</p>
            </div>
          )}
          {parsed.keyMessageCta && (
            <div className="rounded-xl border border-border/60 bg-background/60 p-2.5 sm:col-span-2">
              <p className="flex items-center gap-1 text-[10.5px] font-semibold text-muted-foreground">
                <MessageSquareQuote className="h-3 w-3" />
                Key Message &amp; CTA
              </p>
              <p className="mt-0.5 text-foreground">{parsed.keyMessageCta}</p>
            </div>
          )}
          {parsed.avoidRestrictions && (
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-2.5 sm:col-span-2">
              <p className="flex items-center gap-1 text-[10.5px] font-semibold text-rose-600 dark:text-rose-300">
                <ShieldAlert className="h-3 w-3" />
                Dos, Don&apos;ts &amp; Restrictions
              </p>
              <p className="mt-0.5 text-foreground/90">{parsed.avoidRestrictions}</p>
            </div>
          )}
        </div>
      )}

      {additionalInstructions && (
        <div className="border-t border-border/60 pt-3">
          <p className="font-semibold text-foreground">Additional Instructions</p>
          <p className="mt-1 whitespace-pre-wrap text-muted-foreground">
            {additionalInstructions}
          </p>
        </div>
      )}
    </div>
  );
}
