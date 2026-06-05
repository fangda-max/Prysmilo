import { httpRequest, request } from "@/lib/request";

export type ImageModel = string;
export type AuthRole = "admin" | "user";

export type UpstreamModel = {
  id: string;
  object: string;
  owned_by: string;
  created: number;
  supported_endpoint_types: string[];
};

export type Upstream = {
  id: string;
  name: string;
  base_url: string;
  api_key: string;
  has_api_key: boolean;
  default_image_model: string;
  default_text_model: string;
  models: UpstreamModel[];
  models_updated_at?: string | null;
  models_error?: string | null;
  model_count?: number;
  enabled: boolean;
  active: boolean;
  created_at?: string;
  updated_at?: string;
};

export type UpstreamTestResult = {
  ok: boolean;
  status: number;
  latency_ms: number;
  model_count: number;
  error: string | null;
};

export type SettingsConfig = {
  proxy: string;
  base_url?: string;
  active_upstream_id?: string;
  upstreams?: Upstream[];
  global_system_prompt?: string;
  sensitive_words?: string[];
  ai_review?: {
    enabled?: boolean;
    base_url?: string;
    api_key?: string;
    model?: string;
    prompt?: string;
  };
  image_retention_days?: number | string;
  image_poll_timeout_secs?: number | string;
  log_levels?: string[];
  backup?: BackupSettings;
  backup_state?: BackupState;
  [key: string]: unknown;
};

export type BackupInclude = {
  config: boolean;
  logs: boolean;
  image_tasks: boolean;
  auth_keys_snapshot: boolean;
  images: boolean;
};

export type BackupSettings = {
  enabled: boolean;
  provider: "cloudflare_r2" | string;
  account_id: string;
  access_key_id: string;
  secret_access_key: string;
  bucket: string;
  prefix: string;
  interval_minutes: number | string;
  rotation_keep: number | string;
  encrypt: boolean;
  passphrase: string;
  include: BackupInclude;
};

export type BackupState = {
  running: boolean;
  last_started_at?: string | null;
  last_finished_at?: string | null;
  last_status?: string;
  last_error?: string | null;
  last_object_key?: string | null;
};

export type BackupItem = {
  key: string;
  name: string;
  size: number;
  updated_at?: string | null;
  encrypted: boolean;
};

export type BackupDetail = {
  key: string;
  name: string;
  encrypted: boolean;
  created_at?: string | null;
  trigger?: string | null;
  app_version?: string | null;
  storage_backend?: Record<string, unknown> | null;
  files: Array<{
    name: string;
    exists: boolean;
    content_type?: string;
    size: number;
    sha256?: string;
  }>;
  snapshots: Array<{
    name: string;
    count: number;
  }>;
};

export type ManagedImage = {
  rel: string;
  path?: string;
  name: string;
  date: string;
  size: number;
  url: string;
  thumbnail_url?: string;
  created_at: string;
  width?: number;
  height?: number;
  tags?: string[];
};

export type SystemLog = {
  id: string;
  time: string;
  type: "call" | "account" | string;
  summary?: string;
  detail?: Record<string, unknown>;
  [key: string]: unknown;
};

export type ImageResponse = {
  created: number;
  data: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
};

export type ImageTask = {
  id: string;
  status: "queued" | "running" | "success" | "error";
  mode: "generate" | "edit";
  model?: ImageModel;
  size?: string;
  upstream_id?: string;
  created_at: string;
  updated_at: string;
  data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
  error?: string;
};

export type ImageConversationPayload = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  turns: unknown[];
};

export type PromptExample = {
  id: string;
  title: string;
  prompt: string;
  image_url: string;
  thumb_url: string;
  cached_image_url?: string;
  cached_thumb_url?: string;
  local_image_url?: string;
  image_cached?: boolean;
  username: string;
  post_number: number;
  post_url: string;
  image_index: number;
  tags: string[];
};

type ImageTaskListResponse = {
  items: ImageTask[];
  missing_ids: string[];
};

type ImageConversationListResponse = {
  items: ImageConversationPayload[];
};

type ImageConversationResponse = {
  item: ImageConversationPayload;
};

type PromptExamplesResponse = {
  items: PromptExample[];
  stale: boolean;
  source?: "network" | "memory" | "disk";
  cached_at?: number;
  cache_age_seconds?: number;
  image_cache?: PromptExampleImageCacheStatus;
  archive_sync?: PromptExampleArchiveSyncStatus;
  error?: string;
};

