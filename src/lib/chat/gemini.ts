import type { ChatStateView } from "./nlp";
import { SYSTEM_PROMPT, buildContext } from "./nlp";

export interface ChatMessage {
  role: "user" | "model";
  text: string;
}

const MODEL = import.meta.env.VITE_GEMINI_MODEL || "gemini-2.5-flash";

export function hasGeminiKey(): boolean {
  return Boolean(import.meta.env.VITE_GEMINI_API_KEY);
}

/**
 * Calls Gemini with the live queue state as context. Resolves to null when there is no key,
 * the network fails or the request times out — the widget then falls back to the rule-based answers.
 */
export async function askGemini(history: ChatMessage[], question: string, state: ChatStateView): Promise<string | null> {
  const key = import.meta.env.VITE_GEMINI_API_KEY;
  if (!key) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const contents = [
      ...history.slice(-10).map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.text }] })),
      { role: "user", parts: [{ text: `LIVE SYSTEM STATE:\n${buildContext(state)}\n\nQUESTION: ${question}` }] },
    ];
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
