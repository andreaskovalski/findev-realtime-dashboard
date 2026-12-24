import {
  AbstractControl,
  FormControl,
  FormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ProducerSettings, SETTINGS_LIMITS } from '../market/settings';

export type SettingsForm = FormGroup<{
  [Key in keyof ProducerSettings]: FormControl<number>;
}>;

export function createSettingsForm(initial: ProducerSettings): SettingsForm {
  const control = (key: keyof ProducerSettings) =>
    new FormControl(initial[key], {
      nonNullable: true,
      validators: [
        Validators.required,
        integer,
        Validators.min(SETTINGS_LIMITS[key].min),
        Validators.max(SETTINGS_LIMITS[key].max),
      ],
    });

  return new FormGroup({
    instrumentCount: control('instrumentCount'),
    updatesPerBatch: control('updatesPerBatch'),
    batchIntervalMs: control('batchIntervalMs'),
  });
}

function integer(control: AbstractControl): ValidationErrors | null {
  // An empty field is reported by Validators.required.
  return control.value === null || Number.isInteger(control.value) ? null : { integer: true };
}
