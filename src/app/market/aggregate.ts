import { UPDATE_STRIDE } from './generator';

/** Everything the UI needs to know about one instrument's updates in one batch. */
export interface InstrumentAggregate {
  instrument: number;
  // Taken from the last update in the batch
  lastPriceCents: number;
  bidCents: number;
  askCents: number;
  bidQuantity: number;
  askQuantity: number;
  // Summed over all updates in the batch
  tradeCount: number;
  volume: number;
  /** Sum of price x quantity, in cents. */
  notionalCents: number;
}

/** Reduces a flat batch of updates to one record per instrument that traded in it. */
export function aggregateBatch(batch: Int32Array): InstrumentAggregate[] {
  const byInstrument = new Map<number, InstrumentAggregate>();

  for (let i = 0; i < batch.length; i += UPDATE_STRIDE) {
    const instrument = batch[i];
    const priceCents = batch[i + 1];
    const quantity = batch[i + 2];
    const previous = byInstrument.get(instrument);

    byInstrument.set(instrument, {
      instrument,
      lastPriceCents: priceCents,
      bidCents: batch[i + 3],
      askCents: batch[i + 4],
      bidQuantity: batch[i + 5],
      askQuantity: batch[i + 6],
      tradeCount: (previous?.tradeCount ?? 0) + 1,
      volume: (previous?.volume ?? 0) + quantity,
      notionalCents: (previous?.notionalCents ?? 0) + priceCents * quantity,
    });
  }

  return [...byInstrument.values()];
}
