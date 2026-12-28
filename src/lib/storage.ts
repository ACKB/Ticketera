import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAccessToken, getGraphConfig } from './microsoft-graph.ts';
import { getSupabaseServerClient } from './supabase.ts';

export type StorageProvider = 'gdrive' | 'onedrive' | 'supabase' | 'r2';

export const GOOGLE_DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

export interface UploadAttachmentInput {
  org: string;
  ticketNumber: string;
  fileName: string;
  content: Uint8Array | Buffer | ArrayBuffer;
  mimeType?: string;
  /** Override STORAGE_PROVIDER env var if needed */
  provider?: StorageProvider;
  /** Google OAuth provider_token from Supabase Auth session (scope: drive.file) */
  googleAccessToken?: string;
  /** Participant emails allowed to read the uploaded file (used by gdrive) */
  shareWithEmails?: string[];
}

export interface StorageUploadResult {
  mode: 'live' | 'simulated';
  storageProvider: StorageProvider;
  /** Standardized path: /Ticketera/{org}/{ticket_number}/{file_name} (or /Ticketera/{ticket_number}/{file_name} for gdrive) */
  storagePath: string;
  /** Sanitized file name stored remotely */
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Drive fileId, OneDrive/SharePoint driveItem.id, Supabase storage object key, or R2 ETag/key */
  externalItemId: string;
  /** Direct web URL to view/open the file without storing binary bytes in Postgres */
  webUrl: string;
  /** Emails with which the file was shared (gdrive) */
  sharedWith?: string[];
  /** Optional diagnostic reason when falling back to simulated mode */
  reason?: string;
}

export interface SaveAttachmentMetadataInput {
  ticketId: string;
  messageId?: string | null;
  uploadedBy: string;
  extractedText?: string;
  upload: StorageUploadResult;
  /** Optional injected client (useful for tests or authenticated requests) */
  supabaseClient?: SupabaseClient | null;
}

export interface AttachmentMetadataRow {
  id?: string;
  ticket_id: string;
  message_id: string | null;
  uploaded_by: string;
  file_name: string;
  storage_path: string;
  storage_provider: StorageProvider;
  external_item_id: string;
  web_url: string;
  mime_type: string;
  size_bytes: number;
  extracted_text: string;
}

export interface SaveAttachmentMetadataResult {
  saved: boolean;
  mode: 'live' | 'simulated';
  record: AttachmentMetadataRow;
  error?: string;
}

const VALID_PROVIDERS: ReadonlySet<StorageProvider> = new Set([
  'gdrive',
  'onedrive',
  'supabase',
  'r2',
]);

const ONEDRIVE_SIMPLE_UPLOAD_LIMIT_BYTES = 4 * 1024 * 1024; // 4 MiB
// Graph API upload session chunks must be a multiple of 320 KiB
const ONEDRIVE_CHUNK_SIZE_BYTES = 320 * 1024 * 16; // 5 MiB

export function getStorageProvider(override?: string): StorageProvider {
  const raw = (override ?? process.env.STORAGE_PROVIDER ?? '').trim().toLowerCase();
  if (!raw) return 'onedrive';
  if (VALID_PROVIDERS.has(raw as StorageProvider)) {
    return raw as StorageProvider;
  }
  throw new Error(
    `Invalid STORAGE_PROVIDER "${raw}". Expected one of: gdrive, onedrive, supabase, r2.`
  );
}

/**
 * Sanitizes a single path segment for OneDrive / SharePoint / S3 / Supabase Storage.
 * Removes traversal attempts and characters forbidden by Microsoft Graph (" * : < > ? / \ | # %).
 */
export function sanitizePathSegment(segment: string, fallback = 'item'): string {
  const cleaned = segment
    .replace(/\.\./g, '_')
    .replace(/["*:<>?/\\|#%]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .replace(/\s+/g, ' ');
  return cleaned || fallback;
}

/**
 * Builds the canonical Ticketera path: /Ticketera/{org}/{ticket_number}/{file_name}
 */
export function buildStoragePath(
  org: string,
  ticketNumber: string,
  fileName: string
): { storagePath: string; safeOrg: string; safeTicket: string; safeFileName: string } {
  const safeOrg = sanitizePathSegment(org, 'general');
  const safeTicket = sanitizePathSegment(ticketNumber, 'sin-ticket');
  const safeFileName = sanitizePathSegment(fileName, `file-${Date.now()}`);
  return {
    storagePath: `/Ticketera/${safeOrg}/${safeTicket}/${safeFileName}`,
    safeOrg,
    safeTicket,
    safeFileName,
  };
}

export function getSupabaseBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'ticketera-attachments';
}

export function isSimulatedUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return /\/simulated\//i.test(url) || /^https:\/\/[^/]+\.(r2|supabase)\.local\//i.test(url);
}

