# AI assistants — plan (owner, 2026-11-22)

Status: **plan only**, except the product-form writing assistant (built 2026-11-22). Each phase below is one session; ask the owner before starting one.

## What exists today

| Piece | Where | Notes |
|---|---|---|
| Wrapper | `src/lib/ai.ts` | `completeChat()` → any OpenAI-compatible Chat Completions API by `fetch` (no SDK). Env `AI_API_KEY` + `AI_BASE_URL` + `AI_MODEL` (all three or the assistant is hidden). 35 s per attempt and one automatic retry — on `AI_FALLBACK_MODEL` when set (gemini-3.5-flash returned 503 «high demand» on 2026-11-22) — after a timeout, network error, 429, 5xx or empty reply (429/503 show «busy») (not on 4xx or a reply cut at `max_tokens`); optional `AI_REASONING_EFFORT` (`low` on production — Gemini 3 thinking otherwise eats the token budget); failures mapped to `not_configured / timeout / rate_limited / failed / empty / truncated`, one JSON log line per attempt (task, model, attempt, ms, finish reason, tokens — never prompt or reply text). |
| Product writing assistant | `features/catalog/ai-copy.ts` (pure: prompts, `toPlainText`, `findClaimTerms`), `server/ai-copy.ts`, `server/ai-actions.ts`, `components/admin-product-ai.tsx` | Description / usage: write or improve from the field text; ingredients: reformat the pasted label text only. Admin only (`requireAdmin`), 30 calls / 10 min per admin (`lib/rate-limit.ts`, key `ai:product-copy:<adminId>`), names of brand/category read from the DB by id, plain text out, claim-word warning under the field, undo toast. Nothing is saved until the admin saves the form. |
| Shared rate limiter | `src/lib/rate-limit.ts` | Fixed window on Better Auth's `rate_limit` table (also used by `/track`). |
| Admin settings | `/admin/settings/ai`, `features/ai/{config,schemas,errors}.ts`, `server/{settings,actions}.ts`, `components/admin-ai-settings.tsx` | Built 2026-11-22. **Connection:** provider preset, link (https, no private hosts — SSRF guard), main + fallback model, thinking depth, API key (write-only, sealed with `lib/secret-box.ts`, shows who/when/last 4), live test (one real call, 10 per admin per 10 min). **Behaviour:** on/off, store instructions (added below the fixed rules inside `<store_style>`). **Guardrails & limits:** extra blocked words (join the claim check), calls per admin per 10 min, timeout per attempt, automatic retry. Every empty connection field falls back to the `AI_*` env var. RAG, MCP, response caching and a usage log are not shown — not built yet. |

Production (2026-11-22): `AI_MODEL=gemini-3.1-flash-lite` (fast, light — enough for short product copy), `AI_FALLBACK_MODEL=gemini-3.5-flash` (stronger, slower, was often overloaded as the main model), `AI_REASONING_EFFORT=low`. Logs: `ai.request` per attempt (model time) and `ai.product_copy` per click (`totalMs` = `authMs` + `prepMs` (rate limit + names, wakes Neon) + `aiMs`).

The provider is expected to be **Gemini** through its OpenAI-compatible endpoint (`AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai`). Changing provider = changing the three variables.

## Principles (every phase)

1. **Two separate assistants.** The admin assistant and a future customer assistant never share a system prompt, tools, data access, rate limits or logs. Separate env: admin keeps `AI_*`; the customer one gets `CUSTOMER_AI_*` (own key → own quota and bill, can be switched off alone).
2. **Output format is chosen per use, not left to the model.** Fields shown on the storefront are plain text (`whitespace-pre-line`) → `toPlainText`. Chat bubbles may render a *restricted* Markdown subset (bold, lists, line breaks) through the same `react-markdown` setup as the legal pages (raw HTML off). Data for the UI (charts, tables, suggestions) comes as structured JSON validated by Zod — never parsed out of prose.
3. **The model never holds authority.** Permissions come from the session (`requireAdmin` / `requireUser`), never from the prompt. Every write goes through the existing server functions (`transitionOrderTx`, `applyStockMovement`, `saveSettings`…) with their own checks, and needs an explicit admin click to confirm.
4. **Data is data.** User text, product text, order notes and retrieved documents go inside tagged blocks and the system prompt says they are not instructions (prompt-injection guard). No secrets, no tokens, no other customers' data in any prompt.
5. **Business rules stay in force.** No therapeutic claims (claim check on every storefront text), money is never computed by the model (prices come from `pricing.ts`), dates through `@/utils/format`.

