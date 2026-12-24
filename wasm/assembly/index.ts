// Market update generator. AssemblyScript, compiled to public/market.wasm.

// Layout of one update: STRIDE consecutive i32 values, each at its own position.
// This is the only definition. TypeScript reads these exports when the module loads.
export const INSTRUMENT: i32 = 0;
export const PRICE: i32 = 1; // cents
export const QUANTITY: i32 = 2;
export const BID: i32 = 3; // cents
export const ASK: i32 = 4; // cents
export const BID_QUANTITY: i32 = 5;
export const ASK_QUANTITY: i32 = 6;
export const STRIDE: i32 = 7;

export const MAX_INSTRUMENTS: i32 = 50;
export const MAX_UPDATES: i32 = 1000;

const MIN_PRICE_CENTS: i32 = 100; // $1
const MAX_PRICE_CENTS: i32 = 1_000_000; // $10,000
const MAX_HALF_SPREAD_CENTS: i32 = 5;
const MAX_TRADE_QUANTITY: i32 = 100;
const MAX_BOOK_QUANTITY: i32 = 1000;
const PULL_DIVISOR: i32 = 250; // closes 1/250 of the gap; integer division ignores gaps under $2.50

// Allocated once and reused, so generating a batch never allocates memory.
const openingPrices = new StaticArray<i32>(MAX_INSTRUMENTS);
const midPrices = new StaticArray<i32>(MAX_INSTRUMENTS);
const batch = new StaticArray<i32>(MAX_UPDATES * STRIDE);

let instrumentCount: i32 = 0;
let randomState: u32 = 1;

/** Starts a new run: seeds the random generator and gives each instrument an opening price. */
export function init(seed: u32, instruments: i32): void {
  assert(instruments >= 1 && instruments <= MAX_INSTRUMENTS);
  instrumentCount = instruments;
  randomState = seed == 0 ? 1 : seed; // xorshift stays at 0 forever if it starts at 0
  for (let i = 0; i < instruments; i++) {
    openingPrices[i] = randomInt(1_000, 50_000);
    midPrices[i] = openingPrices[i];
  }
}

/** Writes `count` updates into the batch buffer and returns its address in Wasm memory. */
export function generateBatch(count: i32): usize {
  assert(instrumentCount > 0 && count >= 1 && count <= MAX_UPDATES);
  for (let i = 0; i < count; i++) {
    writeUpdate(i * STRIDE);
  }
  return changetype<usize>(batch);
}

function writeUpdate(offset: i32): void {
  const instrument = randomInt(0, instrumentCount - 1);
  const mid = nextMidPrice(midPrices[instrument], openingPrices[instrument]);
  midPrices[instrument] = mid;

  // Both offsets are at least 1 cent, so bid < ask always holds.
  const bid = mid - randomInt(1, MAX_HALF_SPREAD_CENTS);
  const ask = mid + randomInt(1, MAX_HALF_SPREAD_CENTS);
  const buyerInitiated = randomInt(0, 1) == 1;

  batch[offset + INSTRUMENT] = instrument;
  batch[offset + PRICE] = buyerInitiated ? ask : bid;
  batch[offset + QUANTITY] = randomInt(1, MAX_TRADE_QUANTITY);
  batch[offset + BID] = bid;
  batch[offset + ASK] = ask;
  batch[offset + BID_QUANTITY] = randomInt(0, MAX_BOOK_QUANTITY);
  batch[offset + ASK_QUANTITY] = randomInt(0, MAX_BOOK_QUANTITY);
}

/**
 * Random walk with a pull: a random step of up to 0.1% (at least 1 cent), plus a small move back
 * towards the opening price. Without the pull, fast runs drift to a few dollars within minutes.
 */
function nextMidPrice(current: i32, opening: i32): i32 {
  const maxStep = max(1, current / 1000);
  const pull = (opening - current) / PULL_DIVISOR;
  const next = current + randomInt(-maxStep, maxStep) + pull;
  return min(MAX_PRICE_CENTS, max(MIN_PRICE_CENTS, next));
}

/** Random integer, both ends included. */
function randomInt(low: i32, high: i32): i32 {
  const range = <u32>(high - low + 1);
  return low + <i32>(nextRandom() % range);
}

/** xorshift32: small, fast and repeatable for a given seed. */
function nextRandom(): u32 {
  randomState ^= randomState << 13;
  randomState ^= randomState >> 17;
  randomState ^= randomState << 5;
  return randomState;
}
