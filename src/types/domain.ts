export type RoleKey = "art_director" | "team_member";

export type DepartmentKey = "content_creator" | "web_developer" | "marketing";

export type ClientPublicationStatus = "draft" | "published";

export type ProjectStatus =
  | "available"
  | "claimed"
  | "in_progress"
  | "submitted"
  | "art_director_review"
  | "revision_required"
  | "internally_approved"
  | "sent_to_client"
  | "client_approved"
  | "completed";

export type WorkItemStatus = ProjectStatus;

export type ProjectPriority = "low" | "medium" | "high" | "urgent";

export type TaskStatus = "todo" | "in_progress" | "done";

export type AssetCategory =
  | "image"
  | "video"
  | "document"
  | "design"
  | "code_repo"
  | "preview_url"
  | "deployment"
  | "report";

export type DeliverableStatus =
  | "draft"
  | "submitted"
  | "revision_required"
  | "internally_approved"
  | "sent_to_client"
  | "client_approved";

export type InvitationStatus = "pending" | "accepted" | "revoked";

export interface Profile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  roleKey: RoleKey;
  departmentKey: DepartmentKey | null;
  departmentKeys: DepartmentKey[];
  isApproved: boolean;
  isActive: boolean;
  clientId?: string | null;
  invitedBy: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovedUserInvitation {
  id: string;
  email: string;
  fullName: string;
  roleKey: RoleKey;
  departmentKey: DepartmentKey | null;
  departmentKeys: DepartmentKey[];
  clientId: string | null;
  invitedBy: string | null;
  status: InvitationStatus;
  inviteToken: string;
  expiresAt: string;
  createdAt: string;
}

export interface Department {
  id: string;
  key: DepartmentKey;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: string;
}