export type PromptExampleImageCacheStatus = {
  total: number;
  cached: number;
  failed: number;
  running: boolean;
  bytes: number;
  started_at?: number | null;
  finished_at?: number | null;
  last_error?: string | null;
};

export type PromptExampleArchiveSyncStatus = {
  running: boolean;
  status: "idle" | "queued" | "downloading" | "extracting" | "success" | "error" | string;
  downloaded_bytes: number;
  total_bytes?: number | null;
  current_part?: number;
  total_parts?: number;
  current_archive?: string;
  started_at?: number | null;
  finished_at?: number | null;
  last_error?: string | null;
  archive_url?: string;
  sha256?: string;
  archives?: Array<{ name: string; url: string; sha256: string; size?: number }>;
};

export type LoginResponse = {
  ok: boolean;
  version: string;
  role: AuthRole;
  subject_id: string;
  name: string;
};

export type UserKey = {
  id: string;
  name: string;
  role: "user";
  enabled: boolean;
  created_at: string | null;
  last_used_at: string | null;
};

export async function login(authKey: string) {
  const normalizedAuthKey = String(authKey || "").trim();
  return httpRequest<LoginResponse>("/auth/login", {
    method: "POST",
    body: {},
    headers: {
      Authorization: `Bearer ${normalizedAuthKey}`,
    },
    redirectOnUnauthorized: false,
  });
}

export async function generateImage(prompt: string, model?: ImageModel, size?: string) {
  return httpRequest<ImageResponse>(
    "/v1/images/generations",
    {
      method: "POST",
      body: {
        prompt,
        ...(model ? { model } : {}),
        ...(size ? { size } : {}),
        n: 1,
        response_format: "b64_json",
      },
    },
  );
}

export async function editImage(files: File | File[], prompt: string, model?: ImageModel, size?: string) {
  const formData = new FormData();
  const uploadFiles = Array.isArray(files) ? files : [files];

  uploadFiles.forEach((file) => {
    formData.append("image", file);
  });
  formData.append("prompt", prompt);
  if (model) {
    formData.append("model", model);
  }
  if (size) {
    formData.append("size", size);
  }
  formData.append("n", "1");

  return httpRequest<ImageResponse>(
    "/v1/images/edits",
    {
      method: "POST",
      body: formData,
    },
  );
}

export async function createImageGenerationTask(clientTaskId: string, prompt: string, model?: string, size?: string, upstreamId?: string) {
  return httpRequest<ImageTask>("/api/image-tasks/generations", {
    method: "POST",
    body: {
      client_task_id: clientTaskId,
      prompt,
      ...(model ? { model } : {}),
      ...(size ? { size } : {}),
      ...(upstreamId ? { upstream_id: upstreamId } : {}),
    },
  });
}

export async function createImageEditTask(
  clientTaskId: string,
  files: File | File[],
  prompt: string,
  model?: string,
  size?: string,
  upstreamId?: string,
) {
  const formData = new FormData();
  const uploadFiles = Array.isArray(files) ? files : [files];

  uploadFiles.forEach((file) => {
    formData.append("image", file);
  });
  formData.append("client_task_id", clientTaskId);
  formData.append("prompt", prompt);
  if (model) {
    formData.append("model", model);
  }
  if (size) {
    formData.append("size", size);
  }
  if (upstreamId) {
    formData.append("upstream_id", upstreamId);
  }

  return httpRequest<ImageTask>("/api/image-tasks/edits", {
    method: "POST",
    body: formData,
  });
}

export async function fetchImageTasks(ids: string[]) {
  const params = new URLSearchParams();
  if (ids.length > 0) {
    params.set("ids", ids.join(","));
  }
  return httpRequest<ImageTaskListResponse>(`/api/image-tasks${params.toString() ? `?${params.toString()}` : ""}`);
}

export async function fetchImageConversations() {
  return httpRequest<ImageConversationListResponse>("/api/image-conversations");
}

export async function saveImageConversationsApi(conversations: ImageConversationPayload[]) {
  return httpRequest<ImageConversationListResponse>("/api/image-conversations", {
    method: "POST",
    body: { conversations },
  });
}

