"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { DownloadIcon } from "lucide-react";
import { downloadBase64 } from "@/components/admin/download-file";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";
import { adminOrdersHref, type AdminOrdersQuery } from "@/features/orders/admin";
import { exportOrdersAction } from "@/features/orders/server/export-actions";

/**
 * «تصدير Excel» بعنوان قائمة الطلبات — بنفس فلاتر الرابط (التبويب، البحث، الدفع). موبايل: أيقونة
 * بالشريط الأخضر؛ سطح المكتب: زر بنص.
 */
export function AdminOrdersExport({ query }: { query: AdminOrdersQuery }) {
  const t = useTranslations("admin.orders.export");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      try {
        const result = await exportOrdersAction(adminOrdersHref({ ...query, page: 1 }));
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        if (result.data.count > 0) {
          const date = new Date().toISOString().slice(0, 10);
          downloadBase64(result.data.file, t("fileName", { date }));
        }
        toast.show(t("done", { count: result.data.count }));
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });

  const label = pending ? t("exporting") : t("button");
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={run}
        disabled={pending}
        aria-busy={pending || undefined}
        aria-label={label}
        className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground md:hidden"
      >
        <DownloadIcon className="size-[22px]" strokeWidth={1.8} aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="default"
        onClick={run}
        disabled={pending}
        aria-busy={pending || undefined}
        className="max-md:hidden"
      >
        <DownloadIcon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
        {label}
      </Button>
    </>
  );
}
