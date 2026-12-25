import { DestroyRef, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { InstrumentMetrics, InstrumentTotals, addBatch, createTotals, toMetrics } from './metrics';
import { WorkerRequest, WorkerResponse } from './protocol';
import { DEFAULT_SETTINGS, ProducerSettings } from './settings';
import { SYMBOLS } from './symbols';

export type ProducerStatus = 'starting' | 'running' | 'paused' | 'error';

export interface InstrumentRow extends InstrumentMetrics {
  symbol: string;
}

/** The screen is refreshed at most this often, however fast batches arrive. */
export const REFRESH_INTERVAL_MS = 100;

/** A worker that is not ready by then is reported as failed. */
export const LOAD_TIMEOUT_MS = 15_000;

/** Lets tests replace the real worker. */
export const WORKER_FACTORY = new InjectionToken<() => Worker>('WORKER_FACTORY', {
  providedIn: 'root',
  factory: () => () => new Worker(new URL('./market.worker', import.meta.url), { type: 'module' }),
});

/**
 * Owns the one market worker and the state of the current run.
 * Provided in root, so both pages share it and navigation does not affect the run.
 */
@Injectable({ providedIn: 'root' })
export class MarketDataService {
  private readonly createWorker = inject(WORKER_FACTORY);

  private readonly _status = signal<ProducerStatus>('starting');
  private readonly _errorMessage = signal<string | null>(null);
  private readonly _settings = signal(DEFAULT_SETTINGS);
  private readonly displayedTotals = signal<InstrumentTotals[]>([]);

  readonly status = this._status.asReadonly();
  readonly errorMessage = this._errorMessage.asReadonly();
  /** Settings of the current run. */
  readonly settings = this._settings.asReadonly();
  readonly rows = computed<InstrumentRow[]>(() =>
    this.displayedTotals().map((totals, i) => ({ symbol: SYMBOLS[i], ...toMetrics(totals) })),
  );
  readonly tradeCount = computed(() =>
    this.displayedTotals().reduce((sum, totals) => sum + totals.tradeCount, 0),
  );

  /** null before the first run and after an error. The next Apply creates a new one. */
  private worker: Worker | null = null;
  private workerReady = false;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  private runId = 0;
  /** Always up to date. Copied to displayedTotals when the screen is refreshed. */
  private totals: InstrumentTotals[] = [];
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.apply(DEFAULT_SETTINGS);
    inject(DestroyRef).onDestroy(() => {
      this.worker?.terminate();
      clearTimeout(this.loadTimer);
      this.cancelRefresh();
    });
  }

  /** Starts a new run with these settings and clears everything from the previous one. */
  apply(settings: ProducerSettings): void {
    this.runId++;
    this.totals = createTotals(settings.instrumentCount);
    this._settings.set(settings);
    this._status.set('starting');
    this._errorMessage.set(null);
    this.refresh();
    // If the worker is still loading, the run starts when it reports 'ready'.
    if (!this.worker) this.startWorker();
    else if (this.workerReady) this.sendApply();
  }

  pause(): void {
    this.send({ type: 'pause', runId: this.runId });
  }

  resume(): void {
    this.send({ type: 'resume', runId: this.runId });
  }

  private startWorker(): void {
    this.workerReady = false;
    try {
      this.worker = this.createWorker();
    } catch (error) {
      // For example, when a security policy forbids workers.
      this.fail(`The market data worker could not be created: ${error}`);
      return;
    }
    this.worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => this.handleMessage(data);
    this.worker.onerror = (event) =>
      this.fail(`The market data worker failed: ${event.message || 'it could not be loaded'}`);
    this.loadTimer = setTimeout(
      () => this.fail('The market data generator took too long to load'),
      LOAD_TIMEOUT_MS,
    );
    // Resolved against <base href>, so it also works when hosted in a subfolder.
    this.send({ type: 'init', wasmUrl: new URL('market.wasm', document.baseURI).href });
  }

  private handleMessage(message: WorkerResponse): void {
    if (message.type === 'ready') {
      this.workerReady = true;
      clearTimeout(this.loadTimer);
      this.sendApply();
      return;
    }
    // Drop anything that belongs to a previous run.
    if (message.runId !== null && message.runId !== this.runId) return;

    switch (message.type) {
      case 'status':
        this._status.set(message.status);
        // Show the final values at once, so nothing changes on screen after 'Paused'.
        if (message.status === 'paused') this.refresh();
        break;
      case 'batch':
        this.totals = addBatch(this.totals, message.aggregates);
        this.scheduleRefresh();
        break;
      case 'error':
        this.fail(message.message);
        break;
    }
  }

  private sendApply(): void {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.send({ type: 'apply', runId: this.runId, seed, settings: this._settings() });
  }

  private send(message: WorkerRequest): void {
    this.worker?.postMessage(message);
  }

  /** Every error ends here. The worker is stopped, so nothing can arrive after the error. */
  private fail(message: string): void {
    if (this.worker) {
      // A late event from this worker must not stop the next one.
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
    clearTimeout(this.loadTimer);
    this._status.set('error');
    this._errorMessage.set(message);
  }

  private scheduleRefresh(): void {
    this.refreshTimer ??= setTimeout(() => this.refresh(), REFRESH_INTERVAL_MS);
  }

  private refresh(): void {
    this.cancelRefresh();
    this.displayedTotals.set(this.totals);
  }

  private cancelRefresh(): void {
    if (this.refreshTimer !== null) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
  }
}
