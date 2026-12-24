export const DELIVERABLE_FORMAT_PRESETS = [
  "Reels / Shorts (9:16)",
  "Widescreen Video (16:9)",
  "Square Post (1:1)",
  "Portrait Feed (4:5)",
  "Static / Carousel",
  "Landing Page / Web UI",
  "Ad Creatives Pack",
  "Brand Kit / Visuals",
] as const;

export interface StructuredClientRequirements {
  mainBrief: string;
  targetAudience: string;
  formats: string[];
  customFormat: string;
  brandTone: string;
  keyMessageCta: string;
  quantityDuration: string;
  avoidRestrictions: string;
}

export const EMPTY_STRUCTURED_REQUIREMENTS: StructuredClientRequirements = {
  mainBrief: "",
  targetAudience: "",
  formats: [],
  customFormat: "",
  brandTone: "",
  keyMessageCta: "",
  quantityDuration: "",
  avoidRestrictions: "",
};

const SECTION_HEADINGS: Array<{
  heading: string;
  key: keyof Omit<StructuredClientRequirements, "mainBrief" | "formats" | "customFormat">;
}> = [
  { heading: "Target Audience & Product Focus", key: "targetAudience" },
  { heading: "Brand Tone & Visual Style", key: "brandTone" },
  { heading: "Key Message & CTA", key: "keyMessageCta" },
  { heading: "Quantity & Duration", key: "quantityDuration" },
  { heading: "Avoid / Restrictions", key: "avoidRestrictions" },
];

const FORMATS_HEADING = "Deliverable Formats & Aspect Ratios";

const KNOWN_HEADINGS = new Set<string>([
  ...SECTION_HEADINGS.map((s) => s.heading.toLowerCase()),
  FORMATS_HEADING.toLowerCase(),
]);

export function parseClientRequirements(raw: string | null | undefined): StructuredClientRequirements {
  const source = (raw ?? "").replace(/\r\n/g, "\n").trim();
  if (!source) {
    return { ...EMPTY_STRUCTURED_REQUIREMENTS };
  }

  const lines = source.split("\n");
  const firstHeadingIdx = lines.findIndex((line) => {
    const m = line.match(/^###\s+(.+?)\s*$/);
    return Boolean(m && KNOWN_HEADINGS.has(m[1].toLowerCase()));
  });

  if (firstHeadingIdx === -1) {
    return {
      ...EMPTY_STRUCTURED_REQUIREMENTS,
      mainBrief: source,
    };
  }

  const result: StructuredClientRequirements = {
    ...EMPTY_STRUCTURED_REQUIREMENTS,
    mainBrief: lines.slice(0, firstHeadingIdx).join("\n").trim(),
  };

  let currentHeading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (!currentHeading) return;
    const value = buffer.join("\n").trim();
    const lower = currentHeading.toLowerCase();
    if (lower === FORMATS_HEADING.toLowerCase()) {
      const items = value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const presetSet = new Set<string>(DELIVERABLE_FORMAT_PRESETS);
      const presets: string[] = [];
      const custom: string[] = [];
      for (const item of items) {
        if (presetSet.has(item)) presets.push(item);
        else custom.push(item);
      }
      result.formats = presets;
      result.customFormat = custom.join(", ");
    } else {
      const match = SECTION_HEADINGS.find((s) => s.heading.toLowerCase() === lower);
      if (match) {
        result[match.key] = value;
      }
    }
    buffer = [];
  };

  for (let i = firstHeadingIdx; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^###\s+(.+?)\s*$/);
    if (m && KNOWN_HEADINGS.has(m[1].toLowerCase())) {
      flush();
      currentHeading = m[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();

  return result;
}

export function formatClientRequirements(data: StructuredClientRequirements): string {
  const parts: string[] = [];
  const brief = data.mainBrief.trim();
  if (brief) {
    parts.push(brief);
  }

  const audience = data.targetAudience.trim();
  if (audience) {
    parts.push(`### Target Audience & Product Focus\n${audience}`);
  }

  const combinedFormats = [
    ...data.formats,
    ...data.customFormat
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  if (combinedFormats.length > 0) {
    parts.push(`### ${FORMATS_HEADING}\n${combinedFormats.join(", ")}`);
  }

  if (data.brandTone.trim()) {
    parts.push(`### Brand Tone & Visual Style\n${data.brandTone.trim()}`);
  }
  if (data.keyMessageCta.trim()) {
    parts.push(`### Key Message & CTA\n${data.keyMessageCta.trim()}`);
  }
  if (data.quantityDuration.trim()) {
    parts.push(`### Quantity & Duration\n${data.quantityDuration.trim()}`);
  }
  if (data.avoidRestrictions.trim()) {
    parts.push(`### Avoid / Restrictions\n${data.avoidRestrictions.trim()}`);
  }

  return parts.join("\n\n");
}

export function getMissingEssentialRequirements(
  data: StructuredClientRequirements,
  deadline: string
): string[] {
  const missing: string[] = [];
  if (!data.mainBrief.trim()) missing.push("Core Deliverables Brief");
  if (!data.targetAudience.trim()) missing.push("Target Audience & Product Focus");
  if (data.formats.length === 0 && !data.customFormat.trim()) {
    missing.push("Deliverable Format / Aspect Ratio");
  }
  if (!deadline.trim()) missing.push("Target Deadline");
  return missing;
}
