/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthorizationDetail, AuthorizationRequest } from '../treasury.models';

export const MAKER = 4;
export const CHECKER = 5;
export const EXECUTIVE = 7;

/** An over-limit batch of the plugin's synthetic data, referred by its checker. */
export function exceptionRequest(changes: Partial<AuthorizationRequest> = {}): AuthorizationRequest {
  return {
    id: 5,
    batchId: 15,
    reference: 'LOT-20261228-000016',
    businessDate: '2026-12-28',
    serviceCode: 'CUSTOMER_PAYMENTS',
    channel: 'BANORTE',
    classification: 'CUSTOMER',
    currencyCode: 'MXN',
    amount: '1000.010000',
    transactionCount: 1,
    officeId: 1,
    officeName: 'Head Office',
    maker: { id: MAKER, username: 'maker', displayName: 'Ana Maker' },
    submittedAt: '2026-12-28T17:06:30.445550Z',
    status: 'PENDING_EXCEPTION',
    processingStatus: 'DRAFT',
    risk: 'RED',
    requirement: 'EXCEPTION',
    reasons: ['TRANSACTION_LIMIT_EXCEEDED'],
    exceptionRequired: true,
    exceptionReason: 'Agreed with the customer',
    policyReference: 'TEST-POLICY-1',
    configurationVersion: 1,
    problems: [],
    permittedActions: [
      'APPROVE_EXCEPTION',
      'REJECT_EXCEPTION'
    ],
    ...changes
  };
}

export function exceptionDetail(
  request: Partial<AuthorizationRequest> = {},
  changes: Partial<AuthorizationDetail> = {}
): AuthorizationDetail {
  return {
    request: exceptionRequest(request),
    contentHash: '407bace6b74ae7e733c49f7f28591f00b5fb39f0b6b167ced5d025c17cfb412e',
    accountReference: 'BANORTE-CUSTOMERS',
    layoutVersion: 'TEST-PP-1',
    batchVersion: 1,
    totals: [{ transactionType: 'CUSTOMER_WITHDRAWAL', transactionCount: 1, amount: '1000.010000' }],
    limits: [
      {
        limit: 'TRANSACTION',
        classification: null,
        evaluated: '1000.010000',
        warning: null,
        maximum: '1000',
        ceiling: '5000',
        outcome: 'EXCEEDED'
      },
      {
        limit: 'BATCH',
        classification: null,
        evaluated: '1000.010000',
        warning: '1500.5',
        maximum: '2000',
        ceiling: '6000',
        outcome: 'WITHIN'
      }
    ],
    authorizedAmount: null,
    checker: {
      user: { id: CHECKER, username: 'checker', displayName: 'Beto Checker' },
      decision: 'APPROVED',
      reason: 'Reviewed with the branch',
      decidedAt: '2026-12-28T17:10:00Z'
    },
    exceptionApprover: null,
    ...changes
  };
}
