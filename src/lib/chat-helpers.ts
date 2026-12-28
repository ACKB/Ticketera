export interface MessageIdentity {
  role?: string | null;
  senderId?: string | null;
  senderEmail?: string | null;
}

export interface ViewerIdentity {
  id?: string | null;
  email?: string | null;
}

/**
 * Determina si un mensaje fue enviado por el usuario autenticado actual.
 * Siempre compara identidad (sender_id === currentUser.id, o email como respaldo),
 * NUNCA el rol, para que todos los roles vean sus propios mensajes a la derecha.
 */
export function isOwnMessage(
  message: MessageIdentity,
  currentUser: ViewerIdentity | null | undefined
): boolean {
  if (!currentUser || message.role === 'system') return false;
  if (message.senderId && currentUser.id) {
    return message.senderId === currentUser.id;
  }
  if (message.senderEmail && currentUser.email) {
    return (
      message.senderEmail.trim().toLowerCase() ===
      currentUser.email.trim().toLowerCase()
    );
  }
  return false;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isImageAttachment(file: { type?: string | null; name?: string | null }): boolean {
  const t = (file.type ?? '').toLowerCase();
  const n = (file.name ?? '').toLowerCase();
  return t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(n);
}

export function isPdfAttachment(file: { type?: string | null; name?: string | null }): boolean {
  const t = (file.type ?? '').toLowerCase();
  const n = (file.name ?? '').toLowerCase();
  return t === 'application/pdf' || /\.pdf$/i.test(n);
}

export function isTextAttachment(file: { type?: string | null; name?: string | null }): boolean {
  const t = (file.type ?? '').toLowerCase();
  const n = (file.name ?? '').toLowerCase();
  return (
    t.startsWith('text/') ||
    t.includes('json') ||
    t.includes('javascript') ||
    t.includes('xml') ||
    /\.(ts|tsx|js|jsx|py|sql|abap|sh|md|markdown|csv|txt|json|yml|yaml|env|log)$/.test(n)
  );
}

export function extractGoogleDriveFileId(input: {
  externalItemId?: string | null;
  webUrl?: string | null;
}): string | null {
  const ext = input.externalItemId?.trim();
  if (ext && !ext.startsWith('sim-')) {
    return ext;
  }
  const url = input.webUrl?.trim();
  if (!url || /\/simulated\//i.test(url)) return null;
  const matchD = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchD?.[1]) return matchD[1];
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId?.[1]) return matchId[1];
  return null;
}

export function getGoogleDrivePreviewUrls(fileId: string): {
  thumbnailUrl: string;
  embedPreviewUrl: string;
  downloadUrl: string;
  viewUrl: string;
} {
  const encoded = encodeURIComponent(fileId);
  return {
    thumbnailUrl: `https://drive.google.com/thumbnail?id=${encoded}&sz=w1600`,
    embedPreviewUrl: `https://drive.google.com/file/d/${encoded}/preview`,
    downloadUrl: `https://drive.google.com/uc?export=download&id=${encoded}`,
    viewUrl: `https://drive.google.com/file/d/${encoded}/view`,
  };
}
