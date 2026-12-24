import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MarketDataService } from '../market/market-data.service';
import { SETTINGS_LIMITS } from '../market/settings';
import { createSettingsForm } from './settings-form';

@Component({
  selector: 'app-settings-page',
  imports: [ReactiveFormsModule, RouterLink, DecimalPipe],
  templateUrl: './settings.page.html',
  styleUrl: './settings.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  protected readonly market = inject(MarketDataService);

  protected readonly form = createSettingsForm(this.market.settings());
  protected readonly fields = [
    { key: 'instrumentCount', label: 'Instrument count', hint: 'Number of fictional instruments' },
    { key: 'updatesPerBatch', label: 'Updates per batch', hint: 'Total across all instruments' },
    { key: 'batchIntervalMs', label: 'Batch interval (ms)', hint: 'Time between batches' },
  ] as const;
  protected readonly limits = SETTINGS_LIMITS;
  protected readonly applied = signal(false);

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.applied.set(false));
  }

  protected apply(): void {
    if (this.form.invalid) return;
    this.market.apply(this.form.getRawValue());
    this.applied.set(true);
  }
}
