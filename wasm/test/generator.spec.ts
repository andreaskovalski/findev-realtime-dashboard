import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createGenerator,
  Generator,
  readLayout,
  UpdateLayout,
} from '../../src/app/market/generator';
import { TEST_LAYOUT } from '../../src/app/market/testing';

const wasmBytes = readFileSync(new URL('../../public/market.wasm', import.meta.url));
const SEED = 12345;

interface Update {
  instrument: number;
  price: number;
  quantity: number;
  bid: number;
  ask: number;
  bidQuantity: number;
  askQuantity: number;
}

function toUpdates(batch: Int32Array, layout: UpdateLayout): Update[] {
  const updates: Update[] = [];
  for (let i = 0; i < batch.length; i += layout.STRIDE) {
    updates.push({
      instrument: batch[i + layout.INSTRUMENT],
      price: batch[i + layout.PRICE],
      quantity: batch[i + layout.QUANTITY],
      bid: batch[i + layout.BID],
      ask: batch[i + layout.ASK],
      bidQuantity: batch[i + layout.BID_QUANTITY],
      askQuantity: batch[i + layout.ASK_QUANTITY],
    });
  }
  return updates;
}

describe('Wasm market generator', () => {
  let generator: Generator;

  beforeEach(async () => {
    generator = await createGenerator(wasmBytes);
  });

  it.each([1, 7, 100, 1000])('returns exactly %i updates when asked for them', (count) => {
    generator.init(SEED, 5);
    expect(generator.generateBatch(count)).toHaveLength(count * generator.layout.STRIDE);
  });

  it('generates only valid values over many updates', () => {
    generator.init(SEED, 50);
    const invalid: Update[] = [];
    for (let i = 0; i < 100; i++) {
      invalid.push(
        ...toUpdates(generator.generateBatch(1000), generator.layout).filter(
          (u) =>
            !(
              u.instrument >= 0 &&
              u.instrument < 50 &&
              u.bid > 0 &&
              u.bid < u.ask &&
              (u.price === u.bid || u.price === u.ask) &&
              u.quantity > 0 &&
              u.bidQuantity >= 0 &&
              u.askQuantity >= 0
            ),
        ),
      );
    }
    expect(invalid).toEqual([]);
  });

  it('updates every instrument and trades at both bid and ask', () => {
    generator.init(SEED, 50);
    const updates = toUpdates(generator.generateBatch(1000), generator.layout);
    expect(new Set(updates.map((u) => u.instrument)).size).toBe(50);
    expect(updates.some((u) => u.price === u.bid)).toBe(true);
    expect(updates.some((u) => u.price === u.ask)).toBe(true);
  });

  it('moves each price in small steps, also from one batch to the next', () => {
    generator.init(SEED, 3);
    const previous = new Map<number, number>();
    let moved = 0;
    for (let i = 0; i < 200; i++) {
      for (const { instrument, bid, ask } of toUpdates(
        generator.generateBatch(20),
        generator.layout,
      )) {
        const middle = (bid + ask) / 2;
        const before = previous.get(instrument);
        if (before !== undefined) {
          // 0.1% random step; the 5 cents cover the spread noise and the pull to the opening price
          expect(Math.abs(middle - before)).toBeLessThanOrEqual(before * 0.001 + 5);
          if (middle !== before) moved++;
        }
        previous.set(instrument, middle);
      }
    }
    expect(moved).toBeGreaterThan(1000);
  });

  it.each([1, 2, 3])('keeps a price near its opening level in a long run (seed %i)', (seed) => {
    const { PRICE, STRIDE } = generator.layout;
    generator.init(seed, 1);
    const opening = generator.generateBatch(1)[PRICE];
    let lowest = opening;
    let highest = opening;
    // One million updates: about 50 seconds at the maximum rate
    for (let i = 0; i < 1000; i++) {
      const batch = generator.generateBatch(1000);
      for (let offset = 0; offset < batch.length; offset += STRIDE) {
        lowest = Math.min(lowest, batch[offset + PRICE]);
        highest = Math.max(highest, batch[offset + PRICE]);
      }
    }
    expect(lowest).toBeGreaterThan(opening * 0.6);
    expect(highest).toBeLessThan(opening * 1.4);
  });

  it('repeats the same data for the same seed and differs for another seed', () => {
    generator.init(SEED, 5);
    const first = generator.generateBatch(100).slice();
    generator.init(SEED, 5);
    expect(generator.generateBatch(100)).toEqual(first);
    generator.init(SEED + 1, 5);
    expect(generator.generateBatch(100)).not.toEqual(first);
  });

  it('refuses to load a module that does not describe its layout', async () => {
    const emptyModule = Uint8Array.of(0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00);
    await expect(createGenerator(emptyModule)).rejects.toThrow('does not export INSTRUMENT');
  });

  it.each([
    ['two fields share a position', { QUANTITY: 1 }],
    ['a field lies outside the update', { ASK_QUANTITY: 7 }],
    ['a position is negative', { INSTRUMENT: -1 }],
    ['the stride is zero', { STRIDE: 0 }],
  ])('refuses a layout in which %s', (_, change) => {
    const toExports = (layout: UpdateLayout) =>
      Object.fromEntries(
        Object.entries(layout).map(([name, value]) => [
          name,
          new WebAssembly.Global({ value: 'i32' }, value),
        ]),
      );
    expect(readLayout(toExports(TEST_LAYOUT))).toEqual(TEST_LAYOUT);
    expect(() => readLayout(toExports({ ...TEST_LAYOUT, ...change }))).toThrow(
      'invalid update layout',
    );
  });

  it('gives every field its own position within an update', () => {
    const { STRIDE, ...positions } = generator.layout;
    expect(Object.values(positions).sort()).toEqual([...Array(STRIDE).keys()]);
  });

  it('works with seed 0', () => {
    generator.init(0, 5);
    const prices = toUpdates(generator.generateBatch(100), generator.layout).map((u) => u.price);
    expect(new Set(prices).size).toBeGreaterThan(10);
  });

  it('rejects sizes that do not fit its buffers', () => {
    expect(() => generator.init(SEED, 51)).toThrow();
    generator.init(SEED, 5);
    expect(() => generator.generateBatch(0)).toThrow();
    expect(() => generator.generateBatch(1001)).toThrow();
  });
});
