export type ProviderKind = 'openai' | 'anthropic' | 'google' | 'compatible';

export interface Preset {
  id: string;
  name: string;
  kind: ProviderKind;
  baseURL: string;
  /** Where the user creates a key. */
  keyUrl: string;
  color: string;
  note?: string;
}

/** Every provider here was checked to accept requests sent directly from a web page. */
export const PRESETS: Preset[] = [
  { id: 'openrouter', name: 'OpenRouter', kind: 'compatible', baseURL: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/settings/keys', color: '#8b6fe8', note: 'Hundreds of models' },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseURL: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys', color: '#1f9e86', note: 'GPT models' },
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', baseURL: 'https://api.anthropic.com/v1', keyUrl: 'https://platform.claude.com/settings/keys', color: '#d4704a', note: 'Claude models' },
  { id: 'google', name: 'Google', kind: 'google', baseURL: 'https://generativelanguage.googleapis.com/v1beta', keyUrl: 'https://aistudio.google.com/apikey', color: '#3f83ea', note: 'Gemini models' },
  { id: 'groq', name: 'Groq', kind: 'compatible', baseURL: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys', color: '#e2573b', note: 'Fast open models' },
  { id: 'mistral', name: 'Mistral', kind: 'compatible', baseURL: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys', color: '#e8912c' },
  { id: 'deepseek', name: 'DeepSeek', kind: 'compatible', baseURL: 'https://api.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys', color: '#5570f0' },
  { id: 'xai', name: 'xAI', kind: 'compatible', baseURL: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai', color: '#7b8794', note: 'Grok models' },
  { id: 'together', name: 'Together', kind: 'compatible', baseURL: 'https://api.together.xyz/v1', keyUrl: 'https://api.together.ai/settings/api-keys', color: '#c9559b' },
  { id: 'fireworks', name: 'Fireworks', kind: 'compatible', baseURL: 'https://api.fireworks.ai/inference/v1', keyUrl: 'https://app.fireworks.ai/settings/users/api-keys', color: '#a34fd0' },
  { id: 'cohere', name: 'Cohere', kind: 'compatible', baseURL: 'https://api.cohere.ai/compatibility/v1', keyUrl: 'https://dashboard.cohere.com/api-keys', color: '#2f8f5b', note: 'Command models' },
];

/** Local servers that only need an address, filled in for the user. */
export const LOCAL_SERVERS = [
  { id: 'ollama', name: 'Ollama', baseURL: 'http://localhost:11434/v1', note: 'Models on this computer' },
  { id: 'lmstudio', name: 'LM Studio', baseURL: 'http://localhost:1234/v1', note: 'Models on this computer' },
];

export const CUSTOM_COLOR = '#a58b3c';

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);
export const colorOf = (presetId: string) => presetById(presetId)?.color ?? CUSTOM_COLOR;
