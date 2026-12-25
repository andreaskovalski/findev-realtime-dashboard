import { TestBed } from '@angular/core/testing';
import {
  LOAD_TIMEOUT_MS,
  MarketDataService,
  REFRESH_INTERVAL_MS,
  WORKER_FACTORY,
} from './market-data.service';
import { DEFAULT_SETTINGS } from './settings';
import { FakeWorker, SAMPLE_AGGREGATE } from './testing';

const NEW_SETTINGS = { instrumentCount: 2, updatesPerBatch: 10, batchIntervalMs: 50 };

describe('MarketDataService', () => {
  let workers: FakeWorker[];
  let service: MarketDataService;
  let creationError: Error | null;

  const lastRequest = () => workers.at(-1)!.requests.at(-1);
  const sendBatch = (runId: number) =>
    workers.at(-1)!.respond({ type: 'batch', runId, aggregates: [SAMPLE_AGGREGATE] });
  const refreshScreen = () => vi.advanceTimersByTime(REFRESH_INTERVAL_MS);

  beforeEach(() => {
    vi.useFakeTimers();
    workers = [];
    creationError = null;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: WORKER_FACTORY,
          useValue: () => {
            if (creationError) throw creationError;
            workers.push(new FakeWorker());
            return workers.at(-1);
          },
        },
      ],
    });
    service = TestBed.inject(MarketDataService);
  });

  afterEach(() => vi.useRealTimers());

  describe('with a ready worker', () => {
    beforeEach(() => {
      workers[0].respond({ type: 'ready' });
      workers[0].respond({ type: 'status', runId: 1, status: 'running' });
    });

    it('starts a run with the default settings', () => {
      expect(lastRequest()).toMatchObject({ type: 'apply', runId: 1, settings: DEFAULT_SETTINGS });
      expect(service.status()).toBe('running');
      expect(service.rows()).toHaveLength(5);
      expect(service.rows()[0]).toMatchObject({ symbol: 'ALFA', lastPriceCents: null, volume: 0 });
    });

    it('counts every batch even though the screen refreshes less often', () => {
      sendBatch(1);
      sendBatch(1);
      sendBatch(1);
      expect(service.rows()[0].volume).toBe(0);
      refreshScreen();
      expect(service.rows()[0].volume).toBe(30);
      expect(service.tradeCount()).toBe(3);
    });

    it('clears values and starts a new run on apply', () => {
      sendBatch(1);
      refreshScreen();
      service.apply(NEW_SETTINGS);
      expect(service.settings()).toEqual(NEW_SETTINGS);
      expect(service.rows()).toHaveLength(2);
      expect(service.rows()[0]).toMatchObject({ lastPriceCents: null, vwapCents: null, volume: 0 });
      expect(lastRequest()).toMatchObject({ type: 'apply', runId: 2, settings: NEW_SETTINGS });
      expect(workers).toHaveLength(1);
    });

    it('ignores batches, statuses and errors from a previous run', () => {
      service.apply(NEW_SETTINGS);
      workers[0].respond({ type: 'status', runId: 2, status: 'running' });
      sendBatch(1);
      workers[0].respond({ type: 'status', runId: 1, status: 'paused' });
      workers[0].respond({ type: 'error', runId: 1, message: 'old' });
      refreshScreen();
      expect(service.rows()[0].volume).toBe(0);
      expect(service.status()).toBe('running');

      sendBatch(2);
      refreshScreen();
      expect(service.rows()[0].volume).toBe(10);
    });

    it('keeps totals through pause and resume', () => {
      sendBatch(1);
      service.pause();
      expect(lastRequest()).toEqual({ type: 'pause', runId: 1 });
      workers[0].respond({ type: 'status', runId: 1, status: 'paused' });
      refreshScreen();
      expect(service.status()).toBe('paused');
      expect(service.rows()[0].volume).toBe(10);

      service.resume();
      expect(lastRequest()).toEqual({ type: 'resume', runId: 1 });
      sendBatch(1);
      refreshScreen();
      expect(service.rows()[0].volume).toBe(20);
    });

    it('shows the final totals together with the paused status', () => {
      sendBatch(1);
      workers[0].respond({ type: 'status', runId: 1, status: 'paused' });
      expect(service.rows()[0].volume).toBe(10);
    });

    it('ignores a late error from a worker that was already replaced', () => {
      workers[0].onerror?.({ message: 'crashed' } as ErrorEvent);
      service.apply(NEW_SETTINGS);
      workers[0].onerror?.({ message: 'crashed again' } as ErrorEvent);
      expect(service.status()).toBe('starting');
      expect(workers[1].terminated).toBe(false);
    });

    it('stops the worker on an error in the middle of a run and keeps the last totals', () => {
      sendBatch(1);
      workers[0].onerror?.({ message: 'crashed' } as ErrorEvent);
      refreshScreen();
      expect(service.status()).toBe('error');
      expect(workers[0].terminated).toBe(true);
      expect(service.rows()[0].volume).toBe(10);

      service.apply(NEW_SETTINGS);
      expect(workers).toHaveLength(2);
      expect(service.rows()[0].volume).toBe(0);
    });

    it('terminates the worker when the app is destroyed', () => {
      TestBed.resetTestingModule();
      expect(workers[0].terminated).toBe(true);
    });
  });

  it('asks the worker to load the Wasm file of the app', () => {
    expect(workers[0].requests[0]).toEqual({
      type: 'init',
      wasmUrl: new URL('market.wasm', document.baseURI).href,
    });
  });

  it('gives every run a random seed', () => {
    let next = 700;
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      (array as Uint32Array)[0] = next++;
      return array;
    });
    workers[0].respond({ type: 'ready' });
    expect(lastRequest()).toMatchObject({ seed: 700 });
    service.apply(NEW_SETTINGS);
    expect(lastRequest()).toMatchObject({ seed: 701 });
    vi.restoreAllMocks();
  });

  it('waits for the worker, then starts only the latest applied run', () => {
    service.apply(NEW_SETTINGS);
    expect(workers[0].requests.map((request) => request.type)).toEqual(['init']);
    workers[0].respond({ type: 'ready' });
    expect(workers[0].requests).toHaveLength(2);
    expect(lastRequest()).toMatchObject({ type: 'apply', runId: 2, settings: NEW_SETTINGS });
  });

  it('shows an initialization error and recovers with a new worker on apply', () => {
    workers[0].respond({ type: 'error', runId: null, message: 'no wasm' });
    expect(service.status()).toBe('error');
    expect(service.errorMessage()).toBe('no wasm');

    service.apply(NEW_SETTINGS);
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
    expect(service.status()).toBe('starting');
    expect(service.errorMessage()).toBeNull();
  });

  it('reports a worker that never becomes ready, and recovers on apply', () => {
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS);
    expect(service.status()).toBe('error');
    expect(service.errorMessage()).toContain('too long');
    expect(workers[0].terminated).toBe(true);

    service.apply(NEW_SETTINGS);
    workers[1].respond({ type: 'ready' });
    workers[1].respond({ type: 'status', runId: 2, status: 'running' });
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS);
    expect(service.status()).toBe('running');
  });

  it('reports a worker that cannot be created, and recovers on apply', () => {
    workers[0].respond({ type: 'error', runId: null, message: 'no wasm' });
    creationError = new Error('blocked by policy');
    service.apply(NEW_SETTINGS);
    expect(service.status()).toBe('error');
    expect(service.errorMessage()).toContain('blocked by policy');
    expect(() => service.pause()).not.toThrow();

    creationError = null;
    service.apply(NEW_SETTINGS);
    expect(workers).toHaveLength(2);
    workers[1].respond({ type: 'ready' });
    workers[1].respond({ type: 'status', runId: 3, status: 'running' });
    expect(service.status()).toBe('running');
    expect(service.errorMessage()).toBeNull();
  });

  it('starts the app with an error when the first worker cannot be created', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: WORKER_FACTORY,
          useValue: () => {
            throw new Error('blocked by policy');
          },
        },
      ],
    });
    service = TestBed.inject(MarketDataService);
    expect(service.status()).toBe('error');
    expect(service.errorMessage()).toContain('blocked by policy');
    expect(() => TestBed.resetTestingModule()).not.toThrow();
  });

  it('reports a worker script that could not be loaded', () => {
    workers[0].onerror?.({ message: '' } as ErrorEvent);
    expect(service.status()).toBe('error');
    expect(service.errorMessage()).toContain('could not be loaded');
  });
});
