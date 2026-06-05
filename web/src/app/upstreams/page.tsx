"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  LoaderCircle,
  Pencil,
  Plus,
  PlugZap,
  RefreshCcw,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { ModelSelect } from "@/components/model-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  activateUpstream,
  createUpstream,
  deleteUpstream,
  fetchUpstreams,
  previewUpstreamModels,
  refreshUpstreamModels,
  testUpstream,
  updateUpstream,
  type Upstream,
  type UpstreamModel,
} from "@/lib/api";
import {
  buildCatalogModels,
  filterCatalogModels,
  getAvailableImageModels,
  getAvailableTextModels,
  getModelScope,
  sortCatalogModels,
  summarizeModelEndpoints,
  type CatalogModel,
  type ModelScope,
} from "@/lib/model-catalog";
import { cn } from "@/lib/utils";
import { useAuthGuard } from "@/lib/use-auth-guard";

type FormState = {
  id: string;
  name: string;
  base_url: string;
  api_key: string;
  default_image_model: string;
  default_text_model: string;
  enabled: boolean;
};

const emptyForm: FormState = {
  id: "",
  name: "",
  base_url: "",
  api_key: "",
  default_image_model: "",
  default_text_model: "",
  enabled: true,
};

const scopeLabels: Record<ModelScope, string> = {
  all: "全部",
  text: "对话",
  image: "图片",
};

function formFromItem(item: Upstream): FormState {
  return {
    id: item.id,
    name: item.name,
    base_url: item.base_url,
    api_key: "",
    default_image_model: item.default_image_model || "",
    default_text_model: item.default_text_model || "",
    enabled: item.enabled,
  };
}

function catalogFromModels(models: UpstreamModel[], upstream: Pick<Upstream, "id" | "name">): CatalogModel[] {
  return sortCatalogModels(
    models.map((model) => ({
      ...model,
      upstream_id: upstream.id,
      upstream_name: upstream.name,
    })),
  );
}

function pickModelValue(current: string, options: CatalogModel[], fallback = "") {
  if (current && options.some((option) => option.id === current)) {
    return current;
  }
  return options[0]?.id || current || fallback;
}

function formatModelTime(value?: string | null) {
  if (!value) {
    return "未刷新";
  }
  return value;
}

