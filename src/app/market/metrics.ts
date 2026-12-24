import { InstrumentAggregate } from './aggregate';

/** Running state of one instrument since the current run started. */
export interface InstrumentTotals {
  /** Latest values, or null before the first trade. */
  latest: InstrumentAggregate | null;
  tradeCount: number;
  volume: number;
  notionalCents: number;
}

/** What the dashboard shows. null means "unavailable". */
export interface InstrumentMetrics {
  lastPriceCents: number | null;
  spreadCents: number | null;
  volume: number;
  vwapCents: number | null;
  imbalance: number | null;
}

export function createTotals(instrumentCount: number): InstrumentTotals[] {
  return Array.from({ length: instrumentCount }, () => ({
    latest: null,
    tradeCount: 0,
    volume: 0,
    notionalCents: 0,
  }));
}

/** Returns new totals with one batch added. Instruments not in the batch are unchanged. */
export function addBatch(
  totals: readonly InstrumentTotals[],
  aggregates: readonly InstrumentAggregate[],
): InstrumentTotals[] {
  const next = [...totals];
  for (const aggregate of aggregates) {
    const current = next[aggregate.instrument];
    next[aggregate.instrument] = {
      latest: aggregate,
      tradeCount: current.tradeCount + aggregate.tradeCount,
      volume: current.volume + aggregate.volume,
      notionalCents: current.notionalCents + aggregate.notionalCents,
    };
  }
  return next;
}

export function toMetrics({ latest, volume, notionalCents }: InstrumentTotals): InstrumentMetrics {
  return {
    lastPriceCents: latest ? latest.lastPriceCents : null,
    spreadCents: latest ? latest.askCents - latest.bidCents : null,
    volume,
    vwapCents: divide(notionalCents, volume),
    imbalance: latest
      ? divide(latest.bidQuantity - latest.askQuantity, latest.bidQuantity + latest.askQuantity)
      : null,
  };
}

function divide(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}
