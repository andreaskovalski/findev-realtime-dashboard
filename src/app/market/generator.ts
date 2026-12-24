/** Number of integers per update in a batch. Must match STRIDE in wasm/assembly/index.ts. */
export const UPDATE_STRIDE = 7;

export interface Generator {
  init(seed: number, instrumentCount: number): void;
  /**
   * Returns `count` updates as one flat array, UPDATE_STRIDE integers each.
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
  return {
    init: (seed, instrumentCount) => wasm.init(seed, instrumentCount),
    generateBatch: (count) => {
      const address = wasm.generateBatch(count);
      return new Int32Array(wasm.memory.buffer, address, count * UPDATE_STRIDE);
    },
  };
}
