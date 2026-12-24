import { WorkerRequest } from './protocol';
import { createRequestHandler } from './request-handler';

const handle = createRequestHandler((message) => postMessage(message));

addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => void handle(data));
