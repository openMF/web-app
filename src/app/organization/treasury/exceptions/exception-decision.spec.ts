/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { needsReason, treasuryDecisions } from '../shared/treasury-decision';
import { CHECKER, EXECUTIVE, MAKER, exceptionRequest } from './treasury-exception.fixtures';

const executive = (userId = EXECUTIVE) => ({
  userId,
  permissions: [
    'READ_TREASURY',
    'APPROVE_TREASURY_EXCEPTION'
  ]
});

describe('decisions about an exception', () => {
  it('belong to an executive who gave neither of the other signatures', () => {
    const request = exceptionRequest();
    expect(treasuryDecisions(request, executive(), CHECKER)).toEqual([
      'APPROVE_EXCEPTION',
      'REJECT_EXCEPTION'
    ]);
    expect(treasuryDecisions(request, executive(MAKER), CHECKER)).toEqual([]);
    expect(treasuryDecisions(request, executive(CHECKER), CHECKER)).toEqual([]);
  });

  it('need the permission, which a checker does not have', () => {
    const checker = { userId: 9, permissions: [
        'READ_TREASURY',
        'APPROVE_TREASURY_BATCH'
      ] };
    expect(treasuryDecisions(exceptionRequest(), checker, CHECKER)).toEqual([]);
  });

  it('are only those the backend permits', () => {
    const outdated = exceptionRequest({
      problems: ['CONFIGURATION_CHANGED'],
      permittedActions: ['REJECT_EXCEPTION']
    });
    expect(treasuryDecisions(outdated, executive(), CHECKER)).toEqual(['REJECT_EXCEPTION']);
    expect(treasuryDecisions(exceptionRequest({ permittedActions: [] }), executive(), CHECKER)).toEqual([]);
  });

  it.each([
    'PENDING_CHECKER',
    'AUTHORIZED',
    'REJECTED',
    'VOIDED'
  ])('are over while the status is %s', (status) => {
    expect(treasuryDecisions(exceptionRequest({ status }), executive(), CHECKER)).toEqual([]);
  });

  it('do not follow from a red risk alone', () => {
    const prohibited = exceptionRequest({ status: 'PENDING_CHECKER', risk: 'RED', permittedActions: [] });
    expect(treasuryDecisions(prohibited, executive())).toEqual([]);
  });

  it('always need a justification', () => {
    expect(needsReason('APPROVE_EXCEPTION', exceptionRequest())).toBe(true);
    expect(needsReason('REJECT_EXCEPTION', exceptionRequest())).toBe(true);
  });
});
