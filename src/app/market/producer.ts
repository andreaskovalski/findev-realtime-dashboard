import { aggregateBatch } from './aggregate';
import { Generator } from './generator';
import { WorkerResponse } from './protocol';
import { ProducerSettings } from './settings';

/** Runs the generator on a timer. Lives inside the worker; there is exactly one per worker. */
export class Producer {
  private runId = 0;
  private settings: ProducerSettings | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly generator: Generator,
    private readonly send: (message: WorkerResponse) => void,
  ) {}

  /** Replaces the current run, if any, and starts generating, also when it was paused. */
  apply(runId: number, seed: number, settings: ProducerSettings): void {
    this.stopTimer();
    this.runId = runId;
    this.settings = settings;
    try {
      this.generator.init(seed, settings.instrumentCount);
    } catch (error) {
      this.fail(error);
      return;
    }
    this.startTimer(settings);
  }

  pause(runId: number): void {
    if (runId !== this.runId) return;
    this.stopTimer();
    this.send({ type: 'status', runId, status: 'paused' });
  }

  /** Continues from the generator's kept state. The paused time is not made up for. */
  resume(runId: number): void {
    if (runId !== this.runId || !this.settings || this.timer !== null) return;
    this.startTimer(this.settings);
  }

  private startTimer({ updatesPerBatch, batchIntervalMs }: ProducerSettings): void {
    this.timer = setInterval(() => this.produce(updatesPerBatch), batchIntervalMs);
    this.send({ type: 'status', runId: this.runId, status: 'running' });
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private produce(updatesPerBatch: number): void {
    try {
      const batch = this.generator.generateBatch(updatesPerBatch);
      const aggregates = aggregateBatch(batch, this.generator.layout);
      this.send({ type: 'batch', runId: this.runId, aggregates });
    } catch (error) {
      this.fail(error);
    }
  }

  private fail(error: unknown): void {
    this.stopTimer();
    this.send({ type: 'error', runId: this.runId, message: `Data generation failed: ${error}` });
  }
}
