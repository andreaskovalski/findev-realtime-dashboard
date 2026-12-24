import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SETTINGS_LIMITS } from '../../src/app/market/settings';
import { SYMBOLS } from '../../src/app/market/symbols';

// The limits live in the form, in the Wasm buffers and in the symbol list. These keep them in step.
describe('limits', () => {
  it('has a unique symbol for every instrument the form allows', () => {
    expect(new Set(SYMBOLS).size).toBe(SYMBOLS.length);
    expect(SYMBOLS.length).toBeGreaterThanOrEqual(SETTINGS_LIMITS.instrumentCount.max);
  });

  it('sizes the Wasm buffers to the form maximums', async () => {
    const bytes = readFileSync(new URL('../../public/market.wasm', import.meta.url));
    const { instance } = await WebAssembly.instantiate(bytes);
    const value = (name: string) => (instance.exports[name] as WebAssembly.Global).value;
    expect(value('MAX_INSTRUMENTS')).toBe(SETTINGS_LIMITS.instrumentCount.max);
    expect(value('MAX_UPDATES')).toBe(SETTINGS_LIMITS.updatesPerBatch.max);
  });
});
