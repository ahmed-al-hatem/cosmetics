"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import { shouldUseOriginal } from "@/features/catalog/image-loader";

type StoreImageProps = Omit<ImageProps, "src"> & { src: string };

/**
 * كل صور الموقع من هون (ESLint بيمنع next/image بباقي الملفات).
 * النسخ المصغّرة من R2 عبر الـ loader (features/catalog/image-loader.ts)؛ إذا نسخة فشلت
 * (لسا ما انعملت) ← محاولة وحدة على الأصلية، بدون حلقة. شعارات الماركات أصلية دايماً.
 * كل الـ props قابلة للتسلسل ← بتنستعمل من server components كمان.
 */
export function StoreImage({ src, unoptimized, onError, alt, ...props }: StoreImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const original = shouldUseOriginal({ src, unoptimized, failedSrc });

  return (
    <Image
      {...props}
      src={src}
      alt={alt}
      unoptimized={original}
      onError={(e) => {
        if (!original) setFailedSrc(src);
        onError?.(e);
      }}
    />
  );
}
