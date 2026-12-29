/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';

import { configurationRefusal, isOutdated, refusedValues } from './configuration-errors';
import { treasuryConfiguration } from './treasury-configuration.fixtures';

/** The specific code sits in `errors`; the top level is generic. */
const refusal = (status: number, code?: string, extra: object = {}) =>
  new HttpErrorResponse({
    status,
    error: {
      userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
      errors: code ? [{ userMessageGlobalisationCode: code, ...extra }] : []
    }
  });

describe('refused configuration requests', () => {
  it.each([
    [
      refusal(403, 'error.msg.treasury.configuration.pending'),
      'pending',
      true
    ],
    [
      refusal(403, 'error.msg.treasury.self.approval'),
      'selfApproval',
      false
    ],
    [
      refusal(404, 'error.msg.treasury.configuration.version.not.found'),
      'notFound',
      false
    ],
    [
      refusal(400, 'validation.msg.treasury.invalid'),
      'invalid',
      false
    ],
    [
      refusal(403),
      'forbidden',
      false
    ],
    [
      refusal(409, 'error.msg.treasury.conflict'),
      'outdated',
      true
    ],
    [
      refusal(422),
      'other',
      false
    ]
  ])('explains %#', (error, reason, outdated) => {
    expect(configurationRefusal(error)).toEqual({
      key: `treasury.configuration.refused.${reason}`,
      tone: 'error'
    });
    expect(isOutdated(error)).toBe(outdated);
  });

  it('finds the value that the server refused', () => {
    const error = new HttpErrorResponse({
      status: 400,
      error: {
        errors: [
          { parameterName: 'services[1].limits.ceilingBatchAmount', defaultUserMessage: 'Too low.' },
          { parameterName: 'dailyLimits[2].maximumOperations', defaultUserMessage: 'Too many.' },
          { parameterName: 'authorization.policyReference' },
          { parameterName: 'reconciliation.toleranceDays', defaultUserMessage: 'Not a number.' }
        ]
      }
    });
    expect(refusedValues(error, treasuryConfiguration())).toEqual([
      {
        field: 'ceilingBatchAmount',
        serviceCode: 'CUSTOMER_PAYMENTS_USD',
        dailyLimit: null,
        detail: 'Too low.'
      },
      {
        field: 'maximumOperations',
        serviceCode: null,
        dailyLimit: 3,
        detail: 'Too many.'
      },
      { field: 'policyReference', serviceCode: null, dailyLimit: null, detail: '' },
      { field: null, serviceCode: null, dailyLimit: null, detail: 'reconciliation.toleranceDays: Not a number.' }
    ]);
    expect(refusedValues(refusal(409), treasuryConfiguration())).toEqual([]);
  });
});
