'use client';

import { useEffect, useState } from 'react';
import { authFetch } from '@/lib/auth-client';
import { extractGoogleDriveFileId, getGoogleDrivePreviewUrls } from '@/lib/chat-helpers';
import type { ChatAttachment } from '@/components/FileViewerModal';

/**
 * Muestra una miniatura nítida para imágenes adjuntas en el chat:
 * - Para Google Drive: intenta primero el proxy autenticado alt=media; si no hay token o falla,
 *   cae automáticamente a `drive.google.com/thumbnail?id=...&sz=w1600`.
 * - Si tampoco carga, oculta la miniatura sin mostrar el icono de imagen rota.
 */
export function DriveAttachmentThumb({
  file,
  onClick,
}: {
  file: ChatAttachment;
  onClick: () => void;
}) {
  const isDrive = file.storageProvider === 'gdrive' || /drive\.google\.com/i.test(file.url);
  const driveId = isDrive
    ? extractGoogleDriveFileId({ externalItemId: file.externalItemId, webUrl: file.url })
    : null;
  const fallbackThumb = driveId
    ? file.thumbnailUrl || getGoogleDrivePreviewUrls(driveId).thumbnailUrl
    : '';

  const [src, setSrc] = useState<string | null>(isDrive ? null : file.url || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setFailed(false);

    if (!isDrive) {
      setSrc(file.url && !/\/simulated\//i.test(file.url) ? file.url : null);
      return;
    }

    if (!driveId) {
      setSrc(null);
      return;
    }

    const token =
      typeof window !== 'undefined'
        ? sessionStorage.getItem('ticketera_google_provider_token')?.trim() || ''
        : '';
    const proxyUrl = file.proxyUrl || `/api/attachments/${encodeURIComponent(file.id)}/content`;

    authFetch(proxyUrl, {
      headers: token ? { 'x-google-provider-token': token } : {},
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (!blob.size) throw new Error('Empty blob');
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setSrc(fallbackThumb || null);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.id, file.url, file.proxyUrl, isDrive, driveId, fallbackThumb]);

  if (!src || failed) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full overflow-hidden rounded-lg bg-black/10 focus:outline-none focus:ring-2 focus:ring-white/40"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={file.name}
        loading="lazy"
        onError={() => {
          if (isDrive && fallbackThumb && src !== fallbackThumb) {
            setSrc(fallbackThumb);
          } else {
            setFailed(true);
          }
        }}
        className="w-full max-h-48 object-cover hover:opacity-95 transition-opacity"
      />
    </button>
  );
}
