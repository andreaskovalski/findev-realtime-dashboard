import { UpdateLayout } from './generator';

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
export function aggregateBatch(batch: Int32Array, layout: UpdateLayout): InstrumentAggregate[] {
  const byInstrument = new Map<number, InstrumentAggregate>();

  for (let i = 0; i < batch.length; i += layout.STRIDE) {
    const instrument = batch[i + layout.INSTRUMENT];
    const priceCents = batch[i + layout.PRICE];
    const quantity = batch[i + layout.QUANTITY];

    // One record per instrument, updated in place, so a trade allocates nothing.
    let record = byInstrument.get(instrument);
    if (!record) {
      record = emptyAggregate(instrument);
      byInstrument.set(instrument, record);
    }

    record.lastPriceCents = priceCents;
    record.bidCents = batch[i + layout.BID];
    record.askCents = batch[i + layout.ASK];
    record.bidQuantity = batch[i + layout.BID_QUANTITY];
    record.askQuantity = batch[i + layout.ASK_QUANTITY];
    record.tradeCount += 1;
    record.volume += quantity;
    record.notionalCents += priceCents * quantity;
  }

  return [...byInstrument.values()];
}

function emptyAggregate(instrument: number): InstrumentAggregate {
  return {
    instrument,
    lastPriceCents: 0,
    bidCents: 0,
    askCents: 0,
    bidQuantity: 0,
    askQuantity: 0,
    tradeCount: 0,
    volume: 0,
    notionalCents: 0,
  };
}