/**
 * Resuelve el proveedor efectivo de almacenamiento:
 * - Si se pasa override o STORAGE_PROVIDER explícito, se respeta.
 * - Si no está definido y OneDrive/SharePoint no tiene credenciales, pero Supabase sí está
 *   configurado, usa 'supabase' para que los adjuntos funcionen de verdad sin esperar Entra ID.
 * - En caso contrario cae al default 'onedrive' (modo simulado limpio).
 */
export function resolveEffectiveStorageProvider(override?: string): StorageProvider {
  const explicit = (override ?? process.env.STORAGE_PROVIDER ?? '').trim();
  if (explicit) return getStorageProvider(explicit);
  if (isStorageConfigured('onedrive')) return 'onedrive';
  if (isStorageConfigured('supabase')) return 'supabase';
  return 'onedrive';
}

export function stripLeadingSlash(path: string): string {
  return path.replace(/^\/+/, '');
}

function encodeGraphPath(path: string): string {
  return stripLeadingSlash(path)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function toBuffer(content: Uint8Array | Buffer | ArrayBuffer): Buffer {
  if (Buffer.isBuffer(content)) return content;
  if (content instanceof ArrayBuffer) return Buffer.from(content);
  return Buffer.from(content.buffer, content.byteOffset, content.byteLength);
}

export interface OneDriveTarget {
  driveBaseUrl: string;
  isSharePoint: boolean;
}

export function resolveOneDriveTarget(): OneDriveTarget | null {
  const explicitDriveId =
    process.env.MS_SHAREPOINT_DRIVE_ID?.trim() ||
    process.env.MS_ONEDRIVE_DRIVE_ID?.trim();
  if (explicitDriveId) {
    return {
      driveBaseUrl: `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(explicitDriveId)}`,
      isSharePoint: Boolean(process.env.MS_SHAREPOINT_DRIVE_ID?.trim()),
    };
  }

  const siteId = process.env.MS_SHAREPOINT_SITE_ID?.trim();
  if (siteId) {
    return {
      driveBaseUrl: `https://graph.microsoft.com/v1.0/sites/${encodeURIComponent(siteId)}/drive`,
      isSharePoint: true,
    };
  }

  const userId =
    process.env.MS_ONEDRIVE_USER_ID?.trim() ||
    process.env.MS_ORGANIZER_USER_ID?.trim();
  // App-only client_credentials tokens cannot call /me/drive; require a concrete user id/UPN.
  if (userId && userId.toLowerCase() !== 'me') {
    return {
      driveBaseUrl: `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(userId)}/drive`,
      isSharePoint: false,
    };
  }

  return null;
}

export function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim()
  );
}

export function isGoogleDriveConfigured(googleAccessToken?: string): boolean {
  return Boolean(
    googleAccessToken?.trim() || process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim()
  );
}

