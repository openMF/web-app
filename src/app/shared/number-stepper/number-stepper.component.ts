/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, forwardRef, input, signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';

let nextId = 0;

/**
 * A whole-number field with − and + buttons. The field is a spin button: type a number, or use the
 * Up and Down arrow keys, Home and End; the buttons are extra pointer targets. An empty field is null,
 * and stepping from it starts at `min`.
 */
@Component({
  selector: 'mifosx-number-stepper',
  imports: [TranslatePipe],
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => NumberStepperComponent), multi: true }
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stepper" [class.disabled]="disabled()" [class.invalid]="invalid()">
      <button
        type="button"
        class="step"
        [disabled]="disabled() || (value() ?? min()) <= min()"
        [attr.aria-label]="'labels.numberStepper.decrease' | translate: { label: label() | translate }"
        [attr.aria-controls]="inputId"
        (click)="step(-1)"
      >
        −
      </button>
      <input
        type="text"
        inputmode="numeric"
        role="spinbutton"
        autocomplete="off"
        [id]="inputId"
        [value]="text()"
        [disabled]="disabled()"
        [attr.aria-label]="label() | translate"
        [attr.aria-valuemin]="min()"
        [attr.aria-valuemax]="max()"
        [attr.aria-valuenow]="valueNow()"
        [attr.aria-invalid]="invalid()"
        [attr.aria-describedby]="describedBy() || null"
        (input)="onInput($event)"
        (keydown)="onKeydown($event)"
        (blur)="onTouched()"
      />
      <button
        type="button"
        class="step"
        [disabled]="disabled() || (value() ?? min() - 1) >= max()"
        [attr.aria-label]="'labels.numberStepper.increase' | translate: { label: label() | translate }"
        [attr.aria-controls]="inputId"
        (click)="step(1)"
      >
        +
      </button>
    </div>
  `,
  styles: `
    :host {
      display: inline-flex;
    }

    .stepper {
      display: inline-flex;
      align-items: stretch;
      overflow: hidden;
      border: 1px solid var(--mat-sys-outline, var(--ds-border-strong));
      border-radius: var(--ds-radius-md, 8px);
      background: var(--mat-sys-surface, var(--ds-surface));

      &:focus-within {
        border-color: var(--mat-sys-primary, var(--ds-blue-700));
        box-shadow: 0 0 0 1px var(--mat-sys-primary, var(--ds-blue-700));
      }

      &.invalid {
        border-color: var(--ds-alert);
      }

      &.disabled {
        opacity: 0.6;
      }
    }

    .step {
      min-width: 48px;
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 1.25rem;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: var(--mat-sys-surface-container-high, var(--ds-surface-alt));
      }

      &:focus-visible {
        outline: 2px solid var(--mat-sys-primary, var(--ds-blue-700));
        outline-offset: -2px;
      }

      &:disabled {
        cursor: default;
        opacity: 0.5;
      }
    }

    input {
      width: 64px;
      min-height: 48px;
      border: 0;
      border-inline: 1px solid var(--mat-sys-outline-variant, var(--ds-border));
      background: transparent;
      color: inherit;
      font: inherit;
      font-weight: 600;
      text-align: center;

      &:focus {
        outline: none;
      }
    }
  `
})
export class NumberStepperComponent implements ControlValueAccessor {
  readonly min = input(0);
  readonly max = input(Number.MAX_SAFE_INTEGER);
  /** Translation key naming the field, for the input and the button labels. */
  readonly label = input.required<string>();
  readonly invalid = input(false);
  readonly describedBy = input<string | null>(null);

  readonly inputId = `mifosx-number-stepper-${nextId++}`;
  readonly value = signal<number | null>(null);
  /** What the field shows: the value, or the text as typed while it is not a whole number. */
  readonly text = signal('');
  readonly valueNow = computed(() => {
    const value = this.value();
    return value !== null && Number.isFinite(value) ? value : null;
  });
  readonly disabled = signal(false);

  private onChange: (value: number | null) => void = () => {};
  onTouched: () => void = () => {};

  writeValue(value: number | null | undefined): void {
    this.value.set(value ?? null);
    this.text.set(value == null ? '' : String(value));
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  step(direction: 1 | -1): void {
    const current = this.value();
    const next =
      current === null || Number.isNaN(current)
        ? this.min()
        : Math.min(this.max(), Math.max(this.min(), current + direction));
    this.update(next);
    this.onTouched();
  }

  onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim();
    // Anything that is not a whole number stays in the field as typed and reaches the form as NaN,
    // so the form's validator reports it instead of the value silently changing.
    this.update(text === '' ? null : /^-?\d+$/.test(text) ? Number(text) : Number.NaN, text);
  }

  onKeydown(event: KeyboardEvent): void {
    const keys: Record<string, () => void> = {
      ArrowUp: () => this.step(1),
      ArrowDown: () => this.step(-1),
      Home: () => this.update(this.min()),
      End: () => this.update(this.max())
    };
    const action = keys[event.key];
    if (!action || this.disabled()) return;
    event.preventDefault();
    action();
  }

  private update(value: number | null, typed?: string): void {
    this.value.set(value);
    this.text.set(typed ?? (value === null ? '' : String(value)));
    this.onChange(value);
  }
}
