import { InstrumentAggregate } from './aggregate';
import { UpdateLayout } from './generator';
import { WorkerRequest, WorkerResponse } from './protocol';

/** Field order used by hand-written batches in tests. */
export const TEST_LAYOUT: UpdateLayout = {
  INSTRUMENT: 0,
  PRICE: 1,
  QUANTITY: 2,
  BID: 3,
  ASK: 4,
  BID_QUANTITY: 5,
  ASK_QUANTITY: 6,
  STRIDE: 7,
};

/** Stands in for the real worker in tests: records requests, and lets a test send responses. */
export class FakeWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly requests: WorkerRequest[] = [];
  terminated = false;

  postMessage(request: WorkerRequest): void {
    this.requests.push(request);
  }

  terminate(): void {
    this.terminated = true;
  }

  respond(data: WorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<WorkerResponse>);
  }
}

/** One trade of 10 units at $100, with a $0.04 spread and an imbalance of 0.2. */
export const SAMPLE_AGGREGATE: InstrumentAggregate = {
  instrument: 0,
  lastPriceCents: 10000,
  bidCents: 10000,
  askCents: 10004,
  bidQuantity: 600,
  askQuantity: 400,
  tradeCount: 1,
  volume: 10,
  notionalCents: 100000,
};
