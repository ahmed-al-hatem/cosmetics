"use client";

import { useRef, type Dispatch, type SetStateAction } from "react";
import { useTranslations } from "next-intl";
import { CameraIcon, ImagesIcon, XIcon } from "lucide-react";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";
import { PRODUCT_MAX_IMAGES } from "@/features/catalog/admin";
import { prepareProductImage } from "@/features/catalog/compress-product-image";
import type { ProductImageInput } from "@/features/catalog/schemas";
import { uploadProductImageAction } from "@/features/catalog/server/admin-actions";
import { cn } from "@/utils/cn";

/** صورة بالفورم: `image` = مرفوعة (null ← لسا عم تنضغط وترتفع) */
export type Photo = { key: string; previewUrl: string; image: ProductImageInput | null };

/**
 * صور المنتج (canvas `M-Add`): «التقط صورة» بتفتح كاميرا الهاتف (`capture`)، «من المعرض» بتختار
 * أكتر من وحدة. كل صورة بتتصغّر بالمتصفح وبترتفع لحالها (`uploadProductImageAction`)، وزر النشر
 * بيستنى. الأولى هي الرئيسية؛ الضغط على صورة بيقدّمها. أقصى 6.
 */
export function ProductPhotos({
  productId,
  photos,
  onChange,
  error,
}: {
  productId: number | null;
  photos: Photo[];
  onChange: Dispatch<SetStateAction<Photo[]>>;
  error?: string;
}) {
  const t = useTranslations("admin.product.photos");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const full = photos.length >= PRODUCT_MAX_IMAGES;

  async function upload(key: string, file: File) {
    const drop = () => {
      onChange((list) => list.filter((p) => p.key !== key));
    };
    const prepared = await prepareProductImage(file);
    if (!prepared.ok) {
      drop();
      toast.error(prepared.code === "UNREADABLE" ? t("unreadable") : tErrors("IMAGE_TOO_LARGE"));
      return;
    }
    const preview = URL.createObjectURL(prepared.file);
    onChange((list) => list.map((p) => (p.key === key ? { ...p, previewUrl: preview } : p)));

    const data = new FormData();
    data.set("file", prepared.file);
    data.set("productId", productId === null ? "" : String(productId));
    try {
      const result = await uploadProductImageAction(data);
      if (!result.ok) {
        drop();
        toast.error(tErrors(result.code as never));
        return;
      }
      const { url: _url, ...image } = result.data;
      onChange((list) => list.map((p) => (p.key === key ? { ...p, image } : p)));
    } catch {
      drop();
      toast.error(tErrors("UNKNOWN"));
    }
  }

  function add(files: FileList | null) {
    if (!files?.length) return;
    const room = PRODUCT_MAX_IMAGES - photos.length;
    const picked = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) toast.error(t("full", { max: PRODUCT_MAX_IMAGES }));
    const added = picked.map((file) => ({ key: crypto.randomUUID(), file }));
    onChange((list) => [
      ...list,
      ...added.map(({ key }) => ({ key, previewUrl: "", image: null })),
    ]);
    for (const { key, file } of added) void upload(key, file);
  }

  return (
    <section
      id="p-photos"
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-3.5",
        error ? "border-destructive" : "border-border",
      )}
    >
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold">{t("title")}</h2>
        <span dir="ltr" className="text-[13px] text-muted-foreground">
          {photos.length} / {PRODUCT_MAX_IMAGES}
        </span>
      </div>

      {photos.length === 0 ? (
        <div className="flex flex-col items-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-faint bg-muted/40 px-3 py-4.5 text-center">
          <CameraIcon
            className="size-9 text-muted-foreground"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <span className="font-bold">{t("emptyTitle")}</span>
          <span className="text-[13px] text-muted-foreground">{t("emptyBody")}</span>
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-2">
            {photos.map((photo, i) => {
              const main = i === 0;
              const busy = photo.image === null;
              return (
                <li key={photo.key} className="relative aspect-square animate-rise">
                  <button
                    type="button"
                    disabled={busy || main}
                    aria-label={main ? t("isMain", { n: i + 1 }) : t("makeMain", { n: i + 1 })}
                    onClick={() =>
                      onChange((list) => [photo, ...list.filter((p) => p.key !== photo.key)])
                    }
                    className={cn(
                      "size-full overflow-hidden rounded-xl bg-muted enabled:cursor-pointer",
                      main ? "border-2 border-primary" : "border border-border",
                    )}
                  >
                    {photo.previewUrl && (
                      // معاينة محلية (blob:) أو صورة R2 — مش next/image (blob ما بيمرّ بالـ optimizer)
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={photo.previewUrl} alt="" className="size-full object-cover" />
                    )}
                  </button>
                  {main && !busy && (
                    <span className="pointer-events-none absolute start-1.5 bottom-1.5 rounded-full bg-primary px-2 py-px text-[11px] font-bold text-primary-foreground">
                      {t("main")}
                    </span>
                  )}
                  {busy && (
                    <span
                      role="status"
                      className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-xl bg-background/80 px-2.5 text-[11px] font-bold"
                    >
                      {t("uploading")}
                      <span className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                        <span className="block h-full w-1/2 animate-pulse rounded-full bg-primary" />
                      </span>
                    </span>
                  )}
                  {!busy && (
                    <button
                      type="button"
                      aria-label={t("remove", { n: i + 1 })}
                      onClick={() => onChange((list) => list.filter((p) => p.key !== photo.key))}
                      className="absolute -end-1.5 -top-1.5 flex size-11 cursor-pointer items-center justify-center"
                    >
                      <span className="flex size-[26px] items-center justify-center rounded-full bg-foreground text-background">
                        <XIcon className="size-4" strokeWidth={2.5} aria-hidden="true" />
                      </span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {photos.length > 1 && <p className="text-[13px] text-muted-foreground">{t("hint")}</p>}
        </>
      )}

      <div className="flex gap-2">
        <Button
          type="button"
          size="lg"
          className="h-[52px] flex-1"
          disabled={full}
          onClick={() => camera.current?.click()}
        >
          <CameraIcon strokeWidth={1.8} aria-hidden="true" />
          {t("camera")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-[52px] flex-1"
          disabled={full}
          onClick={() => gallery.current?.click()}
        >
          <ImagesIcon strokeWidth={1.8} aria-hidden="true" />
          {t("gallery")}
        </Button>
      </div>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      {error && (
        <p role="alert" className="text-[13px] text-error-foreground">
          {error}
        </p>
      )}
    </section>
  );
}
