export type RoleKey = "sme" | "art_director" | "team_member" | "client";

export type DepartmentKey = "content_creator" | "web_developer" | "marketing";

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
  createdBy: string | null;
  isActive: boolean;
  assignedMemberIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  clientId: string;
  title: string;
  description: string;
  requirements: string;
  priority: ProjectPriority;
  status: ProjectStatus;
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

export interface TaskItem {
  id: string;
  projectId: string;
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
  deliverableId: string | null;
  authorId: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface ReviewItem {
  id: string;
  projectId: string;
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
  actorId: string | null;
  actorName: string;
  action: string;
  details: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface EnrichedProject extends Project {
  client: Client | null;
  owner: Profile | null;
  collaborators: Profile[];
  services: ServiceItem[];
}

export interface WorkspaceSnapshot {
  mode: "supabase" | "preview";
  currentUser: Profile;
  profiles: Profile[];
  invitations: ApprovedUserInvitation[];
  departments: Department[];
  services: ServiceItem[];
  clients: Client[];
  projects: EnrichedProject[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
}

export interface ProjectDetailSnapshot {
  project: EnrichedProject;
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
  sme: {
    label: "SME Administrator",
    portalPath: "/sme",
    description: "Central governance, user provisioning, forwarding & agency analytics",
  },
  art_director: {
    label: "Art Director",
    portalPath: "/art-director",
    description: "Client onboarding, project creation, ownership & creative QC",
  },
  team_member: {
    label: "Team Member",
    portalPath: "/team",
    description: "Project marketplace, claiming, creative production & submissions",
  },
  client: {
    label: "Client",
    portalPath: "/client",
    description: "Project overview, approved deliverables & final approvals",
  },
};

export const DEPARTMENT_META: Record<DepartmentKey, { label: string; shortLabel: string }> = {
  content_creator: { label: "Content Creator", shortLabel: "Content" },
  web_developer: { label: "Web Developer", shortLabel: "Web Dev" },
  marketing: { label: "Marketing", shortLabel: "Marketing" },
};

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; tone: "neutral" | "indigo" | "lime" | "amber" }
> = {
  available: { label: "Available", tone: "neutral" },
  claimed: { label: "Claimed", tone: "indigo" },
  in_progress: { label: "In Progress", tone: "indigo" },
  submitted: { label: "Submitted", tone: "indigo" },
  art_director_review: { label: "Art Director Review", tone: "indigo" },
  revision_required: { label: "Revision Required", tone: "amber" },
  internally_approved: { label: "Internally Approved", tone: "lime" },
  sent_to_client: { label: "Sent to Client", tone: "indigo" },
  client_approved: { label: "Client Approved", tone: "lime" },
  completed: { label: "Completed", tone: "lime" },
};

