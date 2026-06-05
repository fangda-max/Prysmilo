"use client";

import { Copy, ExternalLink, ImagePlus, LoaderCircle, Search, WandSparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  fetchPromptExampleCacheStatus,
  fetchPromptExamples,
  syncPromptExampleImageArchive,
  type PromptExample,
  type PromptExampleArchiveSyncStatus,
  type PromptExampleImageCacheStatus,
} from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

type PromptExamplesDialogProps = {
  open: boolean;
  canSyncArchive?: boolean;
  onOpenChange: (open: boolean) => void;
  onUsePrompt: (prompt: string) => void | Promise<void>;
  onCopyPrompt: (prompt: string) => void | Promise<void>;
  onAddReference: (example: PromptExample) => void | Promise<void>;
};

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Posters: ["poster", "posters", "海报"],
  Cities: ["city", "cities", "城市", "urban"],
  People: ["people", "portrait", "人物", "人像", "girl", "woman"],
  Illustration: ["illustration", "illustrations", "插画", "anime", "动漫"],
  Guofeng: ["guofeng", "国风", "古风", "中国风", "水墨"],
};

const CATEGORY_OPTIONS = ["All", ...Object.keys(CATEGORY_KEYWORDS)];
const DEFAULT_VISIBLE_TAG_COUNT = 8;

function categoryLabel(category: string, zh: boolean) {
  if (!zh) {
    return category;
  }
  return {
    All: "全部",
    Posters: "海报",
    Cities: "城市",
    People: "人物",
    Illustration: "插画",
    Guofeng: "国风",
  }[category] || category;
}

function normalizeText(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

function promptExcerpt(value: string, limit = 128) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) {
    return normalized;
  }
  return `${normalized.slice(0, limit - 3).trim()}...`;
}

function matchesCategory(item: PromptExample, category: string) {
  if (category === "All") {
    return true;
  }
  const keywords = CATEGORY_KEYWORDS[category] || [];
  const haystack = normalizeText([
    item.title,
    item.username,
    item.prompt,
    ...(item.tags || []),
  ].join(" "));
  return keywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
}

