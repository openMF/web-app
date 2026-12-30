/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryCountPipe } from '../../shared/treasury-count.pipe';
import { TreasuryMoneyPipe } from '../../shared/treasury-money.pipe';
import { PolicyError, PolicyField } from '../treasury-policy';

/** Errors of a value that is still missing, which nobody has to see before leaving the field. */
const MISSING: PolicyError[] = [
  'required',
  'ceilingRequired'
];

/**
 * One limit of the policy. The value stays the text that was typed, because a number could not hold
 * every amount; the hint shows how it is read. The rules span several fields, so the error comes
 * from the editor.
 */
@Component({
  selector: 'mifosx-policy-field',
  templateUrl: './policy-field.component.html',
  styleUrls: ['./policy-field.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    TreasuryCountPipe,
    TreasuryMoneyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PolicyFieldComponent {
  readonly control = input.required<FormControl<string>>();
  readonly field = input.required<PolicyField>();
  readonly error = input<PolicyError | null | undefined>(null);
  /** Currency of an amount; without it the value is a count. */
  readonly currency = input<string | null>(null);
  /** Shows errors of missing values too, once the user asked to review the change. */
  readonly reviewed = input(false);
  readonly left = signal(false);

  readonly shownError = computed(() => {
    const error = this.error();
    return error && (this.reviewed() || this.left() || !MISSING.includes(error)) ? error : null;
  });
  readonly matcher: ErrorStateMatcher = { isErrorState: () => this.shownError() !== null };

  /** A count of up to three digits reads as it is typed. */
  readAs(): boolean {
    const { length } = this.control().value.trim();
    return length > (this.currency() ? 0 : 3);
  }
}
