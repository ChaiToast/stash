/**
 * Sorting one save. The test uses the model already on this computer, so it needs no new
 * account. A hosted version would put a cloud model behind the same function.
 */

import { SCHEMA, SYSTEM, ask, tidy } from './brief.mjs';

const HOST = process.env.OLLAMA_HOST?.startsWith('http') ? process.env.OLLAMA_HOST : 'http://127.0.0.1:11434';
const MODEL = process.env.STASH_MODEL || 'qwen3:4b';
export { CATEGORIES } from './brief.mjs';

/** The model is not answering, so the save is fine and should wait. */
export class SorterDown extends Error {}

export async function sortSave(save) {
  let res;
  try {
    res = await fetch(`${HOST}/api/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, system: SYSTEM, stream: false, think: false, format: SCHEMA,
        prompt: ask(save),
        options: { temperature: 0.1, num_ctx: 8192, num_predict: 400 },
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (err) { throw new SorterDown(err.message); }
  if (!res.ok) throw new SorterDown(`the model answered ${res.status}`);

  return tidy(JSON.parse((await res.json()).response));
}
