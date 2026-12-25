import { InstrumentAggregate, aggregateBatch } from './aggregate';
import { addBatch, createTotals, toMetrics } from './metrics';
import { TEST_LAYOUT } from './testing';

// instrument, price, quantity, bid, ask, bidQuantity, askQuantity
const FIRST_TRADE = [0, 10000, 10, 10000, 10004, 500, 500];
const SECOND_TRADE = [0, 10200, 30, 10196, 10200, 600, 400];
const OTHER_INSTRUMENT = [1, 5000, 7, 5000, 5001, 0, 300];

function aggregate(...updates: number[][]): InstrumentAggregate[] {
  return aggregateBatch(Int32Array.from(updates.flat()), TEST_LAYOUT);
}

const EXAMPLE_RESULT = {
  lastPriceCents: 10200,
  spreadCents: 4,
  volume: 40,
  vwapCents: 10150,
  imbalance: 0.2,
};

describe('metrics', () => {
  it('matches the worked example when both trades are in one batch', () => {
    const [totals] = addBatch(createTotals(1), aggregate(FIRST_TRADE, SECOND_TRADE));
    expect(toMetrics(totals)).toEqual(EXAMPLE_RESULT);
    expect(totals.tradeCount).toBe(2);
  });

  it('matches the worked example when the trades are in separate batches', () => {
    let totals = addBatch(createTotals(1), aggregate(FIRST_TRADE));
    totals = addBatch(totals, aggregate(SECOND_TRADE));
    expect(toMetrics(totals[0])).toEqual(EXAMPLE_RESULT);
  });

  it('shows unavailable values and zero volume before any data', () => {
    expect(toMetrics(createTotals(1)[0])).toEqual({
      lastPriceCents: null,
      spreadCents: null,
      volume: 0,
      vwapCents: null,
      imbalance: null,
    });
  });

  it('shows imbalance as unavailable when the order book is empty', () => {
    const [totals] = addBatch(createTotals(1), aggregate([0, 10000, 10, 10000, 10004, 0, 0]));
    expect(toMetrics(totals).imbalance).toBeNull();
    expect(toMetrics(totals).vwapCents).toBe(10000);
  });

  it('reaches -1 when there are only sellers', () => {
    const totals = addBatch(createTotals(2), aggregate(OTHER_INSTRUMENT));
    expect(toMetrics(totals[1]).imbalance).toBe(-1);
  });

  it('follows the layout it is given, not a fixed field order', () => {
    // The second trade of the example with bid and ask quantities swapped, plus an extra field
    const layout = { ...TEST_LAYOUT, BID_QUANTITY: 6, ASK_QUANTITY: 5, STRIDE: 8 };
    const batch = Int32Array.of(0, 10200, 30, 10196, 10200, 400, 600, -1);
    expect(aggregateBatch(batch, layout)).toEqual(aggregate(SECOND_TRADE));
  });

  it('returns one record per instrument, with the last quote and summed trades', () => {
    expect(aggregate(OTHER_INSTRUMENT, FIRST_TRADE, SECOND_TRADE)).toEqual([
      {
        instrument: 1,
        lastPriceCents: 5000,
        bidCents: 5000,
        askCents: 5001,
        bidQuantity: 0,
        askQuantity: 300,
        tradeCount: 1,
        volume: 7,
        notionalCents: 35000,
      },
      {
        instrument: 0,
        lastPriceCents: 10200,
        bidCents: 10196,
        askCents: 10200,
        bidQuantity: 600,
        askQuantity: 400,
        tradeCount: 2,
        volume: 40,
        notionalCents: 406000,
      },
    ]);
  });

  it('keeps instruments apart when they are mixed in one batch', () => {
    const totals = addBatch(
      createTotals(3),
      aggregate(FIRST_TRADE, OTHER_INSTRUMENT, SECOND_TRADE),
    );
    expect(toMetrics(totals[0])).toEqual(EXAMPLE_RESULT);
    expect(toMetrics(totals[1])).toMatchObject({
      lastPriceCents: 5000,
      volume: 7,
      vwapCents: 5000,
    });
    expect(totals[2]).toEqual(createTotals(1)[0]);
  });
});