export function isStorageConfigured(
  provider?: StorageProvider,
  options?: { googleAccessToken?: string }
): boolean {
  const target = provider ?? getStorageProvider();
  if (target === 'gdrive') {
    return isGoogleDriveConfigured(options?.googleAccessToken);
  }
  if (target === 'onedrive') {
    return getGraphConfig() !== null && resolveOneDriveTarget() !== null;
  }
  if (target === 'supabase') {
    return getSupabaseServerClient() !== null;
  }
  return isR2Configured();
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const escaped = escapeDriveQueryValue(folderName);
  const parentClause = parentId
    ? `'${escapeDriveQueryValue(parentId)}' in parents`
    : `'root' in parents`;
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escaped}' and trashed=false and ${parentClause}`;
  const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1&spaces=drive`;

  const listRes = await fetch(listUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!listRes.ok) {
    throw new Error(`Google Drive folder lookup failed: HTTP ${listRes.status}`);
  }

  const listData = (await listRes.json()) as { files?: Array<{ id?: string }> };
  const existingId = listData.files?.[0]?.id;
  if (existingId) return existingId;

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });

  if (!createRes.ok) {
    throw new Error(`Google Drive folder creation failed: HTTP ${createRes.status}`);
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive folder creation returned no id.');
  }
  return created.id;
}

async function uploadToGoogleDrive(
  buffer: Buffer,
  safeTicket: string,
  safeFileName: string,
  mimeType: string,
  googleAccessToken?: string,
  shareWithEmails?: string[]
): Promise<StorageUploadResult> {
  const storagePath = `/Ticketera/${safeTicket}/${safeFileName}`;
  const accessToken =
    googleAccessToken?.trim() || process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim() || '';

  if (!accessToken) {
    return buildSimulatedUpload(
      'gdrive',
      storagePath,
      safeFileName,
      mimeType,
      buffer.byteLength,
      'Missing Google OAuth provider_token (scope: https://www.googleapis.com/auth/drive.file).'
    );
  }

  const rootFolderId = await findOrCreateDriveFolder(accessToken, 'Ticketera');
  const ticketFolderId = await findOrCreateDriveFolder(accessToken, safeTicket, rootFolderId);

  const boundary = `ticketera_${crypto.randomBytes(12).toString('hex')}`;
  const metadataJson = JSON.stringify({
    name: safeFileName,
    parents: [ticketFolderId],
    mimeType,
  });

  const headPart = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${metadataJson}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const tailPart = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const multipartBody = Buffer.concat([headPart, buffer, tailPart]);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,mimeType,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'Content-Length': String(multipartBody.byteLength),
      },
      body: new Uint8Array(multipartBody),
    }
  );

  if (!uploadRes.ok) {
    throw new Error(`Google Drive upload failed: HTTP ${uploadRes.status}`);
  }

  const uploadedFile = (await uploadRes.json()) as {
    id?: string;
    webViewLink?: string;
  };
  const fileId = uploadedFile.id ?? '';
  if (!fileId) {
    throw new Error('Google Drive upload returned no file id.');
  }

  const normalizedEmails = Array.from(
    new Set(
      (shareWithEmails ?? [])
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@'))
    )
  );

  const sharedWith: string[] = [];
  for (const emailAddress of normalizedEmails) {
    const permRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=false`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'user',
          emailAddress,
        }),
      }
    );
    if (permRes.ok) {
      sharedWith.push(emailAddress);
    }
  }

  return {
    mode: 'live',
    storageProvider: 'gdrive',
    storagePath,
    fileName: safeFileName,
    mimeType,
    sizeBytes: buffer.byteLength,
    externalItemId: fileId,
    webUrl: uploadedFile.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view`,
    sharedWith,
  };
}

function buildSimulatedUpload(
  provider: StorageProvider,
  storagePath: string,
  safeFileName: string,
  mimeType: string,
  sizeBytes: number,
  reason: string
): StorageUploadResult {
  const encodedPath = encodeGraphPath(storagePath);
  const slug = crypto.createHash('sha1').update(`${storagePath}:${Date.now()}`).digest('hex').slice(0, 12);

  if (provider === 'gdrive') {
    return {
      mode: 'simulated',
      storageProvider: 'gdrive',
      storagePath,
      fileName: safeFileName,
      mimeType,
      sizeBytes,
      externalItemId: `sim-gdrive-${slug}`,
      webUrl: `https://drive.google.com/simulated/${encodedPath}`,
      sharedWith: [],
      reason,
    };
  }

  if (provider === 'onedrive') {
    const isSharePoint = Boolean(
      process.env.MS_SHAREPOINT_SITE_ID?.trim() ||
        process.env.MS_SHAREPOINT_DRIVE_ID?.trim()
    );
    return {
      mode: 'simulated',
      storageProvider: 'onedrive',
      storagePath,
      fileName: safeFileName,
      mimeType,
      sizeBytes,
      externalItemId: `sim-onedrive-${slug}`,
      webUrl: isSharePoint
        ? `https://sharepoint.com/simulated/drives/root:/${encodedPath}`
        : `https://onedrive.live.com/simulated/root:/${encodedPath}`,
      reason,
    };
  }

  if (provider === 'supabase') {
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'ticketera-attachments';
    return {
      mode: 'simulated',
      storageProvider: 'supabase',
      storagePath,
      fileName: safeFileName,
      mimeType,
      sizeBytes,
      externalItemId: `sim-supabase-${slug}`,
      webUrl: `https://supabase.local/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`,
      reason,
    };
  }

  const r2Bucket = process.env.R2_BUCKET_NAME?.trim() || 'ticketera-attachments';
  const r2Public = (process.env.R2_PUBLIC_URL?.trim() || `https://${r2Bucket}.r2.local`).replace(/\/+$/, '');
  return {
    mode: 'simulated',
    storageProvider: 'r2',
    storagePath,
    fileName: safeFileName,
    mimeType,
    sizeBytes,
    externalItemId: `sim-r2-${slug}`,
    webUrl: `${r2Public}/${encodedPath}`,
    reason,
  };
}

