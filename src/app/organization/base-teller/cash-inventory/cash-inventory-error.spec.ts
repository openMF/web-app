/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from '@jest/globals';

import { cashInventoryError } from './cash-inventory-error';

const FALLBACK = 'cashInventory.errors.inventory';

describe('cashInventoryError', () => {
  it('keeps reporting a 403 without a Fineract error body as access denied', () => {
    expect(cashInventoryError(new HttpErrorResponse({ status: 403, error: 'Forbidden' }), FALLBACK)).toBe(
      'cashInventory.errors.forbidden'
    );
  });

  it('does not call an unrelated domain rule a permission failure', () => {
    const error = new HttpErrorResponse({
      status: 403,
      error: {
        userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
        errors: [{ userMessageGlobalisationCode: 'error.msg.business.date.invalid' }]
      }
    });
    expect(cashInventoryError(error, FALLBACK)).toBe(FALLBACK);
  });

  it('uses the fallback for server and network failures', () => {
    expect(cashInventoryError(new HttpErrorResponse({ status: 500, error: {} }), FALLBACK)).toBe(FALLBACK);
    expect(cashInventoryError(new HttpErrorResponse({ status: 0 }), FALLBACK)).toBe(FALLBACK);
  });
});
