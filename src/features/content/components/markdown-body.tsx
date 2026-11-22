import Markdown, { type Components } from "react-markdown";

const LINK = "text-link underline underline-offset-4 hover:text-link-hover";

/**
 * عناصر الـ Markdown بتنسيق DESIGN.md (logical properties بس). الصفحة إلها h1 واحد (العنوان)،
 * فأي `#` تاني بالنص بينزل لـ h2. HTML خام (والتعليقات) ما بيتعرض (`skipHtml`، بدون rehype-raw).
 */
const COMPONENTS: Components = {
  h1: ({ node: _, ...props }) => <h2 className="mt-4 text-lg leading-snug font-bold" {...props} />,
  h2: ({ node: _, ...props }) => <h2 className="mt-4 text-lg leading-snug font-bold" {...props} />,
  h3: ({ node: _, ...props }) => (
    <h3 className="mt-3 text-base leading-snug font-bold" {...props} />
  ),
  h4: ({ node: _, ...props }) => <h4 className="mt-2 leading-snug font-bold" {...props} />,
  p: ({ node: _, ...props }) => <p className="leading-relaxed" {...props} />,
  ul: ({ node: _, ...props }) => (
    <ul className="flex list-disc flex-col gap-1 ps-5 leading-relaxed" {...props} />
  ),
  ol: ({ node: _, ...props }) => (
    <ol className="flex list-decimal flex-col gap-1 ps-5 leading-relaxed" {...props} />
  ),
  strong: ({ node: _, ...props }) => <strong className="font-medium" {...props} />,
  // ما في مائل بالعربي (rtl-ui §5)
  em: ({ node: _, ...props }) => <em className="font-medium not-italic" {...props} />,
  blockquote: ({ node: _, ...props }) => (
    <blockquote className="border-s-4 border-border ps-3 text-muted-foreground" {...props} />
  ),
  hr: () => <hr className="my-2 border-border" />,
  // روابط بالنص (إيميل، موقع رسمي): LTR تلقائي حسب المحتوى، والخارجية بتفتح بتبويب جديد
  a: ({ node: _, href, ...props }) => {
    const external = /^https?:\/\//.test(href ?? "");
    return (
      <a
        href={href}
        dir="auto"
        className={LINK}
        {...(external && { target: "_blank", rel: "noopener noreferrer" })}
        {...props}
      />
    );
  },
};

/**
 * نص صفحة محتوى — نفس العرض بالمتجر (server) وبمعاينة محرّر اللوحة (client). ما فيه
 * `server-only` ولا hooks، فبيشتغل بالجهتين.
 */
export function MarkdownBody({ markdown }: { markdown: string }) {
  return (
    <article className="flex flex-col gap-3 text-sm">
      <Markdown components={COMPONENTS} skipHtml>
        {markdown}
      </Markdown>
    </article>
  );
}

export default MarkdownBody;
