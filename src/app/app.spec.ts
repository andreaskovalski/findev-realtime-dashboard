import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { REFRESH_INTERVAL_MS, WORKER_FACTORY } from './market/market-data.service';
import { FakeWorker, SAMPLE_AGGREGATE } from './market/testing';

describe('pages', () => {
  let workers: FakeWorker[];
  let harness: RouterTestingHarness;

  const page = () => harness.routeNativeElement!;
  const cells = () =>
    [...page().querySelectorAll('tbody tr:first-child td')].map((cell) => cell.textContent?.trim());

  async function sendBatch(changes: Partial<typeof SAMPLE_AGGREGATE> = {}): Promise<void> {
    const aggregates = [{ ...SAMPLE_AGGREGATE, ...changes }];
    workers[0].respond({ type: 'batch', runId: 1, aggregates });
    await new Promise((resolve) => setTimeout(resolve, REFRESH_INTERVAL_MS + 20));
    harness.detectChanges();
  }

  function type(id: string, value: string): void {
    const input = page().querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  beforeEach(async () => {
    workers = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: WORKER_FACTORY,
          useValue: () => {
            workers.push(new FakeWorker());
            return workers.at(-1);
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create('/');
    workers[0].respond({ type: 'ready' });
    workers[0].respond({ type: 'status', runId: 1, status: 'running' });
    harness.detectChanges();
  });

  it('shows dashes and zero volume before data, then formatted values', async () => {
    expect(page().querySelectorAll('tbody tr')).toHaveLength(5);
    expect(cells()).toEqual(['—', '—', '0', '—', '—']);
    await sendBatch();
    expect(cells()).toEqual(['$100.00', '$0.04', '10', '$100.00', '0.20']);
  });

  it('shows a producer error on the dashboard', () => {
    workers[0].respond({ type: 'error', runId: 1, message: 'broken' });
    harness.detectChanges();
    expect(page().querySelector('[role=alert]')!.textContent).toContain('broken');
  });

  it('restarts with the same settings on Retry', () => {
    workers[0].respond({ type: 'error', runId: 1, message: 'broken' });
    harness.detectChanges();
    page().querySelector<HTMLButtonElement>('.error button')!.click();
    harness.detectChanges();

    expect(workers).toHaveLength(2);
    workers[1].respond({ type: 'ready' });
    expect(workers[1].requests.at(-1)).toMatchObject({
      type: 'apply',
      runId: 2,
      settings: { instrumentCount: 5, updatesPerBatch: 100, batchIntervalMs: 500 },
    });
    expect(page().querySelector('[role=alert]')).toBeNull();
  });

  it('pauses and resumes the run with the same button', () => {
    const button = page().querySelector<HTMLButtonElement>('.toolbar button')!;
    expect(button.textContent).toContain('Pause');
    button.click();
    expect(workers[0].requests.at(-1)).toEqual({ type: 'pause', runId: 1 });

    workers[0].respond({ type: 'status', runId: 1, status: 'paused' });
    harness.detectChanges();
    expect(button.textContent).toContain('Resume');
    button.click();
    expect(workers[0].requests.at(-1)).toEqual({ type: 'resume', runId: 1 });

    workers[0].respond({ type: 'status', runId: 1, status: 'running' });
    harness.detectChanges();
    expect(button.textContent).toContain('Pause');
  });

  it('disables the pause button after an error and while a run is starting', () => {
    const button = page().querySelector<HTMLButtonElement>('.toolbar button')!;
    expect(button.disabled).toBe(false);

    workers[0].respond({ type: 'error', runId: 1, message: 'broken' });
    harness.detectChanges();
    expect(button.disabled).toBe(true);

    page().querySelector<HTMLButtonElement>('.error button')!.click();
    harness.detectChanges();
    expect(page().querySelector('.status')!.textContent).toContain('Starting');
    expect(button.disabled).toBe(true);
  });

  it('colours the imbalance only when it is not shown as 0.00', async () => {
    const imbalanceCell = () => page().querySelector('tbody tr td:last-child')!;
    await sendBatch({ bidQuantity: 501, askQuantity: 500 });
    expect(imbalanceCell().textContent?.trim()).toBe('0.00');
    expect(imbalanceCell().className).toBe('');

    await sendBatch({ bidQuantity: 400, askQuantity: 600 });
    expect(imbalanceCell().className).toBe('negative');
  });

  it('keeps the same worker, run and paused state when navigating', async () => {
    await sendBatch();
    page().querySelector('button')!.click();
    workers[0].respond({ type: 'status', runId: 1, status: 'paused' });

    await harness.navigateByUrl('/settings');
    await harness.navigateByUrl('/');
    expect(workers).toHaveLength(1);
    expect(workers[0].requests.filter((request) => request.type === 'apply')).toHaveLength(1);
    expect(page().querySelector('button')!.textContent).toContain('Resume');
    expect(cells()[2]).toBe('10');
  });

  it('sends settings to the producer only on Apply', async () => {
    await harness.navigateByUrl('/settings');
    const before = workers[0].requests.length;
    type('instrumentCount', '7');
    expect(workers[0].requests).toHaveLength(before);

    page().querySelector('button')!.click();
    expect(workers[0].requests.at(-1)).toMatchObject({
      type: 'apply',
      runId: 2,
      settings: { instrumentCount: 7, updatesPerBatch: 100, batchIntervalMs: 500 },
    });
  });

  it('confirms a new run only after the worker answers', async () => {
    await harness.navigateByUrl('/settings');
    const status = () => page().querySelector('[role=status]')!;
    const region = status();

    page().querySelector('button')!.click();
    harness.detectChanges();
    expect(status().textContent).toContain('Starting…');
    expect(status().textContent).not.toContain('New run started');

    workers[0].respond({ type: 'status', runId: 2, status: 'running' });
    harness.detectChanges();
    expect(status().textContent).toContain('New run started');
    expect(status()).toBe(region);
  });

  it('removes the confirmation when the form is edited again', async () => {
    await harness.navigateByUrl('/settings');
    page().querySelector('button')!.click();
    workers[0].respond({ type: 'status', runId: 2, status: 'running' });
    harness.detectChanges();
    expect(page().textContent).toContain('New run started');

    type('instrumentCount', '7');
    expect(page().textContent).not.toContain('New run started');
  });

  it('opens the form with the settings of the current run', async () => {
    await harness.navigateByUrl('/settings');
    type('instrumentCount', '7');
    type('updatesPerBatch', '20');
    type('batchIntervalMs', '250');
    page().querySelector('button')!.click();

    await harness.navigateByUrl('/');
    await harness.navigateByUrl('/settings');
    const values = [...page().querySelectorAll('input')].map((input) => input.value);
    expect(values).toEqual(['7', '20', '250']);
  });

  it('shows a start error on the settings page instead of a confirmation', async () => {
    await harness.navigateByUrl('/settings');
    page().querySelector('button')!.click();
    workers[0].respond({ type: 'error', runId: null, message: 'no wasm' });
    harness.detectChanges();
    expect(page().querySelector('[role=alert]')!.textContent).toContain('no wasm');
    expect(page().textContent).not.toContain('New run started');
  });

  it('does not apply an invalid form', async () => {
    await harness.navigateByUrl('/settings');
    const before = workers[0].requests.length;
    type('batchIntervalMs', '49');
    expect(page().querySelector('button')!.disabled).toBe(true);
    expect(page().textContent).toContain('Enter a whole number from 50 to 2,000');
    page().querySelector('form')!.dispatchEvent(new Event('submit'));
    expect(workers[0].requests).toHaveLength(before);
  });
});
