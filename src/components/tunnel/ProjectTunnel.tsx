"use client";

import React, { useMemo, useState } from "react";
import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import {
  CheckCircle2,
  Clock,
  RotateCcw,
  Sparkles,
  UserCheck,
  ArrowUpRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatDate, formatRelativeTime } from "@/lib/utils";
import { Profile, ProjectDetailSnapshot, ProjectStatus } from "@/types/domain";

export type TunnelStageId =
  | "client"
  | "requirements"
  | "available"
  | "claimed"
  | "production"
  | "submission"
  | "art_director_review"
  | "sme_forwarding"
  | "client_approval"
  | "completed";

type StageVisualState = "completed" | "active" | "pending" | "revision";

interface TunnelStageData extends Record<string, unknown> {
  id: TunnelStageId;
  order: number;
  label: string;
  state: StageVisualState;
  responsible: string;
  timestamp: string;
  progressText: string;
  targetTab: string;
  isSelected: boolean;
}

const STAGE_INDEX_BY_STATUS: Record<ProjectStatus, number> = {
  available: 2,
  claimed: 3,
  in_progress: 4,
  submitted: 5,
  art_director_review: 6,
  revision_required: 4,
  internally_approved: 7,
  sent_to_client: 8,
  client_approved: 9,
  completed: 9,
};