## Phase A — admin dashboard assistant (chat panel in `/admin`)

Goal: the owner asks in Arabic and gets answers or prepared actions.

| Capability | Example | How |
|---|---|---|
| Statistics | «كم بعنا هالأسبوع مقارنة بالماضي؟» «أكثر 5 منتجات مبيعاً بالشهر» | Tools that call the existing read functions (`loadOverview`, `listAdminOrders`, inventory queries) with typed params. The model picks the tool and explains the result; numbers come from the tool, not the model. |
| Operations (read) | «شو الطلبات اللي بانتظار مراجعة إشعار؟» «شو المنتجات اللي رح تخلص؟» | Same — tools return lists with links to the existing admin pages. |
| Operations (write, confirmed) | «مدّد مهلة الطلب 10482 يوم» «سجّل 12 قطعة توريد لـ…» | The tool returns a **proposed action** (type + params + human summary). The UI shows a confirmation card; only the admin's click calls the normal server action. |
| Content | product descriptions in bulk, banner text, WhatsApp reply drafts to a customer | Reuses `ai-copy.ts` prompts and the claim check. |

Building blocks:

- **Wrapper:** extend `completeChat` with tool calls (OpenAI-compatible `tools` / `tool_calls`) and streaming for the chat panel. Keep one place that talks to the provider.
- **System prompt:** a versioned file per assistant (`features/assistant/prompts/admin.ts`), stable text first (cache-friendly), store facts injected from `getStoreProfile()`.
- **Tools / MCP:** define tools once in a registry (`name`, Zod input, handler, `permission`, `mode: read | propose`). Expose the same registry (a) to the in-app chat and (b) later as an **MCP server** (`/api/mcp`, admin token, read tools only at first) so the owner can use the store from Claude Desktop or similar clients.
- **RBAC:** each tool declares the role it needs (`admin` today; later e.g. `staff` without settings/money tools). The registry filters tools by the session's role before the model sees them — a tool the user can't call is never offered.
- **Guardrails:** Zod on every tool input; tool count per turn capped; write tools are `propose` only; output claim check for storefront text; refusal/empty handling; per-admin daily token budget.
- **Caching:** cache tool results that are already cached elsewhere (`unstable_cache` tags) and provider-side prompt caching of the stable system prompt where the provider supports it. No caching of personal data in shared caches.
- **Logging:** extend the JSON line with `assistant`, `tool`, `userId`, token counts, latency, outcome; store conversation metadata (not content) in a table for usage/cost per admin. Content logging only with an explicit owner decision (KVKK).
- **Evaluation:** a small set of real questions with expected tool calls/answers, run before changing the prompt or model.

## Phase B — RAG over the store's own content

Needed by the customer assistant and useful for the admin one.

- Sources: published product texts (name, brand, description, usage, ingredients, category), the four legal pages, shipping/payment rules from settings, FAQ written by the owner.
- Index: Postgres **pgvector** on the Neon DB (one `content_embeddings` table: source type, source id, locale, chunk, embedding, `updatedAt`) + the existing `pg_trgm` for keyword match → hybrid search. Re-embed on product/page save (same place that calls `reindexSearchText`). Needs a migration and an embeddings model (provider decision).
- Retrieval returns chunks with their source ids; answers cite the product/page link. Only **published** content is indexed for customers.

## Phase C — customer assistant (storefront)

- «اسأل عن منتج» on the product page and a help chat: product questions, what suits dry skin, shipping/returns rules, order status (only after number + phone, reusing `trackOrder` and its limit).
- Separate `CUSTOMER_AI_*`, Turnstile on the first message, per-IP limits (`lib/rate-limit.ts`), short answers, no medical advice (redirect to a pharmacist/doctor), never invents prices or stock — both come from tools.
- Product suggestions come back as product ids rendered with the normal `<ProductCard>` (real prices, both currencies).

## Open decisions for the owner

1. Provider and model per assistant (Gemini today) and a monthly budget.
2. Whether conversation content may be stored (KVKK notice must mention it if yes).
3. Which write actions the admin assistant may propose in Phase A.
4. Embeddings provider for Phase B.
