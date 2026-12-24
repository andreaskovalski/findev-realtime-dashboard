import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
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
})
export class DashboardPage {
  protected readonly market = inject(MarketDataService);
  protected readonly statusLabel = computed(() => STATUS_LABELS[this.market.status()]);
  protected readonly canToggle = computed(() =>
    ['running', 'paused'].includes(this.market.status()),
  );

  protected toggle(): void {
    if (this.market.status() === 'paused') {
      this.market.resume();
    } else {
      this.market.pause();
    }
  }
}
