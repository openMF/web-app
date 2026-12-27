/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AssetTransfer, AssetTransferCommand, AssetTransferStatus } from '../models/external-asset-owner.model';
import { ExternalAssetOwner } from './external-asset-owner';

describe('ExternalAssetOwner', () => {
  const rules = new ExternalAssetOwner();
  const OPEN = '9999-12-31';
  const PAST = '2026-12-01';

  let nextId = 1;
  const transfer = (status: AssetTransferStatus, effectiveTo: string | number[] = OPEN): AssetTransfer => ({
    transferId: nextId++,
    status,
    effectiveTo
  });
  const commands = (transfers: AssetTransfer[], delayed: boolean) => rules.transferState(transfers, delayed).commands;

  it.each<[
      string,
      AssetTransferStatus[],
      AssetTransferCommand[],
      AssetTransferCommand[]
    ]>([
    [
      'the lender',
      [],
      ['sale'],
      ['intermediarySale']
    ],
    [
      'a waiting sale',
      ['PENDING'],
      ['cancel'],
      ['cancel']
    ],
    [
      'the investor',
      ['ACTIVE'],
      [
        'sale',
        'buyback'
      ],
      [
        'intermediarySale',
        'buyback'
      ]
    ],
    [
      'a waiting buyback',
      [
        'ACTIVE',
        'BUYBACK'
      ],
      ['cancel'],
      ['cancel']
    ],
    [
      'a waiting intermediary sale',
      ['PENDING_INTERMEDIATE'],
      [],
      []
    ],
    [
      'the intermediary',
      ['ACTIVE_INTERMEDIATE'],
      [],
      [
        'sale',
        'buyback'
      ]
    ],
    [
      'a waiting investor sale',
      [
        'ACTIVE_INTERMEDIATE',
        'PENDING'
      ],
      ['cancel'],
      ['cancel']
    ],
    [
      'a waiting intermediary buyback',
      [
        'ACTIVE_INTERMEDIATE',
        'BUYBACK_INTERMEDIATE'
      ],
      [],
      []
    ]
  ])('offers what Fineract accepts for %s', (_name, statuses, direct, delayed) => {
    const transfers = statuses.map((status) => transfer(status));

    expect(commands(transfers, false)).toEqual(direct);
    expect(commands(transfers, true)).toEqual(delayed);
  });

  it('ignores transfers that are no longer in effect', () => {
    const history = [
      transfer('PENDING', PAST),
      transfer('ACTIVE', PAST),
      transfer('BUYBACK', PAST),
      transfer('CANCELLED', PAST),
      transfer('DECLINED', PAST)
    ];

    expect(rules.transferState(history, false)).toEqual({
      transfers: history,
      delayedSettlement: false,
      current: null,
      commands: ['sale'],
      waitingWithoutCancel: false
    });
  });

  it('goes by the latest transfer whatever the order of the list', () => {
    const active = transfer('ACTIVE');
    const buyback = transfer('BUYBACK');

    expect(
      rules.transferState(
        [
          buyback,
          active
        ],
        false
      ).current
    ).toBe(buyback);
  });

  it('says when a waiting transfer can not be cancelled', () => {
    expect(rules.transferState([transfer('PENDING_INTERMEDIATE')], true).waitingWithoutCancel).toBe(true);
    expect(rules.transferState([transfer('PENDING')], true).waitingWithoutCancel).toBe(false);
    expect(rules.transferState([transfer('ACTIVE_INTERMEDIATE')], true).waitingWithoutCancel).toBe(false);
  });

  it('offers only what does not depend on the settlement model when it is not known', () => {
    expect(rules.transferState([], null).commands).toEqual([]);
    expect(rules.transferState([transfer('ACTIVE_INTERMEDIATE')], null).commands).toEqual([]);
    expect(rules.transferState([transfer('PENDING')], null).commands).toEqual(['cancel']);
    expect(rules.transferState([transfer('ACTIVE')], null).commands).toEqual(['buyback']);
  });

  it('reads dates sent as arrays', () => {
    expect(
      commands(
        [
          transfer(
            'PENDING',
            [
              9999,
              12,
              31
            ]
          )
        ],
        false
      )
    ).toEqual(['cancel']);
    expect(
      commands(
        [
          transfer(
            'PENDING',
            [
              2026,
              1,
              5
            ]
          )
        ],
        false
      )
    ).toEqual(['sale']);
  });

  it('cancels only a sale or buyback that still waits', () => {
    expect(rules.canBeCancelled(transfer('PENDING'))).toBe(true);
    expect(rules.canBeCancelled(transfer('BUYBACK'))).toBe(true);
    expect(rules.canBeCancelled(transfer('PENDING', PAST))).toBe(false);
    expect(rules.canBeCancelled(transfer('BUYBACK_INTERMEDIATE'))).toBe(false);
    expect(rules.canBeCancelled(null)).toBe(false);
  });

  it('tells a waiting buyback from a finished one', () => {
    expect(rules.statusLabel(transfer('BUYBACK'))).toBe('assetOwner.status.BUYBACK_WAITING');
    expect(rules.statusLabel(transfer('BUYBACK', PAST))).toBe('assetOwner.status.BUYBACK');
    expect(rules.statusLabel(transfer('ACTIVE_INTERMEDIATE'))).toBe('assetOwner.status.ACTIVE_INTERMEDIATE');
  });

  it('knows which transfers have journal entries', () => {
    expect(rules.hasNoJournalEntries(transfer('PENDING_INTERMEDIATE', PAST))).toBe(true);
    expect(rules.hasNoJournalEntries(transfer('DECLINED', PAST))).toBe(true);
    expect(rules.hasNoJournalEntries(transfer('ACTIVE_INTERMEDIATE'))).toBe(false);
    expect(rules.hasNoJournalEntries(transfer('BUYBACK', PAST))).toBe(false);
  });

  it('colours an intermediary status like its direct counterpart', () => {
    expect(rules.itemStatus('ACTIVE_INTERMEDIATE')).toBe('status-active');
    expect(rules.itemStatus('PENDING')).toBe('status-pending');
  });
});
