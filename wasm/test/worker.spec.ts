import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addBatch, createTotals } from '../../src/app/market/metrics';
import { WorkerResponse } from '../../src/app/market/protocol';
import { createRequestHandler } from '../../src/app/market/request-handler';

// The worker's message handling with the compiled Wasm module; only fetch and time are faked.
const wasmBytes = readFileSync(new URL('../../public/market.wasm', import.meta.url));
const SETTINGS = { instrumentCount: 3, updatesPerBatch: 40, batchIntervalMs: 100 };

describe('worker request handling', () => {
  let sent: WorkerResponse[];
  let handle: ReturnType<typeof createRequestHandler>;

  const batches = () => sent.flatMap((message) => (message.type === 'batch' ? [message] : []));
  const init = () => handle({ type: 'init', wasmUrl: 'market.wasm' });
  const apply = () => handle({ type: 'apply', runId: 1, seed: 7, settings: SETTINGS });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', async () => new Response(wasmBytes));
    sent = [];
    handle = createRequestHandler((message) => sent.push(message));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reports ready once the module is loaded', async () => {
    await init();
    expect(sent).toEqual([{ type: 'ready' }]);
  });

  it.each([
    ['the server answers 404', async () => new Response(null, { status: 404 })],
    ['the file is not a Wasm module', async () => new Response('<html>')],
    ['the request fails', () => Promise.reject(new Error('offline'))],
  ])('reports an error when %s', async (_, fakeFetch) => {
    vi.stubGlobal('fetch', fakeFetch);
    await init();
    expect(sent).toEqual([expect.objectContaining({ type: 'error', runId: null })]);
  });

  it('reports an error when the generator rejects the settings', async () => {
    await init();
    await handle({
      type: 'apply',
      runId: 1,
      seed: 7,
      settings: { ...SETTINGS, instrumentCount: 51 },
    });
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([{ type: 'ready' }, expect.objectContaining({ type: 'error', runId: 1 })]);
  });

  it('pauses and resumes the run', async () => {
    await init();
    await apply();
    await handle({ type: 'pause', runId: 1 });
    vi.advanceTimersByTime(1000);
    expect(batches()).toHaveLength(0);

    await handle({ type: 'resume', runId: 1 });
    vi.advanceTimersByTime(1000);
    expect(batches()).toHaveLength(10);
  });

  it('counts every generated trade, from Wasm to the totals', async () => {
    await init();
    await apply();
    vi.advanceTimersByTime(2500);

    let totals = createTotals(SETTINGS.instrumentCount);
    for (const { aggregates } of batches()) totals = addBatch(totals, aggregates);

    expect(batches()).toHaveLength(25);
    const trades = totals.reduce((sum, instrument) => sum + instrument.tradeCount, 0);
    expect(trades).toBe(25 * SETTINGS.updatesPerBatch);
  });
});
