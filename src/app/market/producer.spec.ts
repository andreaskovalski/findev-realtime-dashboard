import { Generator, UpdateLayout } from './generator';
import { Producer } from './producer';
import { WorkerResponse } from './protocol';
import { TEST_LAYOUT } from './testing';

const SETTINGS = { instrumentCount: 2, updatesPerBatch: 3, batchIntervalMs: 500 };

describe('Producer', () => {
  let sent: WorkerResponse[];
  let generator: {
    layout: UpdateLayout;
    init: ReturnType<typeof vi.fn>;
    generateBatch: ReturnType<typeof vi.fn>;
  };
  let producer: Producer;

  const batches = () => sent.filter((message) => message.type === 'batch');

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    generator = {
      layout: TEST_LAYOUT,
      init: vi.fn(),
      generateBatch: vi.fn(() => Int32Array.of(0, 10000, 10, 10000, 10004, 5, 5)),
    };
    producer = new Producer(generator as Generator, (message) => sent.push(message));
  });

  afterEach(() => vi.useRealTimers());

  it('generates one batch of the requested size per interval', () => {
    producer.apply(1, 99, SETTINGS);
    expect(generator.init).toHaveBeenCalledWith(99, 2);
    vi.advanceTimersByTime(1500);
    expect(batches()).toHaveLength(3);
    expect(generator.generateBatch).toHaveBeenCalledWith(3);
  });

  it('generates nothing while paused', () => {
    producer.apply(1, 99, SETTINGS);
    producer.pause(1);
    vi.advanceTimersByTime(60_000);
    expect(batches()).toHaveLength(0);
    expect(sent.at(-1)).toEqual({ type: 'status', runId: 1, status: 'paused' });
  });

  it('continues after resume without catching up or restarting the generator', () => {
    producer.apply(1, 99, SETTINGS);
    vi.advanceTimersByTime(500);
    producer.pause(1);
    vi.advanceTimersByTime(60_000);
    producer.resume(1);
    expect(batches()).toHaveLength(1);
    vi.advanceTimersByTime(500);
    expect(batches()).toHaveLength(2);
    expect(generator.init).toHaveBeenCalledTimes(1);
  });

  it('reports running when a run starts and again when it resumes', () => {
    const running = { type: 'status', runId: 1, status: 'running' };
    producer.apply(1, 99, SETTINGS);
    expect(sent).toEqual([running]);
    producer.pause(1);
    producer.resume(1);
    expect(sent.at(-1)).toEqual(running);
  });

  it('does not start a second timer when resumed twice', () => {
    producer.apply(1, 99, SETTINGS);
    producer.pause(1);
    producer.resume(1);
    producer.resume(1);
    vi.advanceTimersByTime(500);
    expect(batches()).toHaveLength(1);
  });

  it('replaces the previous run and starts generating even if it was paused', () => {
    producer.apply(1, 99, SETTINGS);
    producer.pause(1);
    producer.apply(2, 100, { ...SETTINGS, batchIntervalMs: 100 });
    vi.advanceTimersByTime(500);
    expect(batches()).toHaveLength(5);
    expect(batches().every((message) => message.runId === 2)).toBe(true);
  });

  it('ignores pause and resume meant for a previous run', () => {
    producer.apply(1, 99, SETTINGS);
    producer.apply(2, 100, SETTINGS);
    producer.pause(1);
    vi.advanceTimersByTime(500);
    expect(batches()).toHaveLength(1);
  });

  it('does not resume on behalf of a previous run', () => {
    producer.apply(1, 99, SETTINGS);
    producer.apply(2, 100, SETTINGS);
    producer.pause(2);
    producer.resume(1);
    vi.advanceTimersByTime(500);
    expect(batches()).toHaveLength(0);
  });

  it('stops and reports an error when the generator fails', () => {
    generator.generateBatch.mockImplementation(() => {
      throw new Error('unreachable');
    });
    producer.apply(1, 99, SETTINGS);
    vi.advanceTimersByTime(2000);
    const errors = sent.filter((message) => message.type === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('unreachable');
  });
});
