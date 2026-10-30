import { readFileSync } from 'node:fs';
import path from 'node:path';

const cache = new Map<string, string>();

/**
 * Prompt templates are versioned files (PRD §7): `prompts/<name>.v<version>.md`. Bumping the
 * version invalidates the LLM cache for that prompt because the version is part of the key.
 */
export function loadPrompt(name: string, version: number): string {
  const key = `${name}.v${version}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const file = path.resolve(import.meta.dirname, 'prompts', `${key}.md`);
  const text = readFileSync(file, 'utf8').trim();
  cache.set(key, text);
  return text;
}

export const SYSTEM_PROMPT_VERSION = 1;
export const PERSONALIZE_PROMPT_VERSION = 1;
