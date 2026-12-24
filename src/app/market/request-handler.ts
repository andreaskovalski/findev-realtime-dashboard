import { createGenerator } from './generator';
import { Producer } from './producer';
import { WorkerRequest, WorkerResponse } from './protocol';

/** What the worker does with each message. Separate from the worker file, so it can be tested. */
export function createRequestHandler(send: (message: WorkerResponse) => void) {
  let producer: Producer | null = null;

  async function loadProducer(wasmUrl: string): Promise<void> {
    try {
      // The file name has no hash, so ask the server whether the cached copy is still current.
      const response = await fetch(wasmUrl, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${wasmUrl}`);
      producer = new Producer(await createGenerator(await response.arrayBuffer()), send);
      send({ type: 'ready' });
    } catch (error) {
      send({ type: 'error', runId: null, message: `Could not load the Wasm generator: ${error}` });
    }
  }

  return async (request: WorkerRequest): Promise<void> => {
    switch (request.type) {
      case 'init':
        await loadProducer(request.wasmUrl);
        break;
      case 'apply':
        producer?.apply(request.runId, request.seed, request.settings);
        break;
      case 'pause':
        producer?.pause(request.runId);
        break;
      case 'resume':
        producer?.resume(request.runId);
        break;
    }
  };
}
