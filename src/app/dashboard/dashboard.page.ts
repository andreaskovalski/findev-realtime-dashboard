import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MarketDataService, ProducerStatus } from '../market/market-data.service';

const STATUS_LABELS: Record<ProducerStatus, string> = {
  starting: 'Starting…',
  running: 'Running',
  paused: 'Paused',
  error: 'Error',
};

@Component({
  selector: 'app-dashboard-page',
  imports: [CurrencyPipe, DecimalPipe],
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardPage {
  /** Smaller imbalances are shown as 0.00, so they get no colour. */
  protected readonly smallestShown = 0.005;
  protected readonly market = inject(MarketDataService);
  protected readonly statusLabel = computed(() => STATUS_LABELS[this.market.status()]);
  protected readonly canToggle = computed(() =>
    ['running', 'paused'].includes(this.market.status()),
  );

  /** Starts a new run with the same settings. After an error this also replaces the worker. */
  protected retry(): void {
    this.market.apply(this.market.settings());
  }

  protected toggle(): void {
    if (this.market.status() === 'paused') {
      this.market.resume();
    } else {
      this.market.pause();
    }
  }
}
