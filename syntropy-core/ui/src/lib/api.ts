/** Typed API client for the Syntropy Universal Engine. */

export interface SchemaItem {
  id: string;
  name: string;
  schema_config: Record<string, string>;
}

export interface SchemaCreateResponse {
  status: string;
  definition_id: string;
}

export interface UploadResponse {
  status: string;
  file_id: string;
}

export interface FileItem {
  id: string;
  filename: string;
  status: FileStatus;
  created_at: string;
}

export type FileStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'FAILED_NO_SCHEMA';

export interface EntitiesResponse {
  entity_type: string;
  records: Record<string, unknown>[];
}

export interface ApiConfig {
  base: string;
  apiKey: string;
  tenantId: string;
}

// Simple typed error
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(
  cfg: ApiConfig,
  method: string,
  path: string,
  options: { body?: unknown; form?: FormData } = {},
): Promise<T> {
  const headers: Record<string, string> = { 'X-API-Key': cfg.apiKey };
  const init: RequestInit = { method, headers };

  if (options.form) {
    init.body = options.form;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  const res = await fetch(cfg.base.replace(/\/$/, '') + path, init);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(res.status, (err.detail as string) ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const createApiClient = (cfg: ApiConfig) => ({
  health: () =>
    fetch(cfg.base.replace(/\/$/, '') + '/healthz').then((r) => r.ok),

  listSchemas: () =>
    request<SchemaItem[]>(cfg, 'GET', `/v1/schemas?tenant_id=${encodeURIComponent(cfg.tenantId)}`),

  createSchema: (name: string, schemaConfig: Record<string, string>) =>
    request<SchemaCreateResponse>(
      cfg,
      'POST',
      `/v1/schema/create?name=${encodeURIComponent(name)}&tenant_id=${encodeURIComponent(cfg.tenantId)}`,
      { body: schemaConfig },
    ),

  uploadFile: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<UploadResponse>(
      cfg,
      'POST',
      `/v1/upload?tenant_id=${encodeURIComponent(cfg.tenantId)}`,
      { form },
    );
  },

  listFiles: () =>
    request<FileItem[]>(cfg, 'GET', `/v1/files?tenant_id=${encodeURIComponent(cfg.tenantId)}`),

  getRecords: (schemaName: string) =>
    request<EntitiesResponse>(
      cfg,
      'GET',
      `/v1/data/${encodeURIComponent(schemaName)}?tenant_id=${encodeURIComponent(cfg.tenantId)}`,
    ),
});

export type ApiClient = ReturnType<typeof createApiClient>;
