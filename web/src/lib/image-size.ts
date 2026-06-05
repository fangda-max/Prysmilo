export type ImageSizeOption = {
  value: string;
  label: string;
  shape: string;
  tier: string;
  previewRatio: string;
};

export const imageSizeOptions: ImageSizeOption[] = [
  { value: "auto", label: "Auto", shape: "Adaptive", tier: "", previewRatio: "1 / 1" },
  { value: "1024x1024", label: "1024 x 1024", shape: "Square", tier: "1K", previewRatio: "1 / 1" },
  { value: "1536x1024", label: "1536 x 1024", shape: "Landscape", tier: "1.5K", previewRatio: "3 / 2" },
  { value: "1024x1536", label: "1024 x 1536", shape: "Portrait", tier: "1.5K", previewRatio: "2 / 3" },
  { value: "2048x2048", label: "2048 x 2048", shape: "Square", tier: "2K", previewRatio: "1 / 1" },
  { value: "2048x1152", label: "2048 x 1152", shape: "Ultrawide", tier: "2K", previewRatio: "16 / 9" },
  { value: "3840x2160", label: "3840 x 2160", shape: "Ultrawide", tier: "4K", previewRatio: "16 / 9" },
  { value: "2160x3840", label: "2160 x 3840", shape: "Vertical", tier: "4K", previewRatio: "9 / 16" },
];

const legacySizeMap: Record<string, string> = {
  "1:1": "1024x1024",
  "16:9": "2048x1152",
  "9:16": "2160x3840",
  "4:3": "1536x1024",
  "3:4": "1024x1536",
};

const imageSizeOptionMap = new Map(imageSizeOptions.map((option) => [option.value, option]));

export function normalizeImageSize(value: string) {
  const normalized = String(value || "").trim();
  return legacySizeMap[normalized] || normalized || "auto";
}

export function getImageSizeOption(value: string): ImageSizeOption {
  const normalized = normalizeImageSize(value);
  return (
    imageSizeOptionMap.get(normalized) || {
      value: normalized,
      label: normalized,
      shape: "Custom",
      tier: "Custom",
      previewRatio: "1 / 1",
    }
  );
}

export function hasKnownImageSize(value: string) {
  return imageSizeOptionMap.has(normalizeImageSize(value));
}
