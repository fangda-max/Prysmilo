"use client";

import { useState, type CSSProperties } from "react";
import { Clock3, Download, LoaderCircle, RotateCcw, Sparkles, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { normalizeLocalImageUrl } from "@/lib/image-url";
import { usePreferences } from "@/lib/preferences";
import type { ImageConversation, ImageTurnStatus, StoredImage, StoredReferenceImage } from "@/store/image-conversations";

export type ImageLightboxItem = {
  id: string;
  src: string;
  sizeLabel?: string;
  dimensions?: string;
};

type ImageResultsProps = {
  selectedConversation: ImageConversation | null;
  onOpenLightbox: (images: ImageLightboxItem[], index: number) => void;
  onContinueEdit: (conversationId: string, image: StoredImage | StoredReferenceImage) => void;
  onDeletePrompt: (conversationId: string, turnId: string) => void;
  onDeleteResults: (conversationId: string, turnId: string) => void;
  onReuseTurnConfig: (conversationId: string, turnId: string) => void | Promise<void>;
  onRegenerateTurn: (conversationId: string, turnId: string) => void | Promise<void>;
  onRetryImage: (conversationId: string, turnId: string, imageId: string) => void | Promise<void>;
  formatConversationTime: (value: string) => string;
};

function getStoredImageSrc(image: StoredImage) {
  if (image.b64_json) {
    return `data:image/png;base64,${image.b64_json}`;
  }
  return normalizeLocalImageUrl(image.url || "");
}

async function downloadStoredImage(image: StoredImage, index: number) {
  let blob: Blob;
  if (image.b64_json) {
    const binary = atob(image.b64_json);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    blob = new Blob([bytes], { type: "image/png" });
  } else if (image.url) {
    const res = await fetch(normalizeLocalImageUrl(image.url));
    blob = await res.blob();
  } else {
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `image-${index + 1}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ImageResults({
  selectedConversation,
  onOpenLightbox,
  onContinueEdit,
  onDeletePrompt,
  onDeleteResults,
  onReuseTurnConfig,
  onRegenerateTurn,
  onRetryImage,
  formatConversationTime,
}: ImageResultsProps) {
  const { language, text } = usePreferences();
  const [imageDimensions, setImageDimensions] = useState<Record<string, string>>({});

  const updateImageDimensions = (id: string, width: number, height: number) => {
    const dimensions = formatImageDimensions(width, height);
    setImageDimensions((current) => {
      if (current[id] === dimensions) {
        return current;
      }
      return { ...current, [id]: dimensions };
    });
  };

  if (!selectedConversation) {
    return (
      <div className="flex h-full min-h-[260px] items-center justify-center text-center sm:min-h-[420px]">
        <div className="w-full max-w-4xl">
          <h1
            className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl md:text-5xl"
            style={{
              fontFamily: '"Palatino Linotype","Book Antiqua","URW Palladio L","Times New Roman",serif',
            }}
          >
            {text.image.heroTitle}
          </h1>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-4 sm:gap-5">
      {selectedConversation.turns.map((turn, turnIndex) => {
        const referenceLightboxImages = turn.referenceImages.map((image, index) => ({
          id: `${turn.id}-reference-${index}`,
          src: image.dataUrl,
        }));
        const successfulTurnImages = turn.images.flatMap((image) => {
          const src = image.status === "success" ? getStoredImageSrc(image) : "";
          return src
            ? [
                {
                  id: image.id,
                  src,
                  sizeLabel: image.b64_json ? formatBase64ImageSize(image.b64_json) : undefined,
                  dimensions: imageDimensions[image.id],
                },
              ]
            : [];
        });

        return (
          <div
            key={turn.id}
            className="rounded-lg border border-slate-200/80 bg-white/72 p-3 shadow-[0_18px_48px_-42px_rgba(15,23,42,0.42)] dark:border-white/[0.10] dark:bg-white/[0.025] sm:p-4"
          >
            {!turn.promptDeleted ? (
              <div className="mb-4 text-[14px] leading-6 text-foreground sm:text-[15px] sm:leading-7">
                <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-muted-foreground sm:gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                      {language === "zh" ? `第 ${turnIndex + 1} 轮` : `Turn ${turnIndex + 1}`}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                      {turn.mode === "edit" ? (language === "zh" ? "编辑图" : "Image edit") : (language === "zh" ? "文生图" : "Text to image")}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                      {getTurnStatusLabel(turn.status, language)}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">
                      {formatConversationTime(turn.createdAt)}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onReuseTurnConfig(selectedConversation.id, turn.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-cyan-500/35 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-cyan-200/[0.10]"
                    >
                      {language === "zh" ? "复用配置" : "Reuse settings"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePrompt(selectedConversation.id, turn.id)}
                      className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-400/10 dark:hover:text-rose-200"
                      aria-label={language === "zh" ? "删除提示词记录" : "Delete prompt"}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>
                <div className="whitespace-pre-wrap break-words border-l-2 border-cyan-500/35 pl-3 text-left text-slate-900 dark:text-slate-100">
                  {turn.prompt}
                </div>
              </div>
            ) : null}

            {!turn.resultsDeleted ? (
              <div>
                <div className="w-full">
                  {turn.referenceImages.length > 0 ? (
                    <div className="mb-4">
                      <div className="mb-3 text-xs font-semibold text-muted-foreground">{language === "zh" ? "本轮参考图" : "Reference images"}</div>
                      <div className="flex flex-wrap gap-3">
                        {turn.referenceImages.map((image, index) => (
                          <div key={`${turn.id}-${image.name}-${index}`} className="flex flex-col items-start gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenLightbox(referenceLightboxImages, index)}
                              className="group relative h-24 w-24 overflow-hidden rounded-md border border-slate-200 bg-slate-50 text-left transition hover:border-cyan-400/45 dark:border-white/[0.10] dark:bg-white/[0.04]"
                              aria-label={`${language === "zh" ? "预览参考图" : "Preview reference"} ${image.name || index + 1}`}
                            >
                              <img
                                src={image.dataUrl}
                                alt={image.name || `${language === "zh" ? "Reference" : "Reference"} ${index + 1}`}
                                className="absolute inset-0 h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                              />
                            </button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="rounded-full border-slate-200 bg-white text-slate-700 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-cyan-200/[0.10]"
                              onClick={() => onContinueEdit(selectedConversation.id, image)}
                            >
                              <Sparkles className="size-4" />
                              {language === "zh" ? "加入编辑" : "Edit from this"}
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground sm:gap-2 sm:text-xs">
                      <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">{language === "zh" ? `${turn.count} 张` : `${turn.count} images`}</span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">{getTurnStatusLabel(turn.status, language)}</span>
                    {turn.status === "queued" ? (
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-700 dark:bg-amber-400/10 dark:text-amber-200">
                        {language === "zh" ? "等待当前对话中的前序任务完成" : "Waiting for earlier tasks in this conversation"}
                      </span>
                    ) : null}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => void onRegenerateTurn(selectedConversation.id, turn.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 transition hover:border-cyan-500/35 hover:bg-cyan-50 hover:text-slate-900 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-cyan-200/[0.10] dark:hover:text-white"
                      >
                        <RotateCcw className="size-3" />
                        {language === "zh" ? "全部重新生成" : "Regenerate all"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteResults(selectedConversation.id, turn.id)}
                        className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-400/10 dark:hover:text-rose-200"
                        aria-label={language === "zh" ? "删除生成结果" : "Delete results"}
                      >
                        <Trash2 className="size-3" />
                      </button>
                    </div>
                  </div>

                  <div
                    className={
                      turn.images.length === 1
                        ? "mx-auto grid w-full max-w-[520px] grid-cols-1 gap-3"
                        : "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3"
                    }
                  >
                    {turn.images.map((image, index) => {
                      const imageSrc = image.status === "success" ? getStoredImageSrc(image) : "";
                      if (image.status === "success" && imageSrc) {
                        const currentIndex = successfulTurnImages.findIndex((item) => item.id === image.id);
                        const sizeLabel = image.b64_json ? formatBase64ImageSize(image.b64_json) : "";
                        const dimensions = imageDimensions[image.id];
                        const imageMeta = [sizeLabel, dimensions].filter(Boolean).join(" · ");

                        return (
                          <div
                            key={image.id}
                            className="min-w-0"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenLightbox(successfulTurnImages, currentIndex)}
                              className="group block w-full cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-slate-50/80 transition hover:border-cyan-400/45 dark:border-white/[0.10] dark:bg-white/[0.04]"
                              style={getAspectStyle(turn.size)}
                            >
                              <img
                                src={imageSrc}
                                alt={`Generated result ${index + 1}`}
                                className="block h-full w-full object-cover transition duration-200 group-hover:brightness-90"
                                onLoad={(event) => {
                                  updateImageDimensions(
                                    image.id,
                                    event.currentTarget.naturalWidth,
                                    event.currentTarget.naturalHeight,
                                  );
                                }}
                              />
                            </button>
                            <div className="flex flex-col gap-1 px-0.5 py-2 text-[10px] sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-2 sm:py-2.5 sm:text-xs">
                              <div className="min-w-0 text-muted-foreground">
                                <span>{language === "zh" ? `结果 ${index + 1}` : `Result ${index + 1}`}</span>
                                {imageMeta ? <span className="block text-muted-foreground/80 sm:ml-2 sm:inline">{imageMeta}</span> : null}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 w-7 rounded-full border-slate-200 bg-white px-0 text-[10px] text-slate-700 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-cyan-200/[0.10] sm:h-8 sm:w-fit sm:px-3 sm:text-xs"
                                  onClick={() => onContinueEdit(selectedConversation.id, image)}
                                  aria-label={language === "zh" ? "加入编辑" : "Edit from this"}
                                >
                                  <Sparkles className="size-3 sm:size-4" />
                                  <span className="hidden sm:inline">{language === "zh" ? "加入编辑" : "Edit"}</span>
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 w-7 rounded-full border-slate-200 bg-white px-0 text-[10px] text-slate-700 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-cyan-200/[0.10] sm:h-8 sm:w-fit sm:px-3 sm:text-xs"
                                  onClick={() => void downloadStoredImage(image, index)}
                                  aria-label={language === "zh" ? "下载" : "Download"}
                                >
                                  <Download className="size-3 sm:size-4" />
                                  <span className="hidden sm:inline">{language === "zh" ? "下载" : "Download"}</span>
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      if (image.status === "error") {
                        return (
                          <div
                            key={image.id}
                            className="min-w-0 overflow-hidden rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-500/25 dark:bg-rose-400/10"
                            style={getAspectStyle(turn.size)}
                          >
                            <div className="flex h-full min-h-16 flex-col items-center justify-center gap-1.5 px-2 py-2 text-center text-[11px] leading-4 text-rose-700 dark:text-rose-200 sm:gap-3 sm:px-6 sm:py-8 sm:text-sm sm:leading-6">
                              <span className="line-clamp-2 sm:line-clamp-none">{image.error || (language === "zh" ? "生成失败" : "Generation failed")}</span>
                              <button
                                type="button"
                                onClick={() => void onRetryImage(selectedConversation.id, turn.id, image.id)}
                                className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-rose-700 shadow-sm transition hover:bg-rose-100 dark:bg-white/[0.08] dark:text-rose-200 dark:hover:bg-rose-400/15 sm:px-3 sm:text-xs"
                              >
                                {language === "zh" ? "重新生成这一张" : "Retry this image"}
                              </button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={image.id}
                          className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 dark:border-white/[0.10] dark:bg-white/[0.04]"
                          style={getAspectStyle(turn.size)}
                        >
                          <div className="flex h-full flex-col items-center justify-center gap-1.5 px-2 py-3 text-center text-muted-foreground sm:gap-3 sm:px-6 sm:py-8">
                            <div className="rounded-full bg-white p-2 shadow-sm dark:bg-white/[0.08] sm:p-3">
                              {turn.status === "queued" ? (
                                <Clock3 className="size-4 sm:size-5" />
                              ) : (
                                <LoaderCircle className="size-4 animate-spin sm:size-5" />
                              )}
                            </div>
                            <p className="text-[10px] leading-4 sm:text-sm">{turn.status === "queued" ? (language === "zh" ? "排队中" : "Queued") : (language === "zh" ? "处理中" : "Processing")}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {turn.status === "error" && turn.error ? (
                    <div className="mt-4 border-l-2 border-amber-300 bg-amber-50/70 px-4 py-3 text-sm leading-6 text-amber-700">
                      {turn.error}
                    </div>
                  ) : null}

                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function getTurnStatusLabel(status: ImageTurnStatus, language: "en" | "zh") {
  if (status === "queued") {
    return language === "zh" ? "排队中" : "Queued";
  }
  if (status === "generating") {
    return language === "zh" ? "处理中" : "Processing";
  }
  if (status === "success") {
    return language === "zh" ? "已完成" : "Completed";
  }
  return language === "zh" ? "失败" : "Failed";
}

function formatBase64ImageSize(base64: string) {
  const normalized = base64.replace(/\s/g, "");
  const padding = normalized.endsWith("==") ? 2 : normalized.endsWith("=") ? 1 : 0;
  const bytes = Math.max(0, Math.floor((normalized.length * 3) / 4) - padding);

  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

function formatImageDimensions(width: number, height: number) {
  return `${width} x ${height}`;
}

function getAspectStyle(size: string): CSSProperties {
  return { aspectRatio: getAspectRatio(size) };
}

function getAspectRatio(size: string) {
  const normalized = String(size || "").trim();
  const resolution = normalized.match(/^(\d+)\s*[xX×]\s*(\d+)$/);
  if (resolution) {
    return `${Number(resolution[1]) || 1} / ${Number(resolution[2]) || 1}`;
  }
  const ratio = normalized.match(/^(\d+)\s*:\s*(\d+)$/);
  if (ratio) {
    return `${Number(ratio[1]) || 1} / ${Number(ratio[2]) || 1}`;
  }
  return "1 / 1";
}