export default function UpstreamsPage() {
  const { isCheckingAuth, session } = useAuthGuard(["admin"]);
  const [items, setItems] = useState<Upstream[]>([]);
  const [activeId, setActiveId] = useState("");
  const [form, setForm] = useState<FormState>(emptyForm);
  const [previewModels, setPreviewModels] = useState<UpstreamModel[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [testingId, setTestingId] = useState("");
  const [refreshingId, setRefreshingId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [modelQuery, setModelQuery] = useState("");
  const [modelScope, setModelScope] = useState<ModelScope>("all");
  const [modelSourceId, setModelSourceId] = useState("");

  const editing = Boolean(form.id);
  const activeItem = useMemo(() => items.find((item) => item.id === activeId), [activeId, items]);
  const editingItem = useMemo(() => items.find((item) => item.id === form.id) || null, [form.id, items]);
  const panelSourceItem = useMemo(
    () => items.find((item) => item.id === (modelSourceId || form.id || activeId)) || activeItem || items[0] || null,
    [activeId, activeItem, form.id, items, modelSourceId],
  );

  const previewCatalog = useMemo(
    () => catalogFromModels(previewModels, { id: "preview", name: form.name.trim() || "预览上游" }),
    [form.name, previewModels],
  );
  const formCatalog = useMemo(() => {
    if (previewCatalog.length > 0) {
      return previewCatalog;
    }
    return editingItem ? catalogFromModels(editingItem.models || [], editingItem) : [];
  }, [editingItem, previewCatalog]);
  const formImageModels = useMemo(() => getAvailableImageModels({
    ...(editingItem || {
      id: "preview",
      name: form.name.trim() || "预览上游",
      base_url: form.base_url,
      api_key: "",
      has_api_key: Boolean(form.api_key),
      default_image_model: form.default_image_model,
      default_text_model: form.default_text_model,
      enabled: form.enabled,
      active: false,
    }),
    models: formCatalog,
  } as Upstream), [editingItem, form, formCatalog]);
  const formTextModels = useMemo(() => getAvailableTextModels({
    ...(editingItem || {
      id: "preview",
      name: form.name.trim() || "预览上游",
      base_url: form.base_url,
      api_key: "",
      has_api_key: Boolean(form.api_key),
      default_image_model: form.default_image_model,
      default_text_model: form.default_text_model,
      enabled: form.enabled,
      active: false,
    }),
    models: formCatalog,
  } as Upstream), [editingItem, form, formCatalog]);

  const panelCatalog = useMemo(() => {
    if (previewCatalog.length > 0) {
      return previewCatalog;
    }
    return panelSourceItem ? buildCatalogModels([panelSourceItem]) : [];
  }, [panelSourceItem, previewCatalog]);
  const visibleModels = useMemo(() => {
    const filtered = filterCatalogModels(panelCatalog, modelScope);
    const query = modelQuery.trim().toLowerCase();
    if (!query) {
      return filtered;
    }
    return filtered.filter((model) =>
      [
        model.id,
        model.object,
        model.owned_by,
        model.upstream_name,
        summarizeModelEndpoints(model),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [modelQuery, modelScope, panelCatalog]);

  const load = async () => {
    setIsLoading(true);
    try {
      const data = await fetchUpstreams();
      setItems(data.items);
      setActiveId(data.active_upstream_id);
      setModelSourceId((current) => current || data.active_upstream_id || data.items[0]?.id || "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载上游配置失败");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!session || session.role !== "admin") return;
    void load();
  }, [session]);

  const resetForm = () => {
    setForm(emptyForm);
    setPreviewModels([]);
  };

  const preview = async () => {
    if (!form.base_url.trim() || !form.api_key.trim()) {
      toast.error(editing ? "预览新模型需要填写新的 API Key；已保存的上游请使用刷新模型" : "请先填写 Base URL 和 API Key");
      return;
    }
    setIsPreviewing(true);
    try {
      const data = await previewUpstreamModels(form.base_url.trim(), form.api_key.trim());
      setPreviewModels(data.models);
      const catalog = catalogFromModels(data.models, { id: "preview", name: form.name.trim() || "预览上游" });
      const imageOptions = getAvailableImageModels({ ...(editingItem || {}), id: "preview", name: "预览上游", models: catalog } as Upstream);
      const textOptions = getAvailableTextModels({ ...(editingItem || {}), id: "preview", name: "预览上游", models: catalog } as Upstream);
      setForm((current) => ({
        ...current,
        default_image_model: pickModelValue(current.default_image_model, imageOptions),
        default_text_model: pickModelValue(current.default_text_model, textOptions),
      }));
      if (data.result.ok) {
        toast.success(`读取到 ${data.result.model_count} 个模型，用时 ${data.result.latency_ms} ms`);
      } else {
        toast.error(data.result.error || "模型预览失败");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "模型预览失败");
    } finally {
      setIsPreviewing(false);
    }
  };

  const save = async () => {
    if (!form.name.trim() || !form.base_url.trim()) {
      toast.error("请填写名称和 Base URL");
      return;
    }
    if (!editing && !form.api_key.trim()) {
      toast.error("新增上游需要填写 API Key");
      return;
    }
    if (!editing && formCatalog.length === 0) {
      toast.error("请先获取模型列表，再选择默认模型");
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        base_url: form.base_url.trim(),
        api_key: form.api_key.trim(),
        default_image_model: form.default_image_model.trim(),
        default_text_model: form.default_text_model.trim(),
        enabled: form.enabled,
      };
      const data = editing ? await updateUpstream(form.id, payload) : await createUpstream(payload);
      setItems(data.items);
      setActiveId(data.active_upstream_id);
      setModelSourceId(data.item?.id || data.active_upstream_id || "");
      resetForm();
      if (data.result && !data.result.ok) {
        toast.warning(`配置已保存，但模型刷新失败：${data.result.error || "未知错误"}`);
      } else {
        toast.success(editing ? "上游配置已更新，模型缓存已刷新" : "上游配置已创建，模型缓存已刷新");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存上游配置失败");
    } finally {
      setIsSaving(false);
    }
  };

  const activate = async (id: string) => {
    try {
      const data = await activateUpstream(id);
      setItems(data.items);
      setActiveId(data.active_upstream_id);
      setModelSourceId(id);
      toast.success("默认上游已切换");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "切换默认上游失败");
    }
  };

  const test = async (id: string) => {
    setTestingId(id);
    try {
      const data = await testUpstream(id);
      setItems(data.items);
      setActiveId(data.active_upstream_id);
      setModelSourceId(id);
      if (data.result.ok) {
        toast.success(`连接正常，读取到 ${data.result.model_count} 个模型，用时 ${data.result.latency_ms} ms`);
      } else {
        toast.error(data.result.error || "上游连接失败");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "测试上游失败");
    } finally {
      setTestingId("");
    }
  };

  const refresh = async (id: string) => {
    setRefreshingId(id);
    try {
      const data = await refreshUpstreamModels(id);
      setItems(data.items);
      setActiveId(data.active_upstream_id);
      setModelSourceId(id);
      if (data.result.ok) {
        toast.success(`模型列表已刷新：${data.result.model_count} 个模型`);
      } else {
        toast.error(data.result.error || "刷新模型失败");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "刷新模型失败");
    } finally {
      setRefreshingId("");
    }
  };

  const remove = async (id: string) => {
    setDeletingId(id);
    try {
      const data = await deleteUpstream(id);
      setItems(data.items);
      setActiveId(data.active_upstream_id);
      if (form.id === id) resetForm();
      if (modelSourceId === id) setModelSourceId(data.active_upstream_id || data.items[0]?.id || "");
      toast.success("上游配置已删除");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除上游失败");
    } finally {
      setDeletingId("");
    }
  };

  if (isCheckingAuth || !session || session.role !== "admin") {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">Upstreams</div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">上游配置</h1>
          <p className="mt-1 text-sm text-muted-foreground">从每个 OpenAI-compatible 上游读取真实模型列表，默认模型和画图模型都由缓存列表驱动。</p>
        </div>
        {activeItem ? (
          <Badge variant="info" className="w-fit rounded-md">
            当前默认：{activeItem.name}
          </Badge>
        ) : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <Card>
          <CardContent className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-foreground">{editing ? "编辑上游" : "新增上游"}</h2>
                <p className="mt-1 text-xs text-muted-foreground">新增时先获取模型列表，再选择默认模型。</p>
              </div>
              {editing ? (
                <Button type="button" variant="ghost" className="h-10 rounded-lg text-muted-foreground" onClick={resetForm}>
                  <X className="size-4" />
                  取消
                </Button>
              ) : null}
            </div>

            <div className="space-y-3">
              <Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="名称，例如 NowCoding" />
              <Input
                value={form.base_url}
                onChange={(event) => {
                  setForm({ ...form, base_url: event.target.value });
                  setPreviewModels([]);
                }}
                placeholder="https://example.com/v1"
              />
              <Input
                type="password"
                value={form.api_key}
                onChange={(event) => {
                  setForm({ ...form, api_key: event.target.value });
                  setPreviewModels([]);
                }}
                placeholder={editing ? "留空则保留原 API Key" : "sk-..."}
              />
              <Button type="button" variant="outline" className="h-11 w-full rounded-lg" onClick={() => void preview()} disabled={isPreviewing || (!form.api_key.trim() && editing)}>
                {isPreviewing ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />}
                获取模型列表
              </Button>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">默认生图模型</label>
                  <ModelSelect
                    value={form.default_image_model}
                    options={formImageModels}
                    onValueChange={(value) => setForm({ ...form, default_image_model: value })}
                    placeholder="先获取模型列表"
                    emptyText="没有缓存模型，请先获取或刷新模型列表"
                    disabled={formImageModels.length === 0}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">默认文本模型</label>
                  <ModelSelect
                    value={form.default_text_model}
                    options={formTextModels}
                    onValueChange={(value) => setForm({ ...form, default_text_model: value })}
                    placeholder="先获取模型列表"
                    emptyText="没有缓存模型，请先获取或刷新模型列表"
                    disabled={formTextModels.length === 0}
                  />
                </div>
              </div>

              <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
                <Checkbox checked={form.enabled} onCheckedChange={(checked) => setForm({ ...form, enabled: Boolean(checked) })} />
                启用这个上游
              </label>
            </div>

            <Button type="button" className="h-11 w-full rounded-lg" onClick={() => void save()} disabled={isSaving}>
              {isSaving ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
              {editing ? "保存修改" : "添加上游"}
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardContent className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-foreground">模型列表</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    来源：{previewCatalog.length > 0 ? "当前预览" : panelSourceItem?.name || "无"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["all", "text", "image"] as ModelScope[]).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setModelScope(scope)}
                      className={cn(
                        "min-h-9 rounded-lg border px-3 text-sm transition",
                        modelScope === scope ? "border-cyan-400/50 bg-cyan-400/10 text-cyan-200" : "border-border text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                      )}
                    >
                      {scopeLabels[scope]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={modelQuery} onChange={(event) => setModelQuery(event.target.value)} placeholder="搜索模型 ID、来源、类型" className="pl-9" />
              </div>

              <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                {visibleModels.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                    {panelCatalog.length === 0 ? "还没有模型缓存。请先获取或刷新模型列表。" : "没有匹配的模型。"}
                  </div>
                ) : (
                  visibleModels.map((model) => (
                    <div key={`${model.upstream_id}:${model.id}`} className="rounded-lg border border-border bg-background/60 px-3 py-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="truncate font-mono text-sm text-foreground">{model.id}</div>
                          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                            <span>{model.upstream_name}</span>
                            <span>{model.owned_by || "unknown"}</span>
                            <span>{summarizeModelEndpoints(model)}</span>
                          </div>
                        </div>
                        <Badge variant={getModelScope(model) === "image" ? "info" : "secondary"} className="w-fit rounded-md">
                          {getModelScope(model) === "image" ? "图片" : "对话"}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {isLoading ? (
              <Card>
                <CardContent className="flex items-center justify-center p-10">
                  <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
                </CardContent>
              </Card>
            ) : items.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="p-8 text-center text-sm text-muted-foreground">还没有上游配置。先添加一个 Base URL 和 API Key。</CardContent>
              </Card>
            ) : (
              items.map((item) => (
                <Card key={item.id} className={cn("transition", modelSourceId === item.id && "border-cyan-400/45")}>
                  <CardContent className="space-y-4 p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setModelSourceId(item.id)}>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-foreground">{item.name}</h3>
                          {item.active ? <Badge variant="info" className="rounded-md">默认</Badge> : null}
                          {!item.enabled ? <Badge variant="secondary" className="rounded-md">已停用</Badge> : null}
                          {item.models_error ? <Badge variant="warning" className="rounded-md">模型刷新失败</Badge> : null}
                        </div>
                        <div className="mt-1 break-all text-sm text-muted-foreground">{item.base_url}</div>
                        <div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-4">
                          <span>Key：{item.api_key || (item.has_api_key ? "已保存" : "未配置")}</span>
                          <span>模型：{item.model_count ?? item.models?.length ?? 0}</span>
                          <span>生图：{item.default_image_model || "未设置"}</span>
                          <span>刷新：{formatModelTime(item.models_updated_at)}</span>
                        </div>
                        {item.models_error ? <div className="mt-2 line-clamp-2 text-xs text-amber-300">{item.models_error}</div> : null}
                      </button>

                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" className="h-10 rounded-lg" onClick={() => void test(item.id)} disabled={testingId === item.id}>
                          {testingId === item.id ? <LoaderCircle className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
                          测试
                        </Button>
                        <Button variant="outline" className="h-10 rounded-lg" onClick={() => void refresh(item.id)} disabled={refreshingId === item.id}>
                          {refreshingId === item.id ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCcw className="size-4" />}
                          刷新
                        </Button>
                        <Button
                          variant="outline"
                          className="h-10 rounded-lg"
                          onClick={() => {
                            setPreviewModels([]);
                            setForm(formFromItem(item));
                            setModelSourceId(item.id);
                          }}
                        >
                          <Pencil className="size-4" />
                          编辑
                        </Button>
                        <Button variant="outline" className="h-10 rounded-lg" onClick={() => void activate(item.id)} disabled={item.active || !item.enabled}>
                          {item.active ? <CheckCircle2 className="size-4" /> : <Star className="size-4" />}
                          默认
                        </Button>
                        <Button variant="outline" className="h-10 rounded-lg border-rose-900/60 text-rose-300 hover:bg-rose-950/40" onClick={() => void remove(item.id)} disabled={deletingId === item.id}>
                          {deletingId === item.id ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                          删除
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