function searchableText(item: PromptExample) {
  return normalizeText([
    item.title,
    item.username,
    item.post_number,
    item.prompt,
    ...(item.tags || []),
  ].join(" "));
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0 MB";
  }
  if (value >= 1024 * 1024 * 1024) {
    return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function archiveStatusText(status: PromptExampleArchiveSyncStatus | null, zh: boolean) {
  if (!status) return "";
  if (status.status === "queued") return zh ? "等待同步" : "Queued";
  if (status.status === "success") return zh ? "同步完成" : "Synced";
  if (status.status === "error") return zh ? "同步失败" : "Sync failed";
  if (status.status === "downloading" || status.status === "extracting") {
    const downloaded = Number(status.downloaded_bytes || 0);
    const total = Number(status.total_bytes || 0);
    const currentPart = Number(status.current_part || 0);
    const totalParts = Number(status.total_parts || 0);
    const partText = totalParts > 1 && currentPart > 0
      ? ` ${zh ? "分包" : "part"} ${currentPart}/${totalParts}`
      : "";
    const action = status.status === "extracting" ? (zh ? "解压中" : "Extracting") : (zh ? "下载中" : "Downloading");
    if (total > 0) {
      return `${action}${partText} ${Math.min(100, Math.round((downloaded / total) * 100))}%`;
    }
    return `${action}${partText} ${formatBytes(downloaded)}`;
  }
  return zh ? "未同步" : "Idle";
}

function ExampleImage({
  item,
  className,
  mode = "cover",
}: {
  item: PromptExample;
  className?: string;
  mode?: "cover" | "contain";
}) {
  const remoteSrc = mode === "contain"
    ? item.image_url || item.thumb_url || ""
    : item.thumb_url || item.image_url || "";
  const localSrc = item.local_image_url || item.cached_image_url || item.cached_thumb_url || "";
  const [src, setSrc] = useState(remoteSrc || localSrc);

  useEffect(() => {
    setSrc(remoteSrc || localSrc);
  }, [item.id, localSrc, remoteSrc]);

  return (
    <img
      src={src}
      alt={item.title}
      loading="lazy"
      onError={() => setSrc((current) => (current && current !== localSrc ? localSrc : ""))}
      className={cn(
        "h-full w-full bg-muted",
        mode === "cover" ? "object-cover" : "object-contain",
        !src && "opacity-0",
        className,
      )}
    />
  );
}

export function PromptExamplesDialog({
  open,
  canSyncArchive = false,
  onOpenChange,
  onUsePrompt,
  onCopyPrompt,
  onAddReference,
}: PromptExamplesDialogProps) {
  const { language } = usePreferences();
  const zh = language === "zh";
  const [items, setItems] = useState<PromptExample[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [staleMessage, setStaleMessage] = useState("");
  const [cacheStatus, setCacheStatus] = useState<PromptExampleImageCacheStatus | null>(null);
  const [archiveStatus, setArchiveStatus] = useState<PromptExampleArchiveSyncStatus | null>(null);
  const [syncingArchive, setSyncingArchive] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [activeTag, setActiveTag] = useState("");
  const [showAllTags, setShowAllTags] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) || items[0] || null,
    [items, selectedId],
  );

  const loadItems = async () => {
    setLoading(true);
    setError("");
    setStaleMessage("");
    try {
      const payload = await fetchPromptExamples();
      setItems(payload.items);
      setCacheStatus(payload.image_cache || null);
      setArchiveStatus(payload.archive_sync || null);
      if (!selectedId && payload.items[0]) {
        setSelectedId(payload.items[0].id);
      }
      if (payload.stale) {
        const sourceText = payload.source === "disk"
          ? (zh ? "本地缓存" : "local cache")
          : (zh ? "内存缓存" : "memory cache");
        setStaleMessage(payload.error || (zh ? `示例库暂时不可用，已显示${sourceText}` : `Showing ${sourceText}`));
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : zh ? "示例加载失败" : "Failed to load examples");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && items.length === 0 && !loading) {
      void loadItems();
    }
  }, [open]);

  useEffect(() => {
    if (!open || items.length === 0) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const payload = await fetchPromptExampleCacheStatus();
        setCacheStatus(payload.image_cache);
        setArchiveStatus(payload.archive_sync);
      } catch {
        // Cache status is decorative; keep the dialog usable if it fails.
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [items.length, open]);

  const popularTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const tag of item.tags || []) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag);
  }, [items]);
  const visibleTags = showAllTags ? popularTags : popularTags.slice(0, DEFAULT_VISIBLE_TAG_COUNT);
  const hasActiveFilters = category !== "All" || Boolean(activeTag) || Boolean(query.trim());

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalizeText(query);
    return items.filter((item) => {
      if (!matchesCategory(item, category)) {
        return false;
      }
      if (activeTag && !(item.tags || []).some((tag) => tag.toLowerCase() === activeTag.toLowerCase())) {
        return false;
      }
      return !normalizedQuery || searchableText(item).includes(normalizedQuery);
    });
  }, [activeTag, category, items, query]);

  useEffect(() => {
    if (filteredItems.length > 0 && !filteredItems.some((item) => item.id === selectedId)) {
      setSelectedId(filteredItems[0].id);
    }
  }, [filteredItems, selectedId]);

  const clearFilters = () => {
    setQuery("");
    setCategory("All");
    setActiveTag("");
    setShowAllTags(false);
  };

  const handleSyncArchive = async () => {
    setSyncingArchive(true);
    setError("");
    try {
      const payload = await syncPromptExampleImageArchive();
      setCacheStatus(payload.image_cache);
      setArchiveStatus(payload.archive_sync);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : zh ? "同步本地图片失败" : "Failed to sync local images");
    } finally {
      setSyncingArchive(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(92dvh,860px)] w-[min(96vw,1320px)] max-w-none grid-rows-none flex-col gap-0 overflow-hidden border-slate-200 bg-white p-0 dark:border-white/[0.10] dark:bg-[#07111f]">
        <DialogHeader className="border-b border-slate-200 bg-slate-50/70 px-4 py-4 dark:border-white/[0.10] dark:bg-white/[0.03] sm:px-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <DialogTitle className="text-lg sm:text-xl">
                {zh ? "本地示例库" : "Prompt Examples"}
              </DialogTitle>
              <DialogDescription className="mt-1">
                {zh ? "浏览内置图片提示词，复制或填入当前输入框。" : "Browse reusable image prompts and references."}
              </DialogDescription>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={zh ? "搜索提示词、作者、标签、楼层..." : "Search prompts, creators, tags, floors..."}
                className="h-10 rounded-lg border-slate-200 bg-white pl-9 text-slate-900 placeholder:text-slate-400 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
            {cacheStatus ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-300">
                <span className="font-semibold text-foreground">
                  {zh ? "图片缓存" : "Image cache"}
                </span>
                <Badge variant={cacheStatus.running ? "warning" : "success"}>
                  {cacheStatus.cached} / {cacheStatus.total || items.length}
                </Badge>
                <span>{formatBytes(cacheStatus.bytes)}</span>
                {cacheStatus.running ? (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-200">
                    <LoaderCircle className="size-3 animate-spin" />
                    {zh ? "后台缓存中" : "Caching"}
                  </span>
                ) : null}
                {cacheStatus.failed > 0 ? (
                  <span className="text-rose-600 dark:text-rose-300">
                    {zh ? `失败 ${cacheStatus.failed}` : `Failed ${cacheStatus.failed}`}
                  </span>
                ) : null}
                {archiveStatus ? (
                  <span className={archiveStatus.status === "error" ? "text-rose-600 dark:text-rose-300" : "text-muted-foreground"}>
                    {archiveStatusText(archiveStatus, zh)}
                  </span>
                ) : null}
                {canSyncArchive ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ml-auto h-8 rounded-lg border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50 dark:border-white/[0.10] dark:bg-white/[0.05] dark:text-slate-200"
                    disabled={Boolean(archiveStatus?.running) || syncingArchive}
                    onClick={() => void handleSyncArchive()}
                  >
                    {(archiveStatus?.running || syncingArchive) ? <LoaderCircle className="size-3 animate-spin" /> : null}
                    {zh ? "同步本地图片" : "Sync Images"}
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-white/[0.10] dark:bg-white/[0.05]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {zh ? "分类" : "Categories"}
                </div>
                <div className="text-xs text-muted-foreground">
                  {filteredItems.length} / {items.length}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {CATEGORY_OPTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={cn(
                      "inline-flex h-9 min-w-0 items-center justify-center rounded-lg border px-2 text-sm font-semibold transition",
                      category === item
                        ? "border-cyan-500/45 bg-cyan-500/10 text-cyan-800 dark:border-cyan-300/30 dark:bg-cyan-300/10 dark:text-cyan-100"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-white/[0.10] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white",
                    )}
                    onClick={() => setCategory(item)}
                  >
                    <span className="truncate">{categoryLabel(item, zh)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-white/[0.10] dark:bg-white/[0.05]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {zh ? "热门标签" : "Popular Tags"}
                </div>
                {popularTags.length > DEFAULT_VISIBLE_TAG_COUNT ? (
                  <button
                    type="button"
                    className="text-xs font-semibold text-cyan-700 hover:text-cyan-600 dark:text-cyan-200"
                    onClick={() => setShowAllTags((current) => !current)}
                  >
                    {showAllTags ? (zh ? "收起" : "Less") : zh ? `更多 ${popularTags.length - DEFAULT_VISIBLE_TAG_COUNT}` : `More ${popularTags.length - DEFAULT_VISIBLE_TAG_COUNT}`}
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {visibleTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={cn(
                      "inline-flex h-8 max-w-[9rem] items-center rounded-full border px-3 text-xs font-semibold transition",
                      activeTag === tag
                        ? "border-amber-500/45 bg-amber-400/15 text-amber-800 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-white/[0.10] dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white",
                    )}
                    onClick={() => setActiveTag((current) => (current === tag ? "" : tag))}
                  >
                    <span className="truncate">{tag}</span>
                  </button>
                ))}
                {popularTags.length === 0 ? (
                  <span className="text-sm text-muted-foreground">{zh ? "暂无标签" : "No tags yet"}</span>
                ) : null}
              </div>
            </div>

            {hasActiveFilters ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-xs dark:border-cyan-300/20 dark:bg-cyan-300/10">
                <span className="font-semibold text-cyan-800 dark:text-cyan-100">
                  {zh ? "当前筛选" : "Active"}
                </span>
                {category !== "All" ? (
                  <Badge variant="info">{categoryLabel(category, zh)}</Badge>
                ) : null}
                {activeTag ? <Badge variant="warning">{activeTag}</Badge> : null}
                {query.trim() ? <Badge variant="outline">{query.trim()}</Badge> : null}
                <button
                  type="button"
                  className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  onClick={clearFilters}
                >
                  <X className="size-3.5" />
                  {zh ? "清除" : "Clear"}
                </button>
              </div>
            ) : null}
          </div>
        </DialogHeader>

        {error ? (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
            {error}
          </div>
        ) : loading && items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            {zh ? "正在加载示例..." : "Loading examples..."}
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px]">
            <section className="min-h-0 overflow-y-auto border-b border-slate-200 bg-slate-50/40 p-3 dark:border-white/[0.10] dark:bg-white/[0.015] lg:border-b-0 lg:border-r sm:p-4">
              {staleMessage ? (
                <div className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-100">
                  {staleMessage}
                </div>
              ) : null}
              {filteredItems.length === 0 ? (
                <div className="flex min-h-[280px] items-center justify-center text-sm text-muted-foreground">
                  {zh ? "没有匹配的示例" : "No matching examples"}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {filteredItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cn(
                        "group overflow-hidden rounded-lg border bg-white text-left transition hover:-translate-y-0.5 hover:border-cyan-400/45 hover:shadow-lg dark:bg-white/[0.04]",
                        selected?.id === item.id ? "border-cyan-500/60 ring-2 ring-cyan-500/15 dark:border-cyan-300/55 dark:ring-cyan-300/15" : "border-slate-200 dark:border-white/[0.10]",
                      )}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-muted">
                        <ExampleImage item={item} className="transition duration-300 group-hover:scale-[1.03]" />
                      </div>
                      <div className="space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>#{item.post_number}</span>
                          <span className="truncate">@{item.username}</span>
                        </div>
                        <div className="line-clamp-2 text-sm font-semibold text-foreground">{item.title}</div>
                        <div className="line-clamp-3 text-xs leading-5 text-muted-foreground">{promptExcerpt(item.prompt)}</div>
                        {item.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {item.tags.slice(0, 3).map((tag) => (
                              <Badge key={tag} variant="outline" className="px-1.5 py-0 text-[10px]">
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <aside className="min-h-0 overflow-y-auto bg-white p-4 dark:bg-[#07111f]">
              {selected ? (
                <div className="flex min-h-full flex-col gap-4">
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-white/[0.10] dark:bg-white/[0.04]">
                    <div className="h-[min(360px,48vh)]">
                      <ExampleImage item={selected} mode="contain" />
                    </div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground">{selected.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      #{selected.post_number} · @{selected.username}
                    </div>
                  </div>
                  {selected.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selected.tags.map((tag) => (
                        <Badge key={tag} variant="outline">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant={selected.image_cached ? "success" : "outline"}>
                      {selected.image_cached ? (zh ? "本地已缓存" : "Cached locally") : (zh ? "等待缓存" : "Pending cache")}
                    </Badge>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-white/[0.10] dark:bg-white/[0.04]">
                    <div className="mb-2 text-xs font-semibold text-muted-foreground">Prompt</div>
                    <p className="max-h-[260px] overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-foreground">
                      {selected.prompt}
                    </p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <Button className="h-10 rounded-lg" onClick={() => void onUsePrompt(selected.prompt)}>
                      <WandSparkles className="size-4" />
                      {zh ? "使用提示词" : "Use Prompt"}
                    </Button>
                    <Button variant="outline" className="h-10 rounded-lg" onClick={() => void onCopyPrompt(selected.prompt)}>
                      <Copy className="size-4" />
                      {zh ? "复制" : "Copy"}
                    </Button>
                    <Button variant="outline" className="h-10 rounded-lg" onClick={() => void onAddReference(selected)}>
                      <ImagePlus className="size-4" />
                      {zh ? "加入参考图" : "Add Reference"}
                    </Button>
                    {selected.post_url ? (
                      <Button variant="outline" className="h-10 rounded-lg" asChild>
                        <a href={selected.post_url} target="_blank" rel="noreferrer">
                          <ExternalLink className="size-4" />
                          {zh ? "打开来源" : "Source"}
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

