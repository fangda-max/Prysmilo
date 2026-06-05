"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import type { CatalogModel } from "@/lib/model-catalog";
import { summarizeModelEndpoints } from "@/lib/model-catalog";

type ModelSelectProps = {
  value: string;
  options: CatalogModel[];
  placeholder: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  showMeta?: boolean;
  groupBy?: (option: CatalogModel) => string;
  getOptionKey?: (option: CatalogModel) => string;
  onValueChange: (value: string) => void;
};

export function ModelSelect({
  value,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled = false,
  className,
  triggerClassName,
  contentClassName,
  showMeta = true,
  groupBy,
  getOptionKey = (option: CatalogModel) => option.id,
  onValueChange,
}: ModelSelectProps) {
  const { text } = usePreferences();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  const currentOption = useMemo<CatalogModel | null>(() => {
    if (!value.trim()) {
      return null;
    }
    return options.find((option) => getOptionKey(option) === value) || null;
  }, [getOptionKey, options, value]);

  const visibleOptions = useMemo(() => {
    const baseOptions = !currentOption && value.trim() ? [
      {
        id: value,
        object: "custom",
        owned_by: text.modelSelect.current,
        created: 0,
        supported_endpoint_types: [],
        upstream_id: "",
        upstream_name: text.modelSelect.uncached,
      } satisfies CatalogModel,
      ...options,
    ] : options;
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return baseOptions;
    }
    return baseOptions.filter((option) => {
      const haystack = [
        option.id,
        option.object,
        option.owned_by,
        option.upstream_name,
        summarizeModelEndpoints(option),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [currentOption, options, query, text.modelSelect.current, text.modelSelect.uncached, value]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const timer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const selectedLabel = currentOption?.id || placeholder;
  const selectedMeta = currentOption ? `${currentOption.upstream_name} · ${summarizeModelEndpoints(currentOption)}` : "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <Button
          type="button"
          variant="outline"
          className={cn(
            "h-11 w-full justify-between rounded-lg border-border bg-background px-3.5 text-left shadow-none hover:bg-accent/40",
            !currentOption && "text-muted-foreground",
            className,
            triggerClassName,
          )}
          disabled={disabled}
        >
          <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 overflow-hidden">
            <span className="w-full truncate text-sm font-medium">{selectedLabel}</span>
            {showMeta && selectedMeta ? <span className="w-full truncate text-[11px] text-muted-foreground">{selectedMeta}</span> : null}
          </span>
          <ChevronDown className="size-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn("w-[min(24rem,calc(100vw-2rem))] space-y-3 p-2", contentClassName)}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder || text.modelSelect.search}
            className="h-10 rounded-lg border-border bg-background pl-9 shadow-none"
          />
        </div>

        <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
          {visibleOptions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
              {emptyText || text.modelSelect.empty}
            </div>
          ) : (
            (() => {
              const groups = groupBy
                ? (() => {
                    const buckets = new Map<string, CatalogModel[]>();
                    for (const option of visibleOptions) {
                      const label = groupBy(option) || "";
                      const bucket = buckets.get(label) || [];
                      bucket.push(option);
                      buckets.set(label, bucket);
                    }
                    return Array.from(buckets.entries()).map(([label, grouped]) => ({ label, grouped }));
                  })()
                : [{ label: "", grouped: visibleOptions }];

              return groups.map((group) => (
                <div key={group.label || "__default__"} className="space-y-1">
                  {groupBy && group.label ? (
                    <div className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      {group.label}
                    </div>
                  ) : null}
                  {group.grouped.map((option) => {
                    const optionKey = getOptionKey(option);
                    const active = optionKey === value;
                    return (
                      <button
                        key={optionKey}
                        type="button"
                        className={cn(
                          "flex w-full items-start justify-between gap-3 rounded-lg border px-3 py-2 text-left transition",
                          active ? "border-primary/40 bg-primary/10 text-foreground" : "border-transparent hover:bg-accent/50",
                        )}
                        onClick={() => {
                          onValueChange(optionKey);
                          setOpen(false);
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{option.id}</span>
                          {showMeta ? (
                            <span className="mt-1 block truncate text-[11px] text-muted-foreground">
                              {option.upstream_name} · {summarizeModelEndpoints(option)}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {option.object ? (
                            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                              {option.object}
                            </span>
                          ) : null}
                          {active ? <Check className="size-4 text-primary" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ));
            })()
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
