"use client";

import { ArrowUp, ChevronDown, Images, ImagePlus, LoaderCircle, Plus, X } from "lucide-react";
import { useMemo, useState, type ClipboardEvent, type RefObject } from "react";

import { ImageLightbox } from "@/components/image-lightbox";
import { ModelSelect } from "@/components/model-select";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CatalogModel } from "@/lib/model-catalog";
import { getCatalogModelKey } from "@/lib/model-catalog";
import { usePreferences } from "@/lib/preferences";
import {
  getImageSizeOption,
  hasKnownImageSize,
  imageSizeOptions,
  normalizeImageSize,
} from "@/lib/image-size";

const IMAGE_COUNT_OPTIONS = [1, 2, 4, 8];
const MAX_IMAGE_COUNT = 10;

type ImageComposerProps = {
  prompt: string;
  imageCount: string;
  imageSize: string;
  imageModelKey: string;
  imageModelOptions: CatalogModel[];
  activeTaskCount: number;
  referenceImages: Array<{ name: string; dataUrl: string }>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onPromptChange: (value: string) => void;
  onImageCountChange: (value: string) => void;
  onImageSizeChange: (value: string) => void;
  onImageModelKeyChange: (value: string) => void;
  onOpenExamples: () => void;
  onSubmit: () => void | Promise<void>;
  onReferenceImageChange: (files: File[]) => void | Promise<void>;
  onRemoveReferenceImage: (index: number) => void;
};