export async function saveImageConversationApi(conversation: ImageConversationPayload) {
  return httpRequest<ImageConversationResponse>(`/api/image-conversations/${encodeURIComponent(conversation.id)}`, {
    method: "POST",
    body: { conversation },
  });
}

export async function renameImageConversationApi(id: string, title: string) {
  return httpRequest<ImageConversationResponse>(`/api/image-conversations/${encodeURIComponent(id)}`, {
    method: "POST",
    body: { title },
  });
}

export async function deleteImageConversationApi(id: string) {
  return httpRequest<{ ok: boolean }>(`/api/image-conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function clearImageConversationsApi() {
  return httpRequest<{ ok: boolean }>("/api/image-conversations", {
    method: "DELETE",
  });
}

export async function fetchPromptExamples() {
  return httpRequest<PromptExamplesResponse>("/api/prompt-examples");
}

export async function downloadPromptExampleImage(id: string) {
  const response = await request.get(`/api/prompt-examples/image/${encodeURIComponent(id)}`, { responseType: "blob" });
  return response.data as Blob;
}

export async function fetchPromptExampleCacheStatus() {
  return httpRequest<{ image_cache: PromptExampleImageCacheStatus; archive_sync: PromptExampleArchiveSyncStatus }>("/api/prompt-examples/cache/status");
}

export async function runPromptExampleImageCache() {
  return httpRequest<{ image_cache: PromptExampleImageCacheStatus }>("/api/prompt-examples/cache/run", {
    method: "POST",
    body: {},
  });
}

export async function syncPromptExampleImageArchive() {
  return httpRequest<{ image_cache: PromptExampleImageCacheStatus; archive_sync: PromptExampleArchiveSyncStatus }>(
    "/api/prompt-examples/cache/sync-archive",
    {
      method: "POST",
      body: {},
    },
  );
}

export async function fetchSettingsConfig() {
  return httpRequest<{ config: SettingsConfig }>("/api/settings");
}

export async function updateSettingsConfig(settings: SettingsConfig) {
  return httpRequest<{ config: SettingsConfig }>("/api/settings", {
    method: "POST",
    body: settings,
  });
}

export async function fetchUpstreams() {
  return httpRequest<{ items: Upstream[]; active_upstream_id: string }>("/api/upstreams");
}

type UpstreamMutationResponse = {
  item: Upstream;
  items: Upstream[];
  active_upstream_id: string;
  result?: UpstreamTestResult;
};

export async function createUpstream(upstream: {
  name: string;
  base_url: string;
  api_key: string;
  default_image_model: string;
  default_text_model: string;
  enabled: boolean;
}) {
  return httpRequest<UpstreamMutationResponse>("/api/upstreams", {
    method: "POST",
    body: upstream,
  });
}

export async function updateUpstream(
  id: string,
  updates: Partial<Pick<Upstream, "name" | "base_url" | "api_key" | "default_image_model" | "default_text_model" | "enabled">>,
) {
  return httpRequest<UpstreamMutationResponse>(`/api/upstreams/${id}`, {
    method: "POST",
    body: updates,
  });
}

export async function deleteUpstream(id: string) {
  return httpRequest<{ items: Upstream[]; active_upstream_id: string }>(`/api/upstreams/${id}`, {
    method: "DELETE",
  });
}

export async function activateUpstream(id: string) {
  return httpRequest<UpstreamMutationResponse>(`/api/upstreams/${id}/activate`, {
    method: "POST",
    body: {},
  });
}

export async function testUpstream(id: string) {
  return httpRequest<UpstreamMutationResponse & { result: UpstreamTestResult }>(`/api/upstreams/${id}/test`, {
    method: "POST",
    body: {},
  });
}

export async function previewUpstreamModels(baseUrl: string, apiKey: string) {
  return httpRequest<{ result: UpstreamTestResult; models: UpstreamModel[] }>("/api/upstreams/models/preview", {
    method: "POST",
    body: { base_url: baseUrl, api_key: apiKey },
  });
}

export async function refreshUpstreamModels(id: string) {
  return httpRequest<UpstreamMutationResponse & { result: UpstreamTestResult }>(`/api/upstreams/${id}/models/refresh`, {
    method: "POST",
    body: {},
  });
}

export async function testBackupConnection() {
  return httpRequest<{ result: { ok: boolean; status: number } }>("/api/backup/test", {
    method: "POST",
    body: {},
  });
}

export async function fetchBackups() {
  return httpRequest<{ items: BackupItem[]; state: BackupState; settings: BackupSettings }>("/api/backups");
}

export async function runBackupNow() {
  return httpRequest<{ result: { key: string; size: number; encrypted: boolean } }>("/api/backups/run", {
    method: "POST",
    body: {},
  });
}

export async function deleteBackup(key: string) {
  return httpRequest<{ ok: boolean }>("/api/backups/delete", {
    method: "POST",
    body: { key },
  });
}

export async function fetchBackupDetail(key: string) {
  const params = new URLSearchParams();
  params.set("key", key);
  return httpRequest<{ item: BackupDetail }>(`/api/backups/detail?${params.toString()}`);
}

export function getBackupDownloadUrl(key: string) {
  const params = new URLSearchParams();
  params.set("key", key);
  return `/api/backups/download?${params.toString()}`;
}

export async function fetchManagedImages(filters: { start_date?: string; end_date?: string }) {
  const params = new URLSearchParams();
  if (filters.start_date) params.set("start_date", filters.start_date);
  if (filters.end_date) params.set("end_date", filters.end_date);
  return httpRequest<{ items: ManagedImage[]; groups: Array<{ date: string; items: ManagedImage[] }> }>(
    `/api/images${params.toString() ? `?${params.toString()}` : ""}`,
  );
}

export async function deleteManagedImages(body: { paths?: string[]; start_date?: string; end_date?: string; all_matching?: boolean }) {
  return httpRequest<{ removed: number }>("/api/images/delete", { method: "POST", body });
}

export async function downloadImages(paths: string[]) {
  const response = await request.post("/api/images/download", { paths }, { responseType: "blob" });
  const blob = response.data as Blob;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "images.zip";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function downloadSingleImage(path: string) {
  const response = await request.get(`/api/images/download/${path}`, { responseType: "blob" });
  const blob = response.data as Blob;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = path.split("/").pop() || "image.png";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function fetchImageTags() {
  return httpRequest<{ tags: string[] }>("/api/images/tags");
}

export async function setImageTags(path: string, tags: string[]) {
  return httpRequest<{ ok: boolean; tags: string[] }>("/api/images/tags", {
    method: "POST",
    body: { path, tags },
  });
}

export async function deleteImageTag(tag: string) {
  return httpRequest<{ ok: boolean; removed_from: number }>(`/api/images/tags/${encodeURIComponent(tag)}`, {
    method: "DELETE",
  });
}

export async function fetchSystemLogs(filters: { type?: string; start_date?: string; end_date?: string }) {
  const params = new URLSearchParams();
  if (filters.type) params.set("type", filters.type);
  if (filters.start_date) params.set("start_date", filters.start_date);
  if (filters.end_date) params.set("end_date", filters.end_date);
  return httpRequest<{ items: SystemLog[] }>(`/api/logs${params.toString() ? `?${params.toString()}` : ""}`);
}

export async function deleteSystemLogs(ids: string[]) {
  return httpRequest<{ removed: number }>("/api/logs/delete", {
    method: "POST",
    body: { ids },
  });
}

export async function fetchUserKeys() {
  return httpRequest<{ items: UserKey[] }>("/api/auth/users");
}

export async function createUserKey(name: string) {
  return httpRequest<{ item: UserKey; key: string; items: UserKey[] }>("/api/auth/users", {
    method: "POST",
    body: { name },
  });
}

export async function updateUserKey(keyId: string, updates: { enabled?: boolean; name?: string; key?: string }) {
  return httpRequest<{ item: UserKey; items: UserKey[] }>(`/api/auth/users/${keyId}`, {
    method: "POST",
    body: updates,
  });
}

export async function deleteUserKey(keyId: string) {
  return httpRequest<{ items: UserKey[] }>(`/api/auth/users/${keyId}`, {
    method: "DELETE",
  });
}

export type ProxyTestResult = {
  ok: boolean;
  status: number;
  latency_ms: number;
  error: string | null;
};

export async function testProxy(url?: string) {
  return httpRequest<{ result: ProxyTestResult }>("/api/proxy/test", {
    method: "POST",
    body: { url: url ?? "" },
  });
}