async function uploadToOneDrive(
  buffer: Buffer,
  storagePath: string,
  safeFileName: string,
  mimeType: string
): Promise<StorageUploadResult> {
  const graphConfig = getGraphConfig();
  if (!graphConfig) {
    return buildSimulatedUpload(
      'onedrive',
      storagePath,
      safeFileName,
      mimeType,
      buffer.byteLength,
      'Missing M365 credentials (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET).'
    );
  }

  const target = resolveOneDriveTarget();
  if (!target) {
    return buildSimulatedUpload(
      'onedrive',
      storagePath,
      safeFileName,
      mimeType,
      buffer.byteLength,
      'Missing OneDrive/SharePoint target (MS_SHAREPOINT_DRIVE_ID, MS_SHAREPOINT_SITE_ID, MS_ONEDRIVE_USER_ID, or MS_ORGANIZER_USER_ID).'
    );
  }

  const token = await getAccessToken(graphConfig);
  const encodedPath = encodeGraphPath(storagePath);

  if (buffer.byteLength <= ONEDRIVE_SIMPLE_UPLOAD_LIMIT_BYTES) {
    const endpoint = `${target.driveBaseUrl}/root:/${encodedPath}:/content`;
    const res = await fetch(endpoint, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType,
      },
      body: new Uint8Array(buffer),
    });

    if (!res.ok) {
      throw new Error(`OneDrive/SharePoint upload failed: HTTP ${res.status}`);
    }

    const item = (await res.json()) as { id?: string; webUrl?: string };
    return {
      mode: 'live',
      storageProvider: 'onedrive',
      storagePath,
      fileName: safeFileName,
      mimeType,
      sizeBytes: buffer.byteLength,
      externalItemId: item.id ?? `od-${Date.now()}`,
      webUrl: item.webUrl ?? '',
    };
  }

  // Large files (> 4 MiB): resumable upload session
  const sessionEndpoint = `${target.driveBaseUrl}/root:/${encodedPath}:/createUploadSession`;
  const sessionRes = await fetch(sessionEndpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      item: {
        '@microsoft.graph.conflictBehavior': 'rename',
        name: safeFileName,
      },
    }),
  });

  if (!sessionRes.ok) {
    throw new Error(`OneDrive/SharePoint upload session failed: HTTP ${sessionRes.status}`);
  }

  const session = (await sessionRes.json()) as { uploadUrl?: string };
  if (!session.uploadUrl) {
    throw new Error('OneDrive/SharePoint upload session missing uploadUrl');
  }

  let finalItem: { id?: string; webUrl?: string } = {};
  const total = buffer.byteLength;
  for (let start = 0; start < total; start += ONEDRIVE_CHUNK_SIZE_BYTES) {
    const end = Math.min(start + ONEDRIVE_CHUNK_SIZE_BYTES, total);
    const chunk = buffer.subarray(start, end);
    const chunkRes = await fetch(session.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Length': String(chunk.byteLength),
        'Content-Range': `bytes ${start}-${end - 1}/${total}`,
      },
      body: new Uint8Array(chunk),
    });

    if (!chunkRes.ok && chunkRes.status !== 202) {
      throw new Error(`OneDrive/SharePoint chunk upload failed: HTTP ${chunkRes.status}`);
    }

    if (chunkRes.status === 200 || chunkRes.status === 201) {
      finalItem = (await chunkRes.json()) as { id?: string; webUrl?: string };
    }
  }

  return {
    mode: 'live',
    storageProvider: 'onedrive',
    storagePath,
    fileName: safeFileName,
    mimeType,
    sizeBytes: buffer.byteLength,
    externalItemId: finalItem.id ?? `od-${Date.now()}`,
    webUrl: finalItem.webUrl ?? '',
  };
}