export function ImageComposer({
  prompt,
  imageCount,
  imageSize,
  imageModelKey,
  imageModelOptions,
  activeTaskCount,
  referenceImages,
  textareaRef,
  fileInputRef,
  onPromptChange,
  onImageCountChange,
  onImageSizeChange,
  onImageModelKeyChange,
  onOpenExamples,
  onSubmit,
  onReferenceImageChange,
  onRemoveReferenceImage,
}: ImageComposerProps) {
  const { language, text } = usePreferences();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [countPopoverOpen, setCountPopoverOpen] = useState(false);
  const [customCountOpen, setCustomCountOpen] = useState(false);
  const lightboxImages = useMemo(
    () => referenceImages.map((image, index) => ({ id: `${image.name}-${index}`, src: image.dataUrl })),
    [referenceImages],
  );
  const sizeValue = normalizeImageSize(imageSize || "auto");
  const selectedSize = getImageSizeOption(sizeValue);
  const knownSize = hasKnownImageSize(sizeValue);
  const canSubmit = Boolean(prompt.trim() && imageModelKey.trim());
  const countNumber = Math.min(MAX_IMAGE_COUNT, Math.max(1, Math.floor(Number(imageCount) || 1)));
  const tierSuffix = language === "zh" ? "图" : " image";

  const selectCount = (count: number) => {
    onImageCountChange(String(Math.min(MAX_IMAGE_COUNT, Math.max(1, Math.floor(count) || 1))));
    setCountPopoverOpen(false);
    setCustomCountOpen(false);
  };

  const handleTextareaPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const imageFiles = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      return;
    }

    event.preventDefault();
    void onReferenceImageChange(imageFiles);
  };

  return (
    <div className="shrink-0 px-0 sm:px-2 lg:px-4 lg:pb-4">
      <div className="mx-auto w-full max-w-[920px]">
        <input
          id="image-composer-reference-input"
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => {
            void onReferenceImageChange(Array.from(event.target.files || []));
          }}
        />

        {referenceImages.length > 0 ? (
          <div className="mb-2 flex gap-2 overflow-x-auto px-1 pb-1 sm:mb-3 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {referenceImages.map((image, index) => (
              <div key={`${image.name}-${index}`} className="relative size-14 shrink-0 sm:size-16">
                <button
                  type="button"
                  onClick={() => {
                    setLightboxIndex(index);
                    setLightboxOpen(true);
                  }}
                  className="group size-14 overflow-hidden rounded-lg border border-border bg-background transition hover:border-cyan-400/45 sm:size-16"
                  aria-label={`${text.image.previewReference} ${image.name || index + 1}`}
                >
                  <img
                    src={image.dataUrl}
                    alt={image.name || `${text.image.previewReference} ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemoveReferenceImage(index);
                  }}
                  className="absolute -right-1 -top-1 inline-flex size-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:text-foreground"
                  aria-label={`${text.image.removeReference} ${image.name || index + 1}`}
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="rounded-lg border border-slate-200/80 bg-white/92 p-3 shadow-[0_18px_54px_-44px_rgba(15,23,42,0.34)] dark:border-white/[0.10] dark:bg-[#07111f]/92 dark:shadow-[0_18px_54px_-46px_rgba(34,211,238,0.32)]">
          <div className="mb-2 flex flex-col gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2 xl:flex xl:flex-nowrap xl:items-center xl:gap-1.5 xl:overflow-x-auto xl:pb-1">
              <label
                htmlFor="image-composer-reference-input"
                className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800 transition hover:border-cyan-500/35 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-50 dark:hover:border-cyan-200/35 dark:hover:bg-cyan-200/[0.10]"
                aria-label={referenceImages.length > 0 ? text.image.addReference : text.image.uploadReference}
              >
                <ImagePlus className="size-4 text-cyan-700 dark:text-cyan-200" />
                <span>{referenceImages.length > 0 ? text.image.addReference : text.image.uploadReference}</span>
              </label>

              <button
                type="button"
                onClick={onOpenExamples}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-800 transition hover:border-cyan-500/35 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-50 dark:hover:border-cyan-200/35 dark:hover:bg-cyan-200/[0.10]"
              >
                <Images className="size-4 text-cyan-700 dark:text-cyan-200" />
                <span>{language === "zh" ? "示例" : "Examples"}</span>
              </button>

              <div className="min-w-0 shrink-0 xl:w-[176px]">
                <ModelSelect
                  value={imageModelKey}
                  options={imageModelOptions}
                  onValueChange={onImageModelKeyChange}
                  placeholder={text.image.modelPlaceholder}
                  emptyText={text.image.modelEmpty}
                  searchPlaceholder={text.image.modelSearch}
                  showMeta
                  groupBy={(option) => option.upstream_name}
                  getOptionKey={getCatalogModelKey}
                  triggerClassName="h-11 rounded-full border-slate-200 bg-white px-3 text-slate-900 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-50 dark:hover:bg-cyan-200/[0.10]"
                  contentClassName="w-[min(24rem,calc(100vw-2rem))]"
                />
              </div>

              <Select value={sizeValue} onValueChange={onImageSizeChange}>
                <SelectTrigger className="h-11 shrink-0 rounded-full border-slate-200 bg-white px-3.5 text-slate-900 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-50 dark:hover:bg-cyan-200/[0.10] xl:w-[218px]">
                  <span className="mr-2 shrink-0 whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-slate-300">
                    {text.image.size}
                  </span>
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-50">{selectedSize.label}</span>
                    <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex">
                      {selectedSize.tier ? (
                        <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300">
                          {selectedSize.tier}{selectedSize.tier === "Custom" ? "" : tierSuffix}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </SelectTrigger>
                <SelectContent className="w-[min(32rem,calc(100vw-2rem))] p-3">
                  <SelectGroup>
                    <SelectLabel className="px-1 pb-3 pt-1 text-sm font-semibold text-foreground">{text.image.resolution}</SelectLabel>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {imageSizeOptions.map((option) => (
                        <SelectItem
                          key={option.value}
                          value={option.value}
                          className="h-[108px] rounded-lg border border-border bg-background/70 p-2.5 text-left transition-colors data-[state=checked]:border-cyan-400/60 data-[state=checked]:bg-cyan-400/12 dark:data-[state=checked]:bg-cyan-400/[0.16] [&>span:first-child]:right-2.5 [&>span:first-child]:top-2.5 [&_[data-slot=select-item-text]]:w-full"
                        >
                          <span className="grid h-full w-full grid-rows-[34px_22px_18px] place-items-center gap-1">
                            <span className="flex size-[34px] items-center justify-center rounded-md border border-slate-300/80 bg-slate-100/80 dark:border-white/20 dark:bg-white/[0.06]">
                              {option.value === "auto" ? (
                                <span className="size-4 rounded border-2 border-dashed border-slate-500 dark:border-slate-400" />
                              ) : (
                                <span
                                  className="block max-h-6 max-w-7 rounded-[3px] border-2 border-slate-600 bg-transparent dark:border-slate-300"
                                  style={{
                                    aspectRatio: option.previewRatio,
                                    width:
                                      option.shape === "Portrait" || option.shape === "Vertical"
                                        ? "14px"
                                        : option.shape === "Square"
                                          ? "20px"
                                          : "28px",
                                  }}
                                />
                              )}
                            </span>
                            <span className="block w-full truncate text-center text-sm font-semibold leading-5 text-foreground">
                              {option.value === "auto" ? option.label : option.label.replaceAll(" ", "")}
                            </span>
                            <span className="flex h-[18px] w-full items-center justify-center">
                              {option.tier ? (
                                <span className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-cyan-700 dark:text-cyan-100">
                                  {option.tier}{tierSuffix}
                                </span>
                              ) : null}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </div>
                  </SelectGroup>
                  {!knownSize ? <SelectItem value={sizeValue}>{sizeValue}</SelectItem> : null}
                </SelectContent>
              </Select>

              <Popover open={countPopoverOpen} onOpenChange={setCountPopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex min-h-11 shrink-0 items-center justify-between gap-2.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 transition hover:border-cyan-500/35 hover:bg-cyan-50 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-50 dark:hover:bg-cyan-200/[0.10]"
                    aria-label={text.image.generationCount}
                  >
                    <span className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-300">{text.image.count}</span>
                    <span className="text-base font-semibold">{countNumber}</span>
                    <ChevronDown className="size-4 text-muted-foreground" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  side="top"
                  sideOffset={8}
                  className="w-[min(18rem,calc(100vw-2rem))] border-slate-200 bg-white p-2.5 text-slate-900 shadow-[0_18px_52px_-36px_rgba(15,23,42,0.45)] dark:border-white/[0.10] dark:bg-[#07111f] dark:text-slate-100"
                >
                  <div className="mb-2 px-1 text-xs font-semibold text-muted-foreground">{text.image.quantityTitle}</div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-white/[0.10] dark:bg-black">
                    <div className="grid grid-cols-5 gap-1">
                      {IMAGE_COUNT_OPTIONS.map((count) => (
                        <button
                          key={count}
                          type="button"
                          className={[
                            "min-h-10 rounded-md text-base font-semibold transition",
                            countNumber === count
                              ? "bg-cyan-500/12 text-cyan-800 dark:bg-white/12 dark:text-white"
                              : "text-slate-600 hover:bg-white hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white",
                          ].join(" ")}
                          onClick={() => selectCount(count)}
                        >
                          {count}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="inline-flex min-h-10 items-center justify-center rounded-md text-slate-600 transition hover:bg-white hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
                        onClick={() => setCustomCountOpen((current) => !current)}
                        aria-label={text.image.generationCount}
                      >
                        <Plus className="size-5" />
                      </button>
                    </div>
                  </div>
                  {customCountOpen ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max={MAX_IMAGE_COUNT}
                        step="1"
                        value={imageCount}
                        onChange={(event) => onImageCountChange(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            selectCount(Number(event.currentTarget.value));
                          }
                        }}
                        placeholder={text.image.customCountPlaceholder}
                        className="h-9 rounded-lg text-sm"
                      />
                      <button
                        type="button"
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
                        onClick={() => selectCount(Number(imageCount))}
                      >
                        OK
                      </button>
                    </div>
                  ) : null}
                </PopoverContent>
              </Popover>

            </div>
          </div>

          <div
            className="relative cursor-text rounded-lg border border-slate-200 bg-white transition focus-within:border-cyan-500/45 focus-within:ring-[3px] focus-within:ring-cyan-500/10 dark:border-white/[0.13] dark:bg-[#020b16] dark:focus-within:border-cyan-200/45 dark:focus-within:ring-cyan-200/10"
            onClick={() => {
              textareaRef.current?.focus();
            }}
          >
            <ImageLightbox
              images={lightboxImages}
              currentIndex={lightboxIndex}
              open={lightboxOpen}
              onOpenChange={setLightboxOpen}
              onIndexChange={setLightboxIndex}
            />
            {activeTaskCount > 0 && (
              <div className="pointer-events-none absolute left-3 top-3 z-10 inline-flex h-8 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-amber-300/70 bg-amber-100/90 px-3 text-xs font-semibold text-amber-800 dark:border-amber-500/25 dark:bg-amber-400/10 dark:text-amber-100">
                <LoaderCircle className="size-3.5 animate-spin" />
                {activeTaskCount}<span className="hidden sm:inline"> {text.image.taskRunning}</span>
              </div>
            )}
            <Textarea
              ref={textareaRef}
              value={prompt}
              onChange={(event) => onPromptChange(event.target.value)}
              onPaste={handleTextareaPaste}
              placeholder={
                referenceImages.length > 0
                  ? text.image.editPlaceholder
                  : text.image.createPlaceholder
              }
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void onSubmit();
                }
              }}
              className={[
                "min-h-[96px] resize-none rounded-lg border-0 bg-transparent px-4 pb-3 pr-16 text-sm leading-6 text-slate-950 shadow-none placeholder:text-slate-400 focus-visible:ring-0 dark:text-slate-100 dark:placeholder:text-slate-500 sm:min-h-[108px] sm:px-4 sm:pb-4 sm:pr-20 sm:text-[15px]",
                activeTaskCount > 0 ? "pt-[3.25rem]" : "pt-3 sm:pt-4",
              ].join(" ")}
            />
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                void onSubmit();
              }}
              disabled={!canSubmit}
              className="absolute bottom-3 right-3 inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-cyan-400 text-[#020617] shadow-[0_14px_34px_rgba(34,211,238,0.22)] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40 sm:size-12"
              aria-label={referenceImages.length > 0 ? text.image.editImage : text.image.generateImage}
            >
              <ArrowUp className="size-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