export interface ServiceItem {
  id: string;
  departmentKey: DepartmentKey;
  name: string;
  description: string;
  isEnabled: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ClientFileRef {
  id: string;
  name: string;
  url: string;
  type: string;
  size?: number;
}

export interface Client {
  id: string;
  businessName: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  website: string | null;
  logoUrl: string | null;
  brandAssets: ClientFileRef[];
  referenceFiles: ClientFileRef[];
  requirements: string;
  additionalInstructions: string;
  deadline: string | null;
  priority: ProjectPriority;
  publicationStatus: ClientPublicationStatus;
  publishedAt: string | null;
  responsibleArtDirectorId: string | null;
  artDirectorClaimedAt: string | null;
  createdBy: string | null;
  isActive: boolean;
  assignedMemberIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDepartment {
  id: string;
  projectId: string;
  clientId: string;
  departmentKey: DepartmentKey;
  instructions: string;
  expectedDeliverables: string;
  deadline: string | null;
  serviceIds: string[];
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkItem {
  id: string;
  projectId: string;
  clientId: string;
  departmentKey: DepartmentKey;
  title: string;
  instructions: string;
  expectedDeliverables: string;
  serviceIds: string[];
  priority: ProjectPriority;
  deadline: string | null;
  status: WorkItemStatus;
  progress: number;
  ownerId: string | null;
  claimedAt: string | null;
  collaboratorIds: string[];
  blockingReason: string | null;
  isPublished: boolean;
  publishedAt: string | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnrichedWorkItem extends WorkItem {
  owner: Profile | null;
  collaborators: Profile[];
  services: ServiceItem[];
  clientName: string;
  projectTitle: string;
  responsibleArtDirector: Profile | null;
  clientBrief?: {
    contactPerson: string;
    website: string | null;
    logoUrl: string | null;
    requirements: string;
    additionalInstructions: string;
    brandAssets: ClientFileRef[];
    referenceFiles: ClientFileRef[];
  } | null;
}

export interface RepeatReusedContext {
  sourceCampaignTitle?: string;
  reuseRequirements?: boolean;
  reuseBrandAssets?: boolean;
  reuseReferenceFiles?: boolean;
  reusedPromptIds?: string[];
  reusedAssetIds?: string[];
  reusedReportIds?: string[];
  reusedFeedbackSummary?: string;
}

export interface Project {
  id: string;
  clientId: string;
  parentProjectId?: string | null;
  campaignNumber?: number;
  isRepeatCampaign?: boolean;
  reusedContext?: RepeatReusedContext | null;
  title: string;
  description: string;
  requirements: string;
  additionalInstructions: string;
  priority: ProjectPriority;
  status: ProjectStatus;
  publicationStatus: ClientPublicationStatus;
  publishedAt: string | null;
  workPublishedAt: string | null;
  responsibleArtDirectorId: string | null;
  artDirectorClaimedAt: string | null;
  progress: number;
  deadline: string | null;
  ownerId: string | null;
  claimedAt: string | null;
  createdBy: string | null;
  blockingReason: string | null;
  lastActivityAt: string;
  serviceIds: string[];
  collaboratorIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface RecommendedTeamMember {
  userId: string;
  fullName: string;
  email: string;
  departmentKey: DepartmentKey;
  priorClientCampaigns: number;
  completedDeliverables: number;
  activeWipCount: number;
  reason: string;
}

export interface TaskItem {
  id: string;
  projectId: string;
  workItemId?: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  assignedTo: string | null;
  dueDate: string | null;
  sortOrder: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssetItem {
  id: string;
  projectId: string;
  clientId: string;
  workItemId?: string | null;
  departmentKey?: DepartmentKey | null;
  title: string;
  category: AssetCategory;
  fileUrl: string | null;
  storagePath: string | null;
  externalUrl: string | null;
  toolName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  uploadedBy: string | null;
  isClientVisible: boolean;
  createdAt: string;
}

export interface PromptRecord {
  id: string;
  projectId: string;
  workItemId?: string | null;
  departmentKey?: DepartmentKey | null;
  title: string;
  promptText: string;
  aiTool: string;
  model: string;
  settings: Record<string, string | number | boolean>;
  outputSummary: string;
  outputUrl: string | null;
  version: number;
  createdBy: string | null;
  createdAt: string;
}

export interface DeliverableVersion {
  id: string;
  deliverableId: string;
  projectId: string;
  workItemId?: string | null;
  versionNumber: number;
  fileUrl: string | null;
  externalUrl: string | null;
  notes: string;
  submittedBy: string | null;
  createdAt: string;
}

export interface Deliverable {
  id: string;
  projectId: string;
  workItemId?: string | null;
  departmentKey?: DepartmentKey | null;
  title: string;
  description: string;
  currentVersionId: string | null;
  status: DeliverableStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  versions: DeliverableVersion[];
}

export interface CommentItem {
  id: string;
  projectId: string;
  workItemId?: string | null;
  deliverableId: string | null;
  authorId: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface ReviewItem {
  id: string;
  projectId: string;
  workItemId?: string | null;
  deliverableId: string | null;
  versionId: string | null;
  reviewerId: string;
  reviewerRole: RoleKey;
  decision: "approved" | "revision_required";
  feedback: string;
  createdAt: string;
}

export interface ApprovalRecord {
  id: string;
  projectId: string;
  workItemId?: string | null;
  deliverableId: string | null;
  versionId: string | null;
  stage: "art_director" | "sme_forward" | "client";
  actorId: string;
  decision: "approved" | "forwarded" | "revision_required";
  notes: string;
  createdAt: string;
}

export interface ReportItem {
  id: string;
  projectId: string;
  clientId: string;
  workItemId?: string | null;
  departmentKey?: DepartmentKey | null;
  title: string;
  platform: string;
  metrics: Record<string, string | number>;
  reportUrl: string | null;
  summary: string;
  createdBy: string | null;
  isClientVisible: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  projectId: string | null;
  workItemId?: string | null;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "approval" | "revision";
  isRead: boolean;
  link: string | null;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  projectId: string | null;
  clientId: string | null;
  workItemId?: string | null;
  departmentKey?: DepartmentKey | null;
  actorId: string | null;
  actorName: string;
  action: string;
  details: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface EnrichedClient extends Client {
  responsibleArtDirector: Profile | null;
}

export interface EnrichedProject extends Project {
  client: EnrichedClient | null;
  owner: Profile | null;
  ownerNameFallback?: string | null;
  responsibleArtDirector: Profile | null;
  collaborators: Profile[];
  services: ServiceItem[];
  departments: ProjectDepartment[];
  workItems: EnrichedWorkItem[];
}

export interface WorkspaceSnapshot {
  mode: "supabase" | "preview";
  currentUser: Profile;
  profiles: Profile[];
  invitations: ApprovedUserInvitation[];
  departments: Department[];
  services: ServiceItem[];
  clients: EnrichedClient[];
  projects: EnrichedProject[];
  workItems: EnrichedWorkItem[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
}

export interface ClientReviewDeliverable {
  id: string;
  title: string;
  description: string;
  status: DeliverableStatus;
  updatedAt: string;
  versionNumber: number;
  fileUrl: string | null;
  externalUrl: string | null;
  notes: string;
}

export interface ClientReviewBundle {
  projectId: string;
  projectTitle: string;
  businessName: string;
  brandLogoUrl: string | null;
  status: ProjectStatus;
  deliverables: ClientReviewDeliverable[];
  latestClientDecision?: {
    decision: "approved" | "revision_required";
    notes: string;
    createdAt: string;
  } | null;
}

export interface ProjectDetailSnapshot {
  project: EnrichedProject;
  clientApprovalUrl?: string | null;
  tasks: TaskItem[];
  assets: AssetItem[];
  prompts: PromptRecord[];
  deliverables: Deliverable[];
  comments: CommentItem[];
  reviews: ReviewItem[];
  approvals: ApprovalRecord[];
  reports: ReportItem[];
  activityLogs: ActivityLog[];
}

export const ROLE_META: Record<
  RoleKey,
  { label: string; portalPath: string; description: string }
> = {
  art_director: {
    label: "Art Director",
    portalPath: "/art-director",
    description: "Create & publish projects, manage team roles, review deliverables & mark completed",
  },
  team_member: {
    label: "Team Member",
    portalPath: "/team",
    description: "View published projects, take ownership, produce work & submit deliverables for review",
  },
};

export const DEPARTMENT_META: Record<
  DepartmentKey,
  { label: string; shortLabel: string; description: string }
> = {
  content_creator: {
    label: "Content Creator",
    shortLabel: "Content",
    description: "Graphic design, logo design, AI images, video, motion, copy & brand identity",
  },
  web_developer: {
    label: "Web Developer",
    shortLabel: "Web Dev",
    description: "Websites, apps, e-commerce, UI/UX, dashboards, CRM, chatbots & deployment",
  },
  marketing: {
    label: "Marketing",
    shortLabel: "Marketing",
    description: "Meta & Google ads, social media, WhatsApp/email, SEO & performance reporting",
  },
};

export const PREFERRED_TRACK_OPTIONS: Array<{ key: DepartmentKey; label: string }> = [
  { key: "content_creator", label: "Content Creator" },
  { key: "marketing", label: "Marketing" },
  { key: "web_developer", label: "Developer" },
];

export function getPreferredTrackLabel(key: DepartmentKey): string {
  return PREFERRED_TRACK_OPTIONS.find((opt) => opt.key === key)?.label ?? DEPARTMENT_META[key].label;
}

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; tone: "neutral" | "indigo" | "lime" | "amber" }
> = {
  available: { label: "Available", tone: "neutral" },
  claimed: { label: "Claimed", tone: "indigo" },
  in_progress: { label: "In Progress", tone: "indigo" },
  submitted: { label: "Under Review", tone: "indigo" },
  art_director_review: { label: "Under Review", tone: "indigo" },
  revision_required: { label: "Revision Required", tone: "amber" },
  internally_approved: { label: "Approved", tone: "lime" },
  sent_to_client: { label: "Approved", tone: "lime" },
  client_approved: { label: "Client Approved", tone: "lime" },
  completed: { label: "Completed", tone: "lime" },
};

export type CanvasNodeKind = "sticky" | "idea" | "text" | "frame" | "image";

export type CanvasWorkflowNodeRole =
  | "objective"
  | "idea"
  | "research"
  | "strategy"
  | "script"
  | "storyboard"
  | "image_prompt"
  | "video_prompt"
  | "voiceover"
  | "asset"
  | "task"
  | "tool_recommendation"
  | "review"
  | "approval"
  | "note";

export type CanvasNodeStatus = "draft" | "ready" | "in_progress" | "approved" | "done";

export interface CanvasNodeHistoryEntry {
  at: string;
  by: string;
  summary: string;
}

export type CanvasStrokeTool = "pen" | "highlighter" | "arrow" | "rect" | "circle";

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasBoardNode {
  id: string;
  kind: CanvasNodeKind;
  nodeRole?: CanvasWorkflowNodeRole;
  status?: CanvasNodeStatus;
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  text: string;
  color: string;
  tag?: string;
  imageUrl?: string;
  toolName?: string;
  recommendedRole?: string;
  sceneMeta?: {
    duration?: string;
    aspectRatio?: string;
    camera?: string;
  };
  isAiGenerated?: boolean;
  sourceNodeIds?: string[];
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  history?: CanvasNodeHistoryEntry[];
}

export interface CanvasEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  animated?: boolean;
  isAiGenerated?: boolean;
}

export interface CanvasVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  createdByName: string;
  summary: string;
  nodes: CanvasBoardNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
}

export interface CanvasOperationLog {
  id: string;
  at: string;
  by: string;
  source: "human" | "ai";
  action: string;
  summary: string;
}

export type AiCanvasOperationType =
  | "CREATE_NODE"
  | "UPDATE_NODE"
  | "DELETE_NODE"
  | "CONNECT_NODES"
  | "DISCONNECT_NODES"
  | "EXPAND_NODE"
  | "REGENERATE_NODE"
  | "CREATE_GROUP"
  | "AUTO_LAYOUT"
  | "CREATE_VERSION"
  | "ANALYZE_WORKFLOW";

export interface AiCanvasOperation {
  op: AiCanvasOperationType;
  tempId?: string;
  nodeId?: string;
  nodeRole?: CanvasWorkflowNodeRole;
  kind?: CanvasNodeKind;
  title?: string;
  text?: string;
  color?: string;
  tag?: string;
  toolName?: string;
  recommendedRole?: string;
  status?: CanvasNodeStatus;
  sceneMeta?: {
    duration?: string;
    aspectRatio?: string;
    camera?: string;
  };
  sourceId?: string;
  targetId?: string;
  edgeId?: string;
  label?: string;
  childIds?: string[];
  layoutDirection?: "horizontal" | "vertical";
  versionLabel?: string;
}

export interface AiProposedCanvasPlan {
  id: string;
  summary: string;
  layoutDirection?: "horizontal" | "vertical";
  operations: AiCanvasOperation[];
  hasDestructiveOps: boolean;
  missingInfoQuestions?: string[];
  recommendedTeamRoles?: Array<{
    roleLabel: string;
    suggestedMemberName?: string;
    reason: string;
  }>;
  appliedAt?: string | null;
  rejectedAt?: string | null;
}

export interface PersistedAgentMessage {
  id: string;
  role: "user" | "model";
  text: string;
  action?: PromptAgentAction;
  contextMode?: PromptAgentContextMode;
  targetTool?: string;
  attachmentNames?: string[];
  metadata?: PromptAgentResponseMeta;
  proposedPlan?: AiProposedCanvasPlan | null;
  error?: string;
  createdAt?: string;
}

export type PromptAgentAction =
  | "plan_workflow"
  | "generate_ideas"
  | "image_prompt"
  | "video_prompt"
  | "storyboard"
  | "website_prompt"
  | "campaign_strategy"
  | "improve_prompt"
  | "analyze_canvas"
  | "custom";

export type PromptAgentContextMode = "entire_canvas" | "selected_nodes";

export interface PromptAgentContextSummary {
  mode: PromptAgentContextMode;
  nodeCount: number;
  edgeCount?: number;
  strokeCount: number;
  connectionCount: number;
  analyzedImageCount: number;
  unavailableAttachmentCount: number;
  promptCount: number;
  briefIncluded: boolean;
}

export interface PromptAgentResponseMeta {
  suggestedTitle: string;
  suggestedTool: string;
  suggestedModel: string;
  referencedNodeIds: string[];
  contextSummary?: PromptAgentContextSummary;
}

export interface CanvasStroke {
  id: string;
  tool: CanvasStrokeTool;
  points: CanvasPoint[];
  color: string;
  width: number;
  createdByName?: string;
  createdAt?: string;
}

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface SavedConceptItem {
  id: string;
  title: string;
  summary: string;
  category: string;
  sourceNodeId?: string;
  nodes: CanvasBoardNode[];
  edges: CanvasEdge[];
  savedAt: string;
  savedByName: string;
}

export type CanvasCollaboratorPermission = "editor" | "viewer";

export interface CanvasCollaborator {
  id: string;
  email: string;
  name?: string;
  permission: CanvasCollaboratorPermission;
  token: string;
  invitedById: string;
  invitedByName: string;
  invitedAt: string;
}

export interface ProjectCanvasBoard {
  projectId: string;
  nodes: CanvasBoardNode[];
  edges?: CanvasEdge[];
  strokes: CanvasStroke[];
  viewport: CanvasViewport;
  versions?: CanvasVersionSnapshot[];
  operationLogs?: CanvasOperationLog[];
  aiConversation?: PersistedAgentMessage[];
  savedConcepts?: SavedConceptItem[];
  collaborators?: CanvasCollaborator[];
  activeVersionLabel?: string;
  updatedAt: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
}
