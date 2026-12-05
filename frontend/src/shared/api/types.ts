import type {
  ClassCode,
  CropCode,
  DiagnosisDetail,
  DiagnosisResult,
  DiagnosisStatus,
  ModelMetadata,
  PolicySnapshot,
  RecommendationSnapshot,
} from '../../types/diagnosis';

export type {
  ClassCode,
  CropCode,
  DiagnosisDetail,
  DiagnosisResult,
  DiagnosisStatus,
  ModelMetadata,
  PolicySnapshot,
  RecommendationSnapshot,
};

export type UserRole = 'USER' | 'ADMIN';
export type UserStatus = 'ACTIVE' | 'BLOCKED' | 'DELETED';
export type AuthProviderKind = 'LOCAL' | 'GOOGLE' | 'BOTH';

export interface ErrorFieldDetail {
  field: string;
  code: string;
}

export interface ErrorEnvelope {
  code: string;
  message: string;
  correlation_id?: string;
  details?: ErrorFieldDetail[];
}

export interface SessionResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  csrf_token: string;
}

export interface ProfileResponse {
  id: string;
  email: string;
  email_verified?: boolean;
  auth_provider?: AuthProviderKind;
  has_password?: boolean;
  display_name: string;
  phone_number?: string | null;
  phone_verified?: boolean;
  role: UserRole;
  created_at: string;
}

export interface AuthProvidersResponse {
  google_enabled: boolean;
  google_client_id: string | null;
}

export interface GoogleLoginPayload {
  credential: string;
}

export interface MessageResponse {
  message: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  display_name: string;
  phone_number?: string | null;
}

export interface ProfilePatchPayload {
  display_name?: string;
  phone_number?: string | null;
}

export interface PasswordChangePayload {
  current_password: string;
  new_password: string;
}

export interface AccountDeletePayload {
  current_password?: string | null;
  confirmation: 'ELIMINAR';
}

export interface PasswordRecoveryPayload {
  email: string;
}

export interface VerifyEmailPayload {
  token: string;
}

export interface ResendVerificationPayload {
  email: string;
}

export interface PasswordRecoveryConfirmPayload {
  token: string;
  new_password: string;
}

export interface DiagnosisAccepted {
  id: string;
  status: DiagnosisStatus;
  created_at: string;
}