async function uploadToSupabaseStorage(
  buffer: Buffer,
  storagePath: string,
  safeFileName: string,
  mimeType: string
): Promise<StorageUploadResult> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return buildSimulatedUpload(
      'supabase',
      storagePath,
      safeFileName,
      mimeType,
      buffer.byteLength,
      'Missing Supabase credentials (NEXT_PUBLIC_SUPABASE_URL, key).'
    );
  }

  const bucket = getSupabaseBucket();
  const objectKey = stripLeadingSlash(storagePath);

  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(objectKey, buffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  const { data: signedData } = await supabase.storage
    .from(bucket)
    .createSignedUrl(objectKey, 3600);
  const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(objectKey);

  return {
    mode: 'live',
    storageProvider: 'supabase',
    storagePath,
    fileName: safeFileName,
    mimeType,
    sizeBytes: buffer.byteLength,
    externalItemId: data?.path || objectKey,
    webUrl: signedData?.signedUrl || publicData.publicUrl,
  };
}

export interface SupabaseSignedUploadTarget {
  storageProvider: 'supabase';
  bucket: string;
  objectKey: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  signedUrl: string;
  token: string;
}

export async function createSupabaseSignedUploadTarget(input: {
  org: string;
  ticketNumber: string;
  fileName: string;
  mimeType?: string;
}): Promise<SupabaseSignedUploadTarget> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    throw new Error('Supabase no configurado para subida firmada.');
  }

  const { storagePath, safeFileName } = buildStoragePath(
    input.org,
    input.ticketNumber,
    input.fileName
  );
  const bucket = getSupabaseBucket();
  const objectKey = stripLeadingSlash(storagePath);
  const mimeType = input.mimeType?.trim() || 'application/octet-stream';

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUploadUrl(objectKey, { upsert: true });

  if (error || !data?.signedUrl || !data?.token) {
    throw new Error(error?.message || 'No se pudo generar URL firmada de subida.');
  }

  return {
    storageProvider: 'supabase',
    bucket,
    objectKey,
    storagePath,
    fileName: safeFileName,
    mimeType,
    signedUrl: data.signedUrl,
    token: data.token,
  };
}