function TunnelStageNode({ data }: NodeProps<Node<TunnelStageData>>) {
  const stateStyles =
    data.state === "completed"
      ? "border-[#b4df47] bg-[#D5FA73]/18 dark:bg-[#D5FA73]/12"
      : data.state === "active"
      ? "border-[#3E346F] bg-[#EADFFF]/65 ring-2 ring-[#3E346F]/25 dark:border-[#8e80f5] dark:bg-[#3E346F]/45 dark:ring-[#8e80f5]/30"
      : data.state === "revision"
      ? "border-amber-400 bg-amber-50/90 ring-2 ring-amber-400/25 dark:border-amber-500 dark:bg-amber-950/40"
      : "border-border bg-surface/90 opacity-80";

  return (
    <div
      className={cn(
        "w-[200px] rounded-xl border p-3 shadow-sm transition-all cursor-pointer",
        stateStyles,
        data.isSelected && "ring-2 ring-offset-1 ring-[#3E346F] dark:ring-[#D5FA73]"
      )}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-[#554985]" />
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-[#554985]" />
      <Handle
        id="rev-top"
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !bg-amber-500"
      />
      <Handle
        id="rev-bottom"
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !bg-amber-500"
      />

      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Stage {data.order}
        </span>
        {data.state === "completed" ? (
          <Badge variant="lime" className="px-1.5 py-0 text-[10px]">
            <CheckCircle2 className="h-2.5 w-2.5" /> Done
          </Badge>
        ) : data.state === "active" ? (
          <Badge variant="indigo" className="px-1.5 py-0 text-[10px]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#3E346F] dark:bg-[#D5FA73]" />
            Active
          </Badge>
        ) : data.state === "revision" ? (
          <Badge variant="amber" className="px-1.5 py-0 text-[10px]">
            <RotateCcw className="h-2.5 w-2.5" /> Revision
          </Badge>
        ) : (
          <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">
            <Clock className="h-2.5 w-2.5" /> Pending
          </Badge>
        )}
      </div>

      <p className="mt-1.5 font-display text-xs font-semibold text-foreground">{data.label}</p>
      <p className="mt-1 truncate text-[11px] text-muted-foreground">{data.responsible}</p>
      <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-1.5 text-[10px] text-muted-foreground">
        <span>{data.timestamp}</span>
        <span className="font-semibold text-foreground">{data.progressText}</span>
      </div>
    </div>
  );
}

const nodeTypes = { tunnelStage: TunnelStageNode };

interface ProjectTunnelProps {
  detail: ProjectDetailSnapshot;
  profiles: Profile[];
  isClientView?: boolean;
  onSelectTab?: (tab: string) => void;
}

export function ProjectTunnel({
  detail,
  profiles,
  isClientView = false,
  onSelectTab,
}: ProjectTunnelProps) {
  const { project, deliverables, reviews, approvals, tasks, assets, reports } = detail;
  const [selectedStage, setSelectedStage] = useState<TunnelStageId>("production");

  const activeIdx = STAGE_INDEX_BY_STATUS[project.status] ?? 2;
  const hasRevisionState = project.status === "revision_required";
  const hasRevisionHistory =
    hasRevisionState ||
    reviews.some((r) => r.decision === "revision_required") ||
    approvals.some((a) => a.decision === "revision_required");

  const clientRevision = approvals.some(
    (a) => a.stage === "client" && a.decision === "revision_required"
  );

  const nameForId = React.useCallback(
    (id: string | null | undefined, fallback = "Unassigned") =>
      profiles.find((p) => p.id === id)?.fullName ?? fallback,
    [profiles]
  );

  const stages = useMemo<TunnelStageData[]>(() => {
    const adApproval = approvals.find((a) => a.stage === "art_director" && a.decision === "approved");
    const smeForward = approvals.find((a) => a.stage === "sme_forward");
    const clientDecision = approvals.find((a) => a.stage === "client");
    const latestDeliverable = deliverables[0];
    const latestVersion = latestDeliverable?.versions[latestDeliverable.versions.length - 1];
    const latestReview = reviews[0];
    const creatorName = nameForId(project.createdBy, "Art Director");
    const ownerName = project.owner?.fullName ?? "Open Marketplace";

    const getState = (idx: number): StageVisualState => {
      if (project.status === "completed") return "completed";
      if (hasRevisionState && idx === 4) return "revision";
      if (hasRevisionState && idx === 6 && !clientRevision) return "revision";
      if (hasRevisionState && idx === 8 && clientRevision) return "revision";
      if (idx < activeIdx) return "completed";
      if (idx === activeIdx) return "active";
      return "pending";
    };

    const doneTasks = tasks.filter((t) => t.status === "done").length;

    return [
      {
        id: "client",
        order: 1,
        label: "Client",
        state: "completed",
        responsible: project.client?.businessName ?? "Client",
        timestamp: project.client ? formatRelativeTime(project.client.createdAt) : "—",
        progressText: "100%",
        targetTab: "overview",
        isSelected: selectedStage === "client",
      },
      {
        id: "requirements",
        order: 2,
        label: "Requirements",
        state: "completed",
        responsible: creatorName,
        timestamp: formatRelativeTime(project.createdAt),
        progressText: `${project.services.length} svc`,
        targetTab: "overview",
        isSelected: selectedStage === "requirements",
      },
      {
        id: "available",
        order: 3,
        label: "Available Project",
        state: getState(2),
        responsible: project.owner ? `Claimed by ${ownerName}` : "Open for Team",
        timestamp: formatRelativeTime(project.createdAt),
        progressText: project.owner ? "100%" : "Open",
        targetTab: "overview",
        isSelected: selectedStage === "available",
      },
      {
        id: "claimed",
        order: 4,
        label: "Claimed",
        state: getState(3),
        responsible: ownerName,
        timestamp: project.claimedAt ? formatRelativeTime(project.claimedAt) : "Pending",
        progressText: project.claimedAt ? "100%" : "0%",
        targetTab: "overview",
        isSelected: selectedStage === "claimed",
      },
      {
        id: "production",
        order: 5,
        label: "Production",
        state: getState(4),
        responsible: ownerName,
        timestamp: formatRelativeTime(project.lastActivityAt),
        progressText: tasks.length > 0 ? `${doneTasks}/${tasks.length} tasks` : `${project.progress}%`,
        targetTab: isClientView ? "overview" : "tasks",
        isSelected: selectedStage === "production",
      },
      {
        id: "submission",
        order: 6,
        label: "Submission",
        state: getState(5),
        responsible: latestVersion ? nameForId(latestVersion.submittedBy, ownerName) : ownerName,
        timestamp: latestVersion ? formatRelativeTime(latestVersion.createdAt) : "Pending",
        progressText: latestVersion ? `v${latestVersion.versionNumber}` : "0 ver",
        targetTab: "deliverables",
        isSelected: selectedStage === "submission",
      },
      {
        id: "art_director_review",
        order: 7,
        label: "Art Director Review",
        state: getState(6),
        responsible: latestReview ? nameForId(latestReview.reviewerId, "Art Director") : "Art Director",
        timestamp: latestReview ? formatRelativeTime(latestReview.createdAt) : "Awaiting",
        progressText: adApproval ? "Approved" : hasRevisionState ? "Changes" : "QC",
        targetTab: "deliverables",
        isSelected: selectedStage === "art_director_review",
      },
      {
        id: "sme_forwarding",
        order: 8,
        label: "SME Forwarding",
        state: getState(7),
        responsible: smeForward ? nameForId(smeForward.actorId, "SME Admin") : "SME Admin",
        timestamp: smeForward ? formatRelativeTime(smeForward.createdAt) : "Awaiting",
        progressText: smeForward ? "Forwarded" : "Queue",
        targetTab: "approvals",
        isSelected: selectedStage === "sme_forwarding",
      },
      {
        id: "client_approval",
        order: 9,
        label: "Client Approval",
        state: getState(8),
        responsible: project.client?.contactPerson ?? "Client",
        timestamp: clientDecision ? formatRelativeTime(clientDecision.createdAt) : "Pending",
        progressText:
          clientDecision?.decision === "approved"
            ? "Approved"
            : project.status === "sent_to_client"
            ? "Reviewing"
            : "Pending",
        targetTab: "approvals",
        isSelected: selectedStage === "client_approval",
      },
      {
        id: "completed",
        order: 10,
        label: "Completed",
        state: project.status === "completed" ? "completed" : "pending",
        responsible: project.client?.businessName ?? "Finalized",
        timestamp: project.status === "completed" ? formatRelativeTime(project.updatedAt) : "—",
        progressText: `${project.progress}%`,
        targetTab: "reports",
        isSelected: selectedStage === "completed",
      },
    ];
  }, [
    project,
    deliverables,
    reviews,
    approvals,
    tasks,
    activeIdx,
    hasRevisionState,
    clientRevision,
    selectedStage,
    isClientView,
    nameForId,
  ]);

  const nodes = useMemo<Node<TunnelStageData>[]>(() => {
    return stages.map((stage, i) => {
      const col = i < 5 ? i : i - 5;
      const row = i < 5 ? 0 : 1;
      return {
        id: stage.id,
        type: "tunnelStage",
        position: { x: col * 240, y: row * 170 },
        data: stage,
        draggable: false,
      };
    });
  }, [stages]);

  const edges = useMemo<Edge[]>(() => {
    const baseEdges: Edge[] = [];
    for (let i = 0; i < stages.length - 1; i++) {
      const from = stages[i];
      const to = stages[i + 1];
      const isActiveEdge = to.state === "active" || from.state === "active";
      const isCompletedEdge = from.state === "completed" && to.state === "completed";
      baseEdges.push({
        id: `e-${from.id}-${to.id}`,
        source: from.id,
        target: to.id,
        type: "smoothstep",
        animated: isActiveEdge,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: isCompletedEdge ? "#8cb322" : isActiveEdge ? "#3E346F" : "#94a3b8",
        },
        style: {
          stroke: isCompletedEdge ? "#9dc72b" : isActiveEdge ? "#554985" : "#cbd5e1",
          strokeWidth: isActiveEdge || isCompletedEdge ? 2.2 : 1.5,
        },
      });
    }

    if (hasRevisionHistory) {
      baseEdges.push({
        id: "e-revision-loop",
        source: clientRevision ? "client_approval" : "art_director_review",
        target: "production",
        sourceHandle: "rev-bottom",
        targetHandle: "rev-top",
        type: "smoothstep",
        animated: hasRevisionState,
        label: hasRevisionState ? "Revision Loop Active" : "Past Revision Loop",
        labelStyle: { fill: "#b45309", fontSize: 10, fontWeight: 600 },
        labelBgStyle: { fill: "#fef3c7", fillOpacity: 0.9 },
        markerEnd: { type: MarkerType.ArrowClosed, color: "#d97706" },
        style: {
          stroke: "#d97706",
          strokeWidth: 2,
          strokeDasharray: "5 4",
        },
      });
    }

    return baseEdges;
  }, [stages, hasRevisionHistory, hasRevisionState, clientRevision]);

  const activeDetails = stages.find((s) => s.id === selectedStage) ?? stages[0];

  return (
    <div className="space-y-4">
      {/* Desktop React Flow Graph */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-border bg-surface/80">
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="font-display text-xs font-semibold">
              Live Project Tunnel — Database-Synced Workflow Graph
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D5FA73] border border-[#9dc72b]" />
              Completed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#3E346F]" />
              Active
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Revision
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-muted border border-border" />
              Pending
            </span>
          </div>
        </div>
        <div className="h-[390px] w-full">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            nodesDraggable={false}
            nodesConnectable={false}
            onNodeClick={(_evt, node) => setSelectedStage(node.id as TunnelStageId)}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={18} size={1} color="rgba(85,73,133,0.14)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </div>

      {/* Mobile Vertical Timeline Alternative */}
      <div className="space-y-2 md:hidden">
        {stages.map((stage) => (
          <button
            key={stage.id}
            type="button"
            onClick={() => setSelectedStage(stage.id)}
            className={cn(
              "flex w-full items-center justify-between rounded-xl border p-3 text-left transition-colors",
              stage.state === "completed"
                ? "border-[#b4df47] bg-[#D5FA73]/15"
                : stage.state === "active"
                ? "border-[#3E346F] bg-[#EADFFF]/45 dark:bg-[#3E346F]/30"
                : stage.state === "revision"
                ? "border-amber-400 bg-amber-50 dark:bg-amber-950/35"
                : "border-border bg-surface"
            )}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                Stage {stage.order}
              </p>
              <p className="font-display text-sm font-semibold">{stage.label}</p>
              <p className="text-xs text-muted-foreground">
                {stage.responsible} · {stage.timestamp}
              </p>
            </div>
            <Badge
              variant={
                stage.state === "completed"
                  ? "lime"
                  : stage.state === "active"
                  ? "indigo"
                  : stage.state === "revision"
                  ? "amber"
                  : "neutral"
              }
            >
              {stage.progressText}
            </Badge>
          </button>
        ))}
      </div>

      {/* Selected Stage Contextual Inspector */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Stage {activeDetails.order} Inspector
              </span>
              <Badge
                variant={
                  activeDetails.state === "completed"
                    ? "lime"
                    : activeDetails.state === "active"
                    ? "indigo"
                    : activeDetails.state === "revision"
                    ? "amber"
                    : "neutral"
                }
              >
                {activeDetails.label}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Responsible: <strong className="text-foreground">{activeDetails.responsible}</strong> · Updated{" "}
              {activeDetails.timestamp}
            </p>
          </div>
          {onSelectTab && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onSelectTab(activeDetails.targetTab)}
            >
              Open {activeDetails.targetTab} tab
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>

        <div className="mt-3 text-xs text-foreground">
          {selectedStage === "client" && (
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <span className="text-muted-foreground">Business:</span>{" "}
                <strong>{project.client?.businessName}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Contact:</span>{" "}
                <strong>{project.client?.contactPerson}</strong>
              </div>
              <div>
                <span className="text-muted-foreground">Email:</span>{" "}
                <strong>{project.client?.email}</strong>
              </div>
            </div>
          )}

          {selectedStage === "requirements" && (
            <div className="space-y-2">
              <p className="leading-relaxed text-muted-foreground">{project.requirements}</p>
              <div className="flex flex-wrap gap-1.5">
                {project.services.map((s) => (
                  <Badge key={s.id} variant="indigo">
                    {s.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {(selectedStage === "available" || selectedStage === "claimed") && (
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-primary" />
                Owner: <strong>{project.owner?.fullName ?? "Awaiting team claim"}</strong>
              </span>
              <span>
                Claimed: <strong>{project.claimedAt ? formatDate(project.claimedAt) : "Not yet claimed"}</strong>
              </span>
              <span>
                Deadline: <strong>{formatDate(project.deadline)}</strong>
              </span>
            </div>
          )}

          {selectedStage === "production" && (
            <div className="space-y-1.5">
              <p>
                Overall Progress: <strong>{project.progress}%</strong> · Assets:{" "}
                <strong>{assets.length}</strong>
                {!isClientView && (
                  <>
                    {" "}
                    · Tasks Completed:{" "}
                    <strong>
                      {tasks.filter((t) => t.status === "done").length}/{tasks.length}
                    </strong>
                  </>
                )}
              </p>
              {project.blockingReason && (
                <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  Blocking / Revision Note: {project.blockingReason}
                </p>
              )}
            </div>
          )}

          {(selectedStage === "submission" || selectedStage === "art_director_review") && (
            <div className="space-y-2">
              <p>
                Deliverables submitted: <strong>{deliverables.length}</strong>
              </p>
              {!isClientView && reviews.length > 0 && (
                <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                  <p className="font-semibold">
                    Latest Review ({reviews[0].decision.replace("_", " ")})
                  </p>
                  <p className="mt-0.5 text-muted-foreground">{reviews[0].feedback}</p>
                </div>
              )}
            </div>
          )}

          {(selectedStage === "sme_forwarding" || selectedStage === "client_approval") && (
            <div className="space-y-1.5">
              {approvals.length === 0 ? (
                <p className="text-muted-foreground">No forwarding or approval records recorded yet.</p>
              ) : (
                approvals.slice(0, 2).map((a) => (
                  <div key={a.id} className="rounded-xl border border-border bg-muted/40 p-2.5">
                    <span className="font-semibold uppercase text-[10px] text-primary">
                      {a.stage.replace("_", " ")} · {a.decision}
                    </span>
                    <p className="mt-0.5 text-muted-foreground">{a.notes}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {selectedStage === "completed" && (
            <p className="text-muted-foreground">
              {project.status === "completed"
                ? `Project finalized by client approval. ${reports.length} report(s) linked.`
                : "Project completes automatically once authorized client approval is recorded."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

