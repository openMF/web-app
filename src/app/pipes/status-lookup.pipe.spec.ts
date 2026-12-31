/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { StatusLookupPipe } from './status-lookup.pipe';

describe('StatusLookupPipe', () => {
  let pipe: StatusLookupPipe;

  beforeEach(() => {
    pipe = new StatusLookupPipe();
  });

  it('should create an instance', () => {
    expect(pipe).toBeTruthy();
  });

  describe('generic and boolean statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'true',
        'status-active'
      ],
      [
        'false',
        'status-deleted'
      ],
      [
        'Active',
        'status-active'
      ],
      [
        'Block',
        'status-block'
      ],
      [
        'charges.StatusType.active.true',
        'status-active'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('loan statuses and sub-statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'loanStatusType.submitted.and.pending.approval',
        'status-pending'
      ],
      [
        'loanStatusType.approved',
        'status-approved'
      ],
      [
        'loanStatusType.active',
        'status-active'
      ],
      [
        'loanStatusType.overpaid',
        'status-overpaid'
      ],
      [
        'loanStatusType.chargeoff',
        'status-chargeoff'
      ],
      [
        'loanStatusType.activeOverdue',
        'status-active-overdue'
      ],
      [
        'loanSubStatusType.contractTermination',
        'subStatus-contract-termination'
      ],
      [
        'loanStatusType.transfer.in.progress',
        'status-transfer-progress'
      ],
      [
        'loanStatusType.transfer.on.hold',
        'status-transfer-hold'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('savings account statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'savingsAccountStatusType.submitted.and.pending.approval',
        'status-pending'
      ],
      [
        'savingsAccountStatusType.approved',
        'status-approved'
      ],
      [
        'savingsAccountStatusType.active',
        'status-active'
      ],
      [
        'savingsAccountStatusType.activeInactive',
        'status-active-overdue'
      ],
      [
        'savingsAccountStatusType.activeDormant',
        'status-active-overdue'
      ],
      [
        'savingsAccountStatusType.matured',
        'status-matured'
      ],
      [
        'savingsAccountStatusType.transfer.in.progress',
        'status-transfer-progress'
      ],
      [
        'savingsAccountStatusType.transfer.on.hold',
        'status-transfer-hold'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('share account statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'shareAccountStatusType.submitted.and.pending.approval',
        'status-pending'
      ],
      [
        'shareAccountStatusType.approved',
        'status-approved'
      ],
      [
        'shareAccountStatusType.active',
        'status-active'
      ],
      [
        'shareAccountStatusType.rejected',
        'status-rejected'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('loan product statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'loanProduct.active',
        'status-active'
      ],
      [
        'loanProduct.inActive',
        'status-inactive'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('client statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'clientStatusType.pending',
        'status-pending'
      ],
      [
        'clientStatusType.closed',
        'status-closed'
      ],
      [
        'clientStatusType.rejected',
        'status-rejected'
      ],
      [
        'clientStatusType.withdraw',
        'status-withdraw'
      ],
      [
        'clientStatusType.active',
        'status-active'
      ],
      [
        'clientStatusType.submitted.and.pending.approval',
        'status-pending'
      ],
      [
        'clientStatusType.approved',
        'status-approved'
      ],
      [
        'clientStatusType.transfer.in.progress',
        'status-transfer-progress'
      ],
      [
        'clientStatusType.transfer.on.hold',
        'status-transfer-hold'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('grouping, SMS campaign, and purchased shares statuses', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'groupingStatusType.active',
        'status-active'
      ],
      [
        'groupingStatusType.pending',
        'status-pending'
      ],
      [
        'groupingStatusType.submitted.and.pending.approval',
        'status-pending'
      ],
      [
        'groupingStatusType.approved',
        'status-approved'
      ],
      [
        'smsCampaignStatus.active',
        'status-active'
      ],
      [
        'smsCampaignStatus.pending',
        'status-pending'
      ],
      [
        'smsCampaignStatus.closed',
        'status-closed'
      ],
      [
        'purchasedSharesStatusType.applied',
        'status-pending'
      ]
    ])('should map "%s" to "%s"', (status, expectedClass) => {
      expect(pipe.transform(status)).toBe(expectedClass);
    });
  });

  describe('fallback to status-unknown', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'unknown status string',
        'unknownStatus'
      ],
      [
        'unmapped domain status',
        'loanStatusType.closed'
      ],
      [
        'empty string',
        ''
      ],
      [
        'whitespace string',
        ' '
      ],
      [
        'case mismatch for Active',
        'active'
      ],
      [
        'case mismatch for true',
        'TRUE'
      ],
      [
        'case mismatch for Block',
        'block'
      ],
      [
        'case mismatch for loanProduct.inActive',
        'loanProduct.inactive'
      ]
    ])('should return "status-unknown" for %s ("%s")', (_label, status) => {
      expect(pipe.transform(status)).toBe('status-unknown');
    });

    it.each<[
        string,
        null | undefined
      ]>([
      [
        'null',
        null
      ],
      [
        'undefined',
        undefined
      ]
    ])('should return "status-unknown" for %s input', (_label, status) => {
      expect(pipe.transform(status as unknown as string)).toBe('status-unknown');
    });
  });
});
