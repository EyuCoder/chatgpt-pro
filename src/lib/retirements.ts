/**
 * Shutdown dates for providers whose model lists don't include them.
 * OpenAI, Anthropic, Mistral and OpenRouter report their own, so they aren't here.
 * Checked 2026-12-31 against:
 *   https://aistudio.google.com/docs/deprecations
 *   https://console.groq.com/docs/deprecations
 *   https://api-docs.deepseek.com/updates/
 */
export interface Retirement {
  /** YYYY-MM-DD. Missing when the provider has deprecated the model without a date. */
  retires?: string;
  replacement?: string;
}

const r = (retires: string | undefined, replacement?: string): Retirement => ({ retires, replacement });

export const RETIREMENTS: Record<string, Record<string, Retirement>> = {
  google: {
    'gemini-4-argon': r('2026-12-15', 'gemini-4-carbon'),
    'gemini-2.5-pro': r('2026-12-01', 'gemini-3.8-flash'),
    'gemini-2.5-flash': r('2026-12-01', 'gemini-3.5-flash-lite'),
    'gemini-3.5-flash': r(undefined, 'gemini-3.6-flash'),
    'gemini-3.7-flash': r(undefined, 'gemini-3.8-flash'),
    'gemini-3.1-flash-lite': r('2027-05-07', 'gemini-3.5-flash-lite'),
    'gemini-3-pro-preview': r('2026-03-09', 'gemini-3.1-pro-preview'),
    'gemini-3.1-flash-lite-preview': r('2026-05-25', 'gemini-3.1-flash-lite'),
    'gemini-2.5-computer-use-preview-10-2025': r('2026-07-28', 'gemini-3.8-flash'),
    'gemini-2.5-flash-lite-preview-09-2025': r('2026-03-31', 'gemini-3.1-flash-lite'),
    'gemini-2.5-flash-preview-09-2025': r('2026-02-17', 'gemini-3.5-flash-lite'),
    'gemini-2.0-flash': r('2026-06-01', 'gemini-3.6-flash'),
    'gemini-2.0-flash-001': r('2026-06-01', 'gemini-3.6-flash'),
    'gemini-2.0-flash-lite': r('2026-06-01', 'gemini-3.1-flash-lite'),
    'gemini-2.0-flash-lite-001': r('2026-06-01', 'gemini-3.1-flash-lite'),
    'gemini-robotics-er-1.5-preview': r('2026-04-30', 'gemini-robotics-er-2-preview'),
    'gemini-robotics-er-1.6-preview': r('2026-08-31', 'gemini-robotics-er-2-preview'),
  },
  groq: {
    'groq/compound': r('2026-09-21'),
    'groq/compound-mini': r('2026-09-21'),
    'qwen/qwen3.6-27b': r('2026-09-14', 'qwen/qwen3.8-27b'),
    'llama-3.1-8b-instant': r('2026-08-16', 'openai/gpt-oss-20b'),
    'llama-3.3-70b-versatile': r('2026-08-16', 'openai/gpt-oss-120b'),
    'qwen/qwen3-32b': r('2026-07-17', 'openai/gpt-oss-120b'),
    'meta-llama/llama-4-scout-17b-16e-instruct': r('2026-07-17', 'openai/gpt-oss-120b'),
    'moonshotai/kimi-k2-instruct-0905': r('2026-04-15', 'openai/gpt-oss-120b'),
    'meta-llama/llama-4-maverick-17b-128e-instruct': r('2026-03-09', 'openai/gpt-oss-120b'),
    'meta-llama/llama-guard-4-12b': r('2026-03-05', 'openai/gpt-oss-safeguard-20b'),
  },
  deepseek: {
    'deepseek-chat': r('2026-07-24', 'deepseek-flash'),
    'deepseek-reasoner': r('2026-07-24', 'deepseek-flash'),
    // Announced as retired in the 2026-09-10 change log.
    'deepseek-v4-flash': r('2026-09-10', 'deepseek-flash'),
    'deepseek-v4-flash-vision-exp': r('2026-09-10', 'deepseek-flash'),
  },
};
