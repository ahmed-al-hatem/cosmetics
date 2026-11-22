/** قيم `reasoning_effort` المسموحة (OpenAI-compatible؛ Gemini بيقبلها) — نقي، للفورم والسيرفر */
export const REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];
