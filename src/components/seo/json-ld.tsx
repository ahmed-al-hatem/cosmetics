/**
 * بيانات منظّمة (schema.org) — `seo-page` skill §4. Server component.
 * `<` بيتهرّب حتى نص من الأدمن (اسم منتج فيه `</script>`) ما يكسر الـ HTML.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(
          /</g,
          "\\u003c",
        ),
      }}
    />
  );
}
