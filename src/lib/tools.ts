import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';
import { openai } from '@ai-sdk/openai';
import type { ToolSet } from 'ai';
import type { ModelRef, ToolId } from './db';
import { makesImages, modelInfo, type ModelInfo } from './models';
import { presetById, type ProviderKind } from './presets';

export interface ToolInfo {
  id: ToolId;
  name: string;
  detail: string;
}

export const TOOLS: ToolInfo[] = [
  { id: 'search', name: 'Web search', detail: 'Find current information' },
  { id: 'page', name: 'Read web pages', detail: 'Open links you put in a message' },
  { id: 'code', name: 'Run code', detail: 'Calculate, analyse data and draw charts in Python' },
  { id: 'files', name: 'Search your documents', detail: 'Look things up in files you add to this chat' },
  { id: 'image', name: 'Create images', detail: 'Draw and edit pictures' },
  { id: 'maps', name: 'Google Maps', detail: 'Look up places' },
];

export const toolName = (id: ToolId) => TOOLS.find((t) => t.id === id)!.name;

const kindOf = (m: ModelRef): ProviderKind => presetById(m.presetId)?.kind ?? 'compatible';

const SUPPORT: Record<ProviderKind, ToolId[]> = {
  openai: ['search', 'code', 'files', 'image'],
  anthropic: ['search', 'page', 'code'],
  google: ['search', 'page', 'code', 'files', 'image', 'maps'],
  compatible: [],
};

/** Provider names for the tool list, such as "OpenAI, Google". */
export const providersOf = (id: ToolId) =>
  ([['openai', 'OpenAI'], ['anthropic', 'Anthropic'], ['google', 'Google']] as const)
    .filter(([kind]) => SUPPORT[kind].includes(id))
    .map(([, name]) => name)
    .join(', ');

export interface ToolPlan {
  use: ToolId[];
  /** Why each other tool was left out, in words for the user. */
  notes: string[];
}

/**
 * Works out which of the wanted tools a model can take in one request.
 * Sending one it can't use makes the provider reject the whole message.
 */
export function planTools(model: ModelRef, wanted: ToolId[], info: ModelInfo | undefined = modelInfo(model)): ToolPlan {
  const kind = kindOf(model);
  const notes: string[] = [];
  const drop = (id: ToolId, why: string) => {
    notes.push(`${toolName(id)}: ${why}`);
    return false;
  };

  let use = wanted.filter((id) => {
    if (!SUPPORT[kind].includes(id)) {
      return drop(id, kind === 'compatible' ? `not available through ${model.provider}` : `${model.provider} doesn't offer this`);
    }
    if ((id === 'search' || id === 'page' || id === 'code') && info?.can?.[id] === false) return drop(id, `${model.name} doesn't support this`);
    if (kind === 'openai' && id === 'image' && !openaiDraws(model.modelId)) return drop(id, `${model.name} doesn't support this. Try a full-size GPT-5.2 or newer`);
    if (kind === 'google') {
      if (makesImages(model.modelId)) return id === 'search' || id === 'image' || drop(id, `${model.name} doesn't support this`);
      if (id === 'image') return drop(id, 'pick a Gemini image model, such as Nano Banana, to create images with Google');
    }
    return true;
  });

  if (kind === 'google' && use.length > 1) {
    if (use.includes('files')) {
      for (const id of use) if (id !== 'files') drop(id, "Gemini can't use this together with document search");
      use = ['files'];
    } else if (use.includes('maps') && geminiVersion(model.modelId) < 3.5) {
      use = use.filter((id) => id !== 'maps' || drop(id, `${model.name} can't use this together with other tools`));
    }
  }
  return { use, notes };
}

/** From OpenAI's list of models with image support: GPT-5.2 and later, but not nano or codex. */
function openaiDraws(id: string) {
  if (id === 'chat-latest') return true;
  const version = /^gpt-(\d+(?:\.\d+)?)/.exec(id)?.[1];
  return !!version && Number(version) >= 5.2 && !/nano|codex/.test(id);
}

/** Models named without a number (Helium) are newer than the numbered ones this matters for. */
const geminiVersion = (id: string) => Number(/gemini-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 99);

/** The SDK definitions. `storeId` is the provider's copy of the user's documents. */
export function buildTools(model: ModelRef, use: ToolId[], storeId?: string): ToolSet {
  const has = (id: ToolId) => use.includes(id);
  const tools: ToolSet = {};
  switch (kindOf(model)) {
    case 'openai':
      if (has('search')) tools.web_search = openai.tools.webSearch();
      if (has('code')) tools.code_interpreter = openai.tools.codeInterpreter();
      if (has('image')) tools.image_generation = openai.tools.imageGeneration({ outputFormat: 'webp' });
      if (has('files') && storeId) tools.file_search = openai.tools.fileSearch({ vectorStoreIds: [storeId] });
      break;
    case 'anthropic':
      // The basic versions work on every current Claude model and mix freely with running code.
      if (has('search')) tools.web_search = anthropic.tools.webSearch_20250305({ maxUses: 5 });
      if (has('page')) tools.web_fetch = anthropic.tools.webFetch_20250910({ maxUses: 5, citations: { enabled: true } });
      if (has('code')) tools.code_execution = anthropic.tools.codeExecution_20250825();
      break;
    case 'google':
      if (has('search')) tools.google_search = google.tools.googleSearch({});
      if (has('page')) tools.url_context = google.tools.urlContext({});
      if (has('code')) tools.code_execution = google.tools.codeExecution({});
      if (has('maps')) tools.google_maps = google.tools.googleMaps({});
      if (has('files') && storeId) tools.file_search = google.tools.fileSearch({ fileSearchStoreNames: [storeId] });
      break;
  }
  return tools;
}

const STEP_TOOL: Record<string, ToolId> = {
  web_search: 'search', google_search: 'search', web_fetch: 'page', url_context: 'page',
  code_interpreter: 'code', code_execution: 'code', image_generation: 'image', file_search: 'files', google_maps: 'maps',
};
export const stepTool = (name: string): ToolId | undefined => STEP_TOOL[name];

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
const list = (v: unknown) => (Array.isArray(v) ? v : []);

/** The part of a call worth showing: the search, the address or the code. */
export function describeInput(input: any): string | undefined {
  return text(input?.query) ?? text(input?.url) ?? text(input?.code) ?? text(input?.command) ?? text(input?.file_text);
}

export function describeOutput(tool: ToolId, output: any): { input?: string; output?: string } {
  if (tool === 'search') return { input: text(output?.action?.query) ?? text(list(output?.action?.queries).join(', ')) };
  if (tool === 'files') return { input: text(list(output?.queries).join(', ')) };
  if (tool !== 'code') return {};
  const logs = list(output?.outputs).map((o) => o?.logs).filter(Boolean).join('\n');
  return { output: text(logs) ?? text([output?.stdout, output?.stderr].filter(Boolean).join('\n')) ?? text(output?.output) };
}

/** Claude's code tool can write files, but Anthropic blocks browsers from downloading them. */
export const madeUnreachableFile = (output: any) => list(output?.content).some((c) => c?.file_id);
