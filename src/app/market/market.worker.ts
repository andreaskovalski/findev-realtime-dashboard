import { createGenerator } from './generator';
import { Producer } from './producer';
import { WorkerRequest, WorkerResponse } from './protocol';

let producer: Producer | null = null;

function send(message: WorkerResponse): void {
  postMessage(message);
}

async function loadProducer(wasmUrl: string): Promise<void> {
  try {
    const response = await fetch(wasmUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${wasmUrl}`);
    producer = new Producer(await createGenerator(await response.arrayBuffer()), send);
    send({ type: 'ready' });
  } catch (error) {
    send({ type: 'error', runId: null, message: `Could not load the Wasm generator: ${error}` });
  }
}

addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => {
  switch (data.type) {
    case 'init':
      void loadProducer(data.wasmUrl);
      break;
    case 'apply':
      producer?.apply(data.runId, data.seed, data.settings);
      break;
    case 'pause':
      producer?.pause(data.runId);
      break;
    case 'resume':
      producer?.resume(data.runId);
      break;
  }
});
