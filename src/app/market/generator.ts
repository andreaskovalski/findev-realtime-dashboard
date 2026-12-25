const LAYOUT_KEYS = [
  'INSTRUMENT',
  'PRICE',
  'QUANTITY',
  'BID',
  'ASK',
  'BID_QUANTITY',
  'ASK_QUANTITY',
  'STRIDE',
] as const;

/** Position of each field inside one update, and the update's length (STRIDE). Defined in Wasm. */
export type UpdateLayout = Record<(typeof LAYOUT_KEYS)[number], number>;

export interface Generator {
  readonly layout: UpdateLayout;
  init(seed: number, instrumentCount: number): void;
  /**
   * Returns `count` updates as one flat array, arranged as described by `layout`.
   * The array is a view into Wasm memory: the next call overwrites it.
   */
  generateBatch(count: number): Int32Array;
}

interface WasmExports {
  memory: WebAssembly.Memory;
  init(seed: number, instrumentCount: number): void;
  generateBatch(count: number): number;
}

export async function createGenerator(wasmBytes: BufferSource): Promise<Generator> {
  const { instance } = await WebAssembly.instantiate(wasmBytes);
  const wasm = instance.exports as unknown as WasmExports;
  const layout = readLayout(instance.exports);
  return {
    layout,
    init: (seed, instrumentCount) => wasm.init(seed, instrumentCount),
    generateBatch: (count) => {
      const address = wasm.generateBatch(count);
      return new Int32Array(wasm.memory.buffer, address, count * layout.STRIDE);
    },
  };
}

/** Reads and checks the layout, so that a wrong module fails on load and not while it runs. */
export function readLayout(wasmExports: WebAssembly.Exports): UpdateLayout {
  const layout = {} as UpdateLayout;
  for (const key of LAYOUT_KEYS) {
    const value = wasmExports[key];
    if (!(value instanceof WebAssembly.Global)) {
      throw new Error(`The Wasm module does not export ${key}`);
    }
    layout[key] = value.value;
  }

  const { STRIDE, ...positions } = layout;
  const offsets = Object.values(positions);
  const inRange = offsets.every((offset) => offset >= 0 && offset < STRIDE);
  if (!inRange || new Set(offsets).size !== offsets.length) {
    throw new Error(`The Wasm module exports an invalid update layout: ${JSON.stringify(layout)}`);
  }
  return layout;
}
