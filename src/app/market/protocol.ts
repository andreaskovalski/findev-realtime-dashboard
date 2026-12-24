import { InstrumentAggregate } from './aggregate';
import { ProducerSettings } from './settings';

// Messages between the main thread and the market worker.
// Each Apply starts a new run with its own runId. Every message about a run carries that id,
// so a message that was already on its way when a new run started can be recognised and dropped.

export type WorkerRequest =
  | { type: 'init'; wasmUrl: string }
  | { type: 'apply'; runId: number; seed: number; settings: ProducerSettings }
  | { type: 'pause'; runId: number }
  | { type: 'resume'; runId: number };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'status'; runId: number; status: 'running' | 'paused' }
  | { type: 'batch'; runId: number; aggregates: InstrumentAggregate[] }
  /** runId is null when the worker failed before any run started. */
  | { type: 'error'; runId: number | null; message: string };
