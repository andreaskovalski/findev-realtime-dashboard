import { DEFAULT_SETTINGS, ProducerSettings } from '../market/settings';
import { createSettingsForm } from './settings-form';

type Key = keyof ProducerSettings;

function isValid(key: Key, value: unknown): boolean {
  const form = createSettingsForm(DEFAULT_SETTINGS);
  form.controls[key].setValue(value as number);
  return form.valid;
}

describe('settings form', () => {
  it('starts valid with the default settings', () => {
    const form = createSettingsForm(DEFAULT_SETTINGS);
    expect(form.valid).toBe(true);
    expect(form.getRawValue()).toEqual({
      instrumentCount: 5,
      updatesPerBatch: 100,
      batchIntervalMs: 500,
    });
  });

  it.each<[Key, number, number]>([
    ['instrumentCount', 1, 50],
    ['updatesPerBatch', 1, 1000],
    ['batchIntervalMs', 50, 2000],
  ])('accepts %s only from %i to %i', (key, min, max) => {
    expect(isValid(key, min)).toBe(true);
    expect(isValid(key, max)).toBe(true);
    expect(isValid(key, min - 1)).toBe(false);
    expect(isValid(key, max + 1)).toBe(false);
  });

  it.each<Key>(['instrumentCount', 'updatesPerBatch', 'batchIntervalMs'])(
    'rejects a fractional or empty %s',
    (key) => {
      expect(isValid(key, 50.5)).toBe(false);
      expect(isValid(key, null)).toBe(false);
    },
  );
});
