"use client";

import { StoreImage } from "@/components/store-image";
import { PackageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/utils/cn";
import type { ProductImageView } from "../product";

/** الصورة الكبيرة: عرض الشاشة على الموبايل، نص الصفحة من md (DESIGN.md §4) */
const MAIN_SIZES = "(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 560px";

/**
 * معرض صور المنتج — S-Product: صورة كبيرة (16px radius) + مصغّرات 60px + عدّاد.
 * مُتحكَّم به من `ProductView` (اختيار متغير إله صورة بيبدّل الصورة).
 */
export function ProductGallery({
  images,
  index,
  onSelect,
  flag,
  dimmed,
}: {
  images: ProductImageView[];
  index: number;
  onSelect: (index: number) => void;
  /** علم الخصم بزاوية البداية فوق */
  flag: string | null;
  /** غير متوفر ← خلفية التعطيل (نفس كرت المنتج) */
  dimmed: boolean;
}) {
  const t = useTranslations("catalog.product.gallery");
  const current = images[index] ?? images[0];

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl md:aspect-square",
          dimmed ? "bg-disabled" : "bg-surface",
        )}
      >
        {current ? (
          <StoreImage
            key={current.url}
            src={current.url}
            alt={current.alt}
            fill
            sizes={MAIN_SIZES}
            // أول صورة فوق الطي (seo-page §5)
            priority={index === 0}
            className={cn("object-contain p-3", dimmed && "opacity-60")}
          />
        ) : (
          <PackageIcon
            className="size-24 text-muted-foreground"
            strokeWidth={1}
            role="img"
            aria-label={t("noImage")}
          />
        )}
        {flag && (
          <span className="absolute start-0 top-0 rounded-ss-lg rounded-ee-lg bg-sale-flag px-2.5 py-1 text-caption font-bold text-white">
            {flag}
          </span>
        )}
      </div>

      {images.length > 1 && (
        <div role="group" aria-label={t("label")} className="flex items-center gap-2">
          <div className="flex min-w-0 gap-2 overflow-x-auto">
            {images.map((image, i) => (
              <button
                key={image.url}
                type="button"
                onClick={() => onSelect(i)}
                aria-label={t("thumb", { index: i + 1, count: images.length })}
                aria-pressed={i === index}
                className={cn(
                  "relative size-[60px] shrink-0 cursor-pointer overflow-hidden rounded-lg bg-surface transition-colors",
                  i === index ? "border-2 border-primary" : "border border-input",
                )}
              >
                <StoreImage
                  src={image.url}
                  alt=""
                  fill
                  sizes="60px"
                  className="object-contain p-1"
                />
              </button>
            ))}
          </div>
          <span className="ms-auto shrink-0 rounded-full bg-black/60 px-2.5 py-0.5 text-xs text-white">
            <span dir="ltr">
              {index + 1} / {images.length}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
