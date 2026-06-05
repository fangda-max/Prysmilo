"use client";

import { useEffect, useMemo, useState } from "react";

import { getLocalImageThumbnailUrl, normalizeLocalImageUrl } from "@/lib/image-url";
import { cn } from "@/lib/utils";

type ImageThumbnailProps = {
  src: string;
  thumbnailSrc?: string;
  alt?: string;
  className?: string;
  imageClassName?: string;
};

export function getImageThumbnailUrl(src: string) {
  return getLocalImageThumbnailUrl(src);
}

export function ImageThumbnail({ src, thumbnailSrc, alt = "", className, imageClassName }: ImageThumbnailProps) {
  const fallbackSrc = useMemo(() => normalizeLocalImageUrl(src), [src]);
  const initialSrc = useMemo(() => (thumbnailSrc ? normalizeLocalImageUrl(thumbnailSrc) : getImageThumbnailUrl(src)), [src, thumbnailSrc]);
  const [currentSrc, setCurrentSrc] = useState(initialSrc);

  useEffect(() => {
    setCurrentSrc(initialSrc);
  }, [initialSrc]);

  return (
    <span className={cn("block overflow-hidden bg-stone-100", className)}>
      <img
        src={currentSrc}
        alt={alt}
        className={cn("h-full w-full object-cover", imageClassName)}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (currentSrc !== fallbackSrc) {
            setCurrentSrc(fallbackSrc);
          }
        }}
      />
    </span>
  );
}
