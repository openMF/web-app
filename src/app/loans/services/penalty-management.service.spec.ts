/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from '../loans.service';
import { PenaltyManagementService } from './penalty-management.service';

describe('PenaltyManagementService', () => {
  let service: PenaltyManagementService;
  let loanServiceMock: {
    getLoanCharges: jest.Mock;
    executeLoansAccountChargesCommand: jest.Mock;
  };

  beforeEach(() => {
    loanServiceMock = {
      getLoanCharges: jest.fn(),
      executeLoansAccountChargesCommand: jest.fn()
    };

    TestBed.configureTestingModule({
      providers: [
        PenaltyManagementService,
        Dates,
        DatePipe,
        { provide: LoansService, useValue: loanServiceMock }
      ]
    });

    service = TestBed.inject(PenaltyManagementService);
  });

  describe('filterPenaltyCharges', () => {
    it('returns empty array for nullish or non-array inputs', () => {
      expect(service.filterPenaltyCharges(null as any)).toEqual([]);
      expect(service.filterPenaltyCharges(undefined as any)).toEqual([]);
      expect(service.filterPenaltyCharges({} as any)).toEqual([]);
    });

    it('handles string booleans strictly without treating "false" as truthy', () => {
      const charges: any[] = [
        null,
        { id: 1, penalty: 'false', amountOutstanding: 50 },
        { id: 2, penalty: 'true', waived: 'false', paid: 'false', amountOutstanding: 40 },
        { id: 3, penalty: true, waived: 'true', amountOutstanding: 30 },
        { id: 4, penalty: true, paid: 'TRUE', amountOutstanding: 20 },
        { id: 5, chargeTimeType: { id: 9 }, amountOutstanding: 15 },
        { id: 6, chargeTimeType: { code: 'chargeTimeType.overdueFee' }, amount: 12 },
        { id: 7, chargeTimeType: { value: 'Overdue installment fee' }, amountOutstanding: 0, amount: 10 },
        { id: 8, penalty: true, amountOutstanding: null, amount: '25.5' },
        { id: 9, penalty: true, amountOutstanding: 'abc' }
      ];

      expect(service.filterPenaltyCharges(charges).map((c) => c.id)).toEqual([
        2,
        5,
        6,
        8
      ]);
    });
  });

  describe('loadPenalties', () => {
    it.each([
      [
        'array',
        [
          { id: 1, penalty: true, amountOutstanding: 10 }
        ]
      ],
      [
        'pageItems',
        {
          pageItems: [
            { id: 1, penalty: true, amountOutstanding: 10 }
          ]
        }
      ],
      [
        'content',
        {
          content: [
            { id: 1, penalty: true, amountOutstanding: 10 }
          ]
        }
      ],
      [
        'charges',
        {
          charges: [
            { id: 1, penalty: true, amountOutstanding: 10 }
          ]
        }
      ],
      [
        'data',
        {
          data: [
            { id: 1, penalty: true, amountOutstanding: 10 }
          ]
        }
      ]
    ])('extracts penalties from %s response wrapper', async (_label, response) => {
      loanServiceMock.getLoanCharges.mockReturnValue(of(response));

      const result = await firstValueFrom(service.loadPenalties('42'));
      expect(loanServiceMock.getLoanCharges).toHaveBeenCalledWith('42');
      expect(result.map((p) => p.id)).toEqual([1]);
    });

    it('sorts chronologically without mutating input objects and places missing/invalid dates last', async () => {
      const firstOriginal = {
        id: 10,
        penalty: true,
        amountOutstanding: 20,
        dueDate: [
          2026,
          5,
          10
        ]
      };
      const secondOriginal = {
        id: 20,
        penalty: true,
        amountOutstanding: 30,
        dueDate: [
          2026,
          3,
          1
        ]
      };
      const undatedOriginal = { id: 30, penalty: true, amountOutstanding: 40 };
      const invalidDateOriginal = { id: 40, penalty: true, amountOutstanding: 50, dueDate: 'not-a-date' };

      loanServiceMock.getLoanCharges.mockReturnValue(
        of([
          undatedOriginal,
          firstOriginal,
          invalidDateOriginal,
          secondOriginal
        ])
      );

      const result = await firstValueFrom(service.loadPenalties('7'));
      expect(result.map((p) => p.id)).toEqual([
        20,
        10,
        30,
        40
      ]);
      expect(result[0].dueDate).toBeInstanceOf(Date);
      expect(firstOriginal.dueDate).toEqual([
        2026,
        5,
        10
      ]);
    });

    it('normalizes string amounts to numeric amountOutstanding without mutating source objects', async () => {
      const source = {
        id: 50,
        penalty: 'true',
        waived: 'false',
        paid: 'false',
        amountOutstanding: null as string | null,
        amount: '25.5'
      };
      loanServiceMock.getLoanCharges.mockReturnValue(of([source]));

      const result = await firstValueFrom(service.loadPenalties('11'));
      expect(result).toHaveLength(1);
      expect(result[0].amountOutstanding).toBe(25.5);
      expect(typeof result[0].amountOutstanding).toBe('number');
      expect(source.amountOutstanding).toBeNull();
    });
  });

  describe('selection helpers', () => {
    const penalties = [
      { id: 1 },
      { id: 2 },
      { id: 1 }
    ];

    it('selects and clears all unique valid penalty IDs safely', () => {
      expect(service.toggleSelectAllPenalties(false, penalties)).toEqual({
        selectAllPenalties: true,
        selectedPenalties: [
          1,
          2
        ]
      });

      expect(service.toggleSelectAllPenalties(true, penalties)).toEqual({
        selectAllPenalties: false,
        selectedPenalties: []
      });

      expect(service.toggleSelectAllPenalties(false, null as any)).toEqual({
        selectAllPenalties: false,
        selectedPenalties: []
      });
    });

    it('ignores stale/duplicate selection IDs when computing selectAllPenalties', () => {
      expect(
        service.togglePenaltySelection(
          1,
          [
            999,
            1
          ],
          [
            { id: 1 },
            { id: 2 }
          ]
        )
      ).toEqual({
        selectedPenalties: [],
        selectAllPenalties: false
      });

      expect(
        service.togglePenaltySelection(
          2,
          [999],
          [
            { id: 1 },
            { id: 2 }
          ]
        )
      ).toEqual({
        selectedPenalties: [2],
        selectAllPenalties: false
      });

      expect(
        service.togglePenaltySelection(
          2,
          [1],
          [
            { id: 1 },
            { id: 2 }
          ]
        )
      ).toEqual({
        selectedPenalties: [
          1,
          2
        ],
        selectAllPenalties: true
      });
    });

    it('handles nullish selectedPenalties safely in toggle and isPenaltySelected', () => {
      expect(service.togglePenaltySelection(1, null as any, [{ id: 1 }])).toEqual({
        selectedPenalties: [1],
        selectAllPenalties: true
      });
      expect(service.isPenaltySelected(1, null as any)).toBe(false);
      expect(
        service.isPenaltySelected(
          2,
          [
            1,
            2
          ]
        )
      ).toBe(true);
    });
  });

  describe('getPenaltyDisplayKey', () => {
    it('normalizes known aliases, translation keys, and fallback labels', () => {
      expect(service.getPenaltyDisplayKey(null)).toBe('labels.inputs.Overdue Fees');
      expect(service.getPenaltyDisplayKey({ name: 'mora' })).toBe('labels.inputs.Overdue');
      expect(service.getPenaltyDisplayKey({ name: 'OVERDUE FEES' })).toBe('labels.inputs.Overdue Fees');
      expect(service.getPenaltyDisplayKey({ name: 'labels.inputs.LateFee' })).toBe('labels.inputs.LateFee');
      expect(service.getPenaltyDisplayKey({ chargeTimeType: { value: 'Custom Fee' } })).toBe('Custom Fee');
    });
  });

  describe('waivePenalties', () => {
    it('returns empty array without calling API for empty or invalid IDs', async () => {
      expect(await firstValueFrom(service.waivePenalties('loans', '5', []))).toEqual([]);
      expect(
        await firstValueFrom(
          service.waivePenalties('loans', '5', [
            0,
            -2,
            NaN
          ])
        )
      ).toEqual([]);
      expect(loanServiceMock.executeLoansAccountChargesCommand).not.toHaveBeenCalled();
    });

    it('deduplicates charge IDs, waives sequentially, and propagates partial failure after calling onWaived', async () => {
      const order: number[] = [];
      const waived: number[] = [];
      loanServiceMock.executeLoansAccountChargesCommand.mockImplementation(
        (_path: string, _loanId: string, _cmd: string, _body: object, chargeId: number) => {
          order.push(chargeId);
          return chargeId === 2 ? throwError(() => new Error('forbidden')) : of({ resourceId: chargeId });
        }
      );

      await expect(
        firstValueFrom(
          service.waivePenalties(
            'loans',
            '5',
            [
              1,
              1,
              2,
              3
            ],
            (id) => waived.push(id)
          )
        )
      ).rejects.toThrow('forbidden');

      expect(order).toEqual([
        1,
        2
      ]);
      expect(waived).toEqual([1]);
    });
  });
});
