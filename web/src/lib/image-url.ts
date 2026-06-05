"use client";

export function normalizeLocalImageUrl(src: string) {
  if (!src || src.startsWith("data:") || typeof window === "undefined") {
    return src;
  }
  try {
    const url = new URL(src, window.location.href);
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost") {
      url.protocol = window.location.protocol;
      url.hostname = window.location.hostname;
      url.port = window.location.port;
      return `${url.pathname}${url.search}${url.hash}`;
    }
    return src;
  } catch {
    return src;
  }
}

export function getLocalImageThumbnailUrl(src: string) {
  const normalized = normalizeLocalImageUrl(src);
  const marker = "/images/";
  const index = normalized.indexOf(marker);
  if (index < 0) return normalized;
  return `${normalized.slice(0, index)}/image-thumbnails/${normalized.slice(index + marker.length)}`;
}
