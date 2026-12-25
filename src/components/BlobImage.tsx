import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import type { StoredImage } from '../types/schema';

interface BlobImageProps {
  imageId?: string | null;
  image?: StoredImage;
  useThumbnail?: boolean;
  alt: string;
  className?: string;
  fallback?: ReactNode;
}

export default function BlobImage({
  imageId,
  image,
  useThumbnail = false,
  alt,
  className = '',
  fallback = null,
}: BlobImageProps) {
  const hasDirectImage = image !== undefined;
  const fetchedImage = useLiveQuery(
    () =>
      !hasDirectImage && imageId ? db.images.get(imageId) : undefined,
    [hasDirectImage, imageId]
  );

  const targetImage = image ?? fetchedImage;
  const targetBlob = targetImage
    ? useThumbnail
      ? targetImage.thumbnailBlob
      : targetImage.blob
    : null;

  const [blobUrlState, setBlobUrlState] = useState<{
    blob: Blob;
    url: string;
  } | null>(null);

  useEffect(() => {
    if (!targetBlob) return;
    const objectUrl = URL.createObjectURL(targetBlob);
    setBlobUrlState({ blob: targetBlob, url: objectUrl });
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [targetBlob]);

  const resolvedUrl =
    targetBlob && blobUrlState?.blob === targetBlob ? blobUrlState.url : null;

  if (!resolvedUrl) {
    return <>{fallback}</>;
  }

  return (
    <img src={resolvedUrl} alt={alt} className={className} loading="lazy" />
  );
}