export async function createSupabaseSignedDownloadUrls(
  objectKeys: string[],
  expiresIn = 3600
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const uniqueKeys = Array.from(new Set(objectKeys.map((k) => stripLeadingSlash(k)).filter(Boolean)));
  if (uniqueKeys.length === 0) return map;

  const supabase = getSupabaseServerClient();
  if (!supabase) return map;

  const bucket = getSupabaseBucket();
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(uniqueKeys, expiresIn);

  if (error || !Array.isArray(data)) return map;

  for (let i = 0; i < data.length; i++) {
    const item = data[i];
    const key = item?.path ? stripLeadingSlash(item.path) : uniqueKeys[i];
    if (key && item?.signedUrl) {
      map.set(key, item.signedUrl);
    }
  }
  return map;
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function createR2SigV4Headers(params: {
  method: string;
  host: string;
  canonicalUri: string;
  payloadHash: string;
  accessKeyId: string;
  secretAccessKey: string;
  contentType?: string;
  now?: Date;
}): Record<string, string> {
  const now = params.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const headers: Record<string, string> = {
    host: params.host,
    'x-amz-content-sha256': params.payloadHash,
    'x-amz-date': amzDate,
  };
  if (params.contentType) {
    headers['content-type'] = params.contentType;
  }

  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    params.method,
    params.canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    params.payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto
    .createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  return {
    ...headers,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

async function uploadToR2(
  buffer: Buffer,
  storagePath: string,
  safeFileName: string,
  mimeType: string
): Promise<StorageUploadResult> {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return buildSimulatedUpload(
      'r2',
      storagePath,
      safeFileName,
      mimeType,
      buffer.byteLength,
      'Missing Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY).'
    );
  }

  const bucket = process.env.R2_BUCKET_NAME?.trim() || 'ticketera-attachments';
  const encodedKey = encodeGraphPath(storagePath);
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodedKey}`;
  const url = `https://${host}${canonicalUri}`;
  const payloadHash = sha256Hex(buffer);

  const headers = createR2SigV4Headers({
    method: 'PUT',
    host,
    canonicalUri,
    payloadHash,
    accessKeyId,
    secretAccessKey,
    contentType: mimeType,
  });

  const res = await fetch(url, {
    method: 'PUT',
    headers,
    body: new Uint8Array(buffer),
  });

  if (!res.ok) {
    throw new Error(`Cloudflare R2 upload failed: HTTP ${res.status}`);
  }

  const etag = res.headers.get('etag')?.replace(/"/g, '') || stripLeadingSlash(storagePath);
  const publicBase = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, '');
  const webUrl = publicBase ? `${publicBase}/${encodedKey}` : url;

  return {
    mode: 'live',
    storageProvider: 'r2',
    storagePath,
    fileName: safeFileName,
    mimeType,
    sizeBytes: buffer.byteLength,
    externalItemId: etag,
    webUrl,
  };
}

/**
 * Sube un archivo adjunto usando el proveedor activo en STORAGE_PROVIDER
 * (`gdrive`, `onedrive`, `supabase` o `r2`), siempre bajo la ruta:
 *   - gdrive:   /Ticketera/{ticket_number}/{file_name} (compartido solo con participantes del ticket)
 *   - otros:    /Ticketera/{org}/{ticket_number}/{file_name}
 *
 * Si faltan credenciales del proveedor (ej. provider_token de Google o Entra ID),
 * devuelve un resultado limpio en `mode: 'simulated'` sin romper la aplicación.
 */
export async function uploadAttachment(
  input: UploadAttachmentInput
): Promise<StorageUploadResult> {
  const provider = resolveEffectiveStorageProvider(input.provider);
  const { storagePath, safeTicket, safeFileName } = buildStoragePath(
    input.org,
    input.ticketNumber,
    input.fileName
  );
  const mimeType = input.mimeType?.trim() || 'application/octet-stream';
  const buffer = toBuffer(input.content);

  if (provider === 'gdrive') {
    return uploadToGoogleDrive(
      buffer,
      safeTicket,
      safeFileName,
      mimeType,
      input.googleAccessToken,
      input.shareWithEmails
    );
  }
  if (provider === 'onedrive') {
    return uploadToOneDrive(buffer, storagePath, safeFileName, mimeType);
  }
  if (provider === 'supabase') {
    return uploadToSupabaseStorage(buffer, storagePath, safeFileName, mimeType);
  }
  return uploadToR2(buffer, storagePath, safeFileName, mimeType);
}

/**
 * Persiste únicamente los metadatos del adjunto en `public.ticket_attachments`
 * (`storage_provider`, `external_item_id`, `web_url`, etc.), nunca el binario.
 */
export async function saveAttachmentMetadata(
  input: SaveAttachmentMetadataInput
): Promise<SaveAttachmentMetadataResult> {
  const record: AttachmentMetadataRow = {
    ticket_id: input.ticketId,
    message_id: input.messageId ?? null,
    uploaded_by: input.uploadedBy,
    file_name: input.upload.fileName,
    storage_path: input.upload.storagePath,
    storage_provider: input.upload.storageProvider,
    external_item_id: input.upload.externalItemId,
    web_url: input.upload.webUrl,
    mime_type: input.upload.mimeType,
    size_bytes: input.upload.sizeBytes,
    extracted_text: input.extractedText ?? '',
  };

  const supabase =
    input.supabaseClient !== undefined
      ? input.supabaseClient
      : getSupabaseServerClient();

  if (!supabase) {
    return {
      saved: false,
      mode: 'simulated',
      record,
    };
  }

  const { data, error } = await supabase
    .from('ticket_attachments')
    .insert(record)
    .select('*')
    .single();

  if (error) {
    return {
      saved: false,
      mode: input.upload.mode,
      record,
      error: error.message,
    };
  }

  return {
    saved: true,
    mode: 'live',
    record: data as AttachmentMetadataRow,
  };
}

/**
 * Conveniencia: sube el binario al proveedor configurado y guarda solo los metadatos en Supabase.
 */
export async function uploadAndRecordAttachment(
  uploadInput: UploadAttachmentInput,
  metadata: Omit<SaveAttachmentMetadataInput, 'upload'>
): Promise<{
  upload: StorageUploadResult;
  metadata: SaveAttachmentMetadataResult;
}> {
  const upload = await uploadAttachment(uploadInput);
  const savedMeta = await saveAttachmentMetadata({
    ...metadata,
    upload,
  });
  return { upload, metadata: savedMeta };
}
