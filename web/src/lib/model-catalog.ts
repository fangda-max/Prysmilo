import type { Upstream, UpstreamModel } from "@/lib/api";

export type CatalogModel = UpstreamModel & {
  upstream_id: string;
  upstream_name: string;
};

export type ModelScope = "all" | "image" | "text";

export function isImageModel(model: Pick<UpstreamModel, "id">) {
  return model.id.toLowerCase().includes("image");
}

export function getModelScope(model: Pick<UpstreamModel, "id">): ModelScope {
  return isImageModel(model) ? "image" : "text";
}

export function buildCatalogModels(upstreams: Upstream[]): CatalogModel[] {
  return upstreams.flatMap((upstream) =>
    (upstream.models || []).map((model) => ({
      ...model,
      upstream_id: upstream.id,
      upstream_name: upstream.name,
    })),
  );
}

export function getCatalogModelKey(model: Pick<CatalogModel, "upstream_id" | "id">) {
  return `${model.upstream_id || ""}:${model.id}`;
}

export function buildAvailableImageCatalogModels(upstreams: Upstream[]) {
  return sortCatalogModels(
    upstreams.flatMap((upstream) => {
      const models = upstream.models || [];
      const imageModels = models.filter((model) => isImageModel(model));
      const source = imageModels.length > 0 ? imageModels : models;
      return source.map((model) => ({
        ...model,
        upstream_id: upstream.id,
        upstream_name: upstream.name,
      }));
    }),
  );
}

export function sortCatalogModels(models: CatalogModel[]): CatalogModel[] {
  return [...models].sort((left, right) => {
    const upstreamCompare = left.upstream_name.localeCompare(right.upstream_name, "zh-CN");
    if (upstreamCompare !== 0) {
      return upstreamCompare;
    }
    const leftScope = getModelScope(left);
    const rightScope = getModelScope(right);
    if (leftScope !== rightScope) {
      return leftScope === "image" ? -1 : 1;
    }
    return left.id.localeCompare(right.id, "zh-CN");
  });
}

export function filterCatalogModels(models: CatalogModel[], scope: ModelScope): CatalogModel[] {
  if (scope === "all") {
    return sortCatalogModels(models);
  }
  return sortCatalogModels(models.filter((model) => getModelScope(model) === scope));
}

export function getAvailableImageModels(upstream: Upstream | null | undefined): CatalogModel[] {
  const models = upstream?.models || [];
  const imageModels = models.filter((model) => isImageModel(model));
  const source = imageModels.length > 0 ? imageModels : models;
  return sortCatalogModels(
    source.map((model) => ({
      ...model,
      upstream_id: upstream?.id || "",
      upstream_name: upstream?.name || "",
    })),
  );
}

export function getAvailableTextModels(upstream: Upstream | null | undefined): CatalogModel[] {
  const models = upstream?.models || [];
  const textModels = models.filter((model) => !isImageModel(model));
  const source = textModels.length > 0 ? textModels : models;
  return sortCatalogModels(
    source.map((model) => ({
      ...model,
      upstream_id: upstream?.id || "",
      upstream_name: upstream?.name || "",
    })),
  );
}

export function summarizeModelEndpoints(model: Pick<UpstreamModel, "object" | "supported_endpoint_types">) {
  const endpoints = (model.supported_endpoint_types || []).filter(Boolean);
  if (endpoints.length > 0) {
    return endpoints.join(" · ");
  }
  return model.object || "model";
}