export interface CropItem {
  code: CropCode;
  name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CropsListResponse {
  items: CropItem[];
}

export interface CatalogRecommendationItem {
  id: string;
  problem_code: ClassCode;
  version: number;
  title: string;
  summary: string;
  cultural_practices: string | string[];
  biological_control: string | string[];
  preventive_measures: string | string[];
  source_refs: string[];
  review_reference: string;
  reviewed_by: string;
  reviewed_at: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminProblemItem {
  code: ClassCode;
  crop_code: CropCode;
  name: string;
  problem_type: 'HEALTHY' | 'DISEASE';
  model_supported: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminCropCreatePayload {
  code: CropCode;
  name: string;
  active: boolean;
}

export interface AdminCropPatchPayload {
  name?: string;
  active?: boolean;
}

export interface AdminProblemCreatePayload {
  code: ClassCode;
  crop_code: CropCode;
  name: string;
  problem_type: 'HEALTHY' | 'DISEASE';
  active: boolean;
}

export interface AdminProblemPatchPayload {
  name?: string;
  active?: boolean;
}

export interface AdminRecommendationCreatePayload {
  problem_code: ClassCode;
  title: string;
  summary: string;
  cultural_practices: string[];
  biological_control: string[];
  preventive_measures: string[];
  source_refs: string[];
  review_reference: string;
  reviewed_by: string;
  reviewed_at: string;
  active: boolean;
}

export interface AdminRecommendationPatchPayload {
  active: boolean;
}

export interface CatalogRecommendationsResponse {
  items: CatalogRecommendationItem[];
}

export interface DiagnosisFeedbackPayload {
  useful: boolean;
  comment?: string | null;
}

export interface DiagnosisFeedbackResponse {
  diagnosis_id: string;
  useful: boolean;
  comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface DiagnosisSummary {
  id: string;
  status: DiagnosisStatus;
  crop_code?: CropCode | null;
  class_code?: ClassCode | null;
  confidence?: number | null;
  reason_code?: string | null;
  created_at: string;
}

export interface CursorPage<T> {
  items: T[];
  next_cursor: string | null;
}

export interface NotificationItem {
  id: string;
  diagnosis_id: string;
  final_status: 'COMPLETADO' | 'NO_CONCLUYENTE' | 'FALLIDO';
  created_at: string;
  read_at: string | null;
}

export interface NotificationUnreadCount {
  unread_count: number;
}

export interface NotificationPreferences {
  email_enabled: boolean;
}

export interface AdminUserItem {
  id: string;
  email: string;
  display_name: string;
  phone_number?: string | null;
  phone_verified?: boolean;
  role: UserRole;
  status: UserStatus;
  created_at: string;
}

export interface AdminUsersStats {
  total: number;
  active: number;
  blocked: number;
  admins: number;
  users: number;
}

export interface AdminMetricsDailyPoint {
  date: string;
  total: number;
  completed: number;
  inconclusive: number;
  failed: number;
}

export interface AdminMetricsSummary {
  from_utc: string;
  to_utc: string;
  total: number;
  by_status: Record<DiagnosisStatus, number>;
  by_inconclusive_reason: Record<string, number>;
  average_confidence: number | null;
  daily_series: AdminMetricsDailyPoint[];
}

export interface AdminDiagnosisItem {
  id: string;
  owner_id: string;
  status: DiagnosisStatus;
  reason_code: string | null;
  created_at: string;
  updated_at: string;
}

export interface IdentityAuditEntry {
  id: string;
  action: string;
  actor_id: string | null;
  target_id: string | null;
  correlation_id: string | null;
  legacy: boolean;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface DiagnosisAuditEntry {
  id: string;
  actor_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  correlation_id: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface AdminHistoricalModelVersion {
  model_id: string;
  model_version: string;
  dataset_version: string;
  diagnoses_count: number;
  last_used_at: string;
}

export interface AdminPolicySummary {
  id: string;
  policy_version: string;
  model_id: string;
  model_version: string;
  dataset_version: string;
  active: boolean;
  activated_at: string | null;
  retired_at: string | null;
}

export interface AdminPolicyLastChange {
  action: 'POLICY_RETIRED' | 'POLICY_ACTIVATED';
  reason: string | null;
  actor_id: string;
  created_at: string;
}

export interface AdminPublicationControl {
  can_pause: boolean;
  can_resume: boolean;
  paused: boolean;
  latest_policy: AdminPolicySummary | null;
  last_change: AdminPolicyLastChange | null;
}

export interface AdminModelsInventory {
  real_inference_authorized: boolean;
  runtime_status: 'INACTIVE_GATE_BLOCKED' | 'AUTHORIZED' | 'PAUSED';
  active_model: ModelMetadata | null;
  active_policy_version: string | null;
  publication_control?: AdminPublicationControl;
  historical_versions: AdminHistoricalModelVersion[];
}

export interface AdminSystemServiceStatus {
  name: string;
  status: 'OK' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';
  optional: boolean;
  latency_ms: number | null;
}

export interface AdminSystemStatusResponse {
  overall_status: 'OK' | 'DEGRADED' | 'DOWN';
  checked_at: string;
  services: AdminSystemServiceStatus[];
  outbox_pending_count: number;
  quarantine_count: number;
}

export type AssistantScreen =
  | 'HOME'
  | 'NEW_DIAGNOSIS'
  | 'HISTORY'
  | 'DIAGNOSIS_DETAIL'
  | 'NOTIFICATIONS'
  | 'ACCOUNT'
  | 'HELP'
  | 'ADMIN_DASHBOARD'
  | 'ADMIN_USERS'
  | 'ADMIN_DIAGNOSES'
  | 'ADMIN_CATALOG'
  | 'ADMIN_RECOMMENDATIONS'
  | 'ADMIN_AUDIT'
  | 'ADMIN_MODELS'
  | 'ADMIN_MONITORING';

export type AssistantTarget =
  | 'HOME'
  | 'NEW_DIAGNOSIS'
  | 'HISTORY'
  | 'RESULTS'
  | 'NOTIFICATIONS'
  | 'PROFILE'
  | 'ACCOUNT_SECURITY'
  | 'NOTIFICATION_PREFERENCES'
  | 'HELP'
  | 'ADMIN_DASHBOARD'
  | 'USER_MANAGEMENT'
  | 'PHYTOSANITARY_CATALOG'
  | 'RECOMMENDATIONS'
  | 'DIAGNOSIS_SUPERVISION'
  | 'AUDIT'
  | 'MONITORING'
  | 'ADMIN_MODELS';

export interface AssistantTurnPayload {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantContextPayload {
  current_screen?: AssistantScreen | null;
  last_intent?: string | null;
  offline_pending_count?: number | null;
  recent_turns?: AssistantTurnPayload[] | null;
}

export interface AssistantAction {
  type: 'NAVIGATE';
  target: string;
}

export interface AssistantMessageResponse {
  request_id: string;
  status: 'SUCCESS' | 'CLARIFICATION_REQUIRED' | 'OUT_OF_SCOPE';
  intent: string | null;
  message: string;
  action: AssistantAction | null;
  suggested_action?: AssistantAction | null;
}
