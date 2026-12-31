/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoanTermVariationsTabComponent } from './loan-term-variations-tab.component';

describe('LoanTermVariationsTabComponent', () => {
  let fixture: ComponentFixture<LoanTermVariationsTabComponent>;
  let dialog: { open: jest.Mock };
  let loansService: { updateInterestPause: jest.Mock; deleteInterestPause: jest.Mock };

  const setup = (from: any, to: any, dateFormat = 'dd MMMM yyyy') => {
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(undefined) })) };
    loansService = {
      updateInterestPause: jest.fn(() => of({})),
      deleteInterestPause: jest.fn(() => of({}))
    };
    const loanDetailsData = {
      id: 10,
      loanTermVariations: [
        { id: 7, termType: { value: 'interestPause' }, termVariationApplicableFrom: from, dateValue: to }
      ]
    };
    const parent = {
      data: of({ loanDetailsData }),
      parent: { snapshot: { paramMap: { get: (): string => '1' } } }
    };
    TestBed.configureTestingModule({
      imports: [
        LoanTermVariationsTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { parent } },
        {
          provide: Router,
          useValue: { url: '/loans', navigateByUrl: () => Promise.resolve(true), navigate: jest.fn() }
        },
        { provide: LoanProductService, useValue: { productType: { value: 'loan' } } },
        { provide: LoansService, useValue: loansService },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat, decimals: '2', maxFutureDate: new Date(2100, 0, 1) }
        }
      ]
    });
    TestBed.overrideProvider(MatDialog, { useValue: dialog });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faTrash);
    fixture = TestBed.createComponent(LoanTermVariationsTabComponent);
    fixture.detectChanges();
  };

  const click = (action: 'edit' | 'delete') =>
    fixture.nativeElement.querySelectorAll('td button')[action === 'edit' ? 0 : 1].click();

  const openedWith = () => (dialog.open.mock.calls[0] as any[])[1].data;

  describe.each([
    [
      'arrays',
      [
        2026,
        12,
        5
      ],
      [
        2026,
        12,
        14
      ]
    ],
    [
      'ISO strings',
      '2026-12-05',
      '2026-12-14'
    ]
  ])('when Fineract sends the dates as %s', (_case, from, to) => {
    it('opens the edit dialog with the saved dates of the interest pause', () => {
      setup(from, to);

      click('edit');

      const values = openedWith().formfields.map((field: any) => field.value);
      expect(values).toEqual([
        new Date(2026, 11, 5),
        new Date(2026, 11, 14)
      ]);
    });

    it('names the saved dates in the delete dialog', () => {
      setup(from, to);

      click('delete');

      expect(openedWith().deleteContext).toBe('interest pause from 05 December 2026 to 14 December 2026');
    });
  });

  it('writes the dates in the delete dialog in the date format of the user', () => {
    setup('2026-12-05', '2026-12-14', 'dd/MM/yyyy');

    click('delete');

    expect(openedWith().deleteContext).toBe('interest pause from 05/12/2026 to 14/12/2026');
  });

  it('keeps the saved start date when only the end date is changed', () => {
    setup('2026-12-05', '2026-12-14');
    dialog.open.mockImplementation((_component: any, config: any) => {
      const startDate = config.data.formfields[0].value;
      return { afterClosed: () => of({ data: { value: { startDate, endDate: new Date(2100, 0, 1) } } }) };
    });

    click('edit');

    expect(loansService.updateInterestPause).toHaveBeenCalledWith(10, 7, {
      startDate: '05 December 2026',
      endDate: '01 January 2100',
      locale: 'en',
      dateFormat: 'dd MMMM yyyy'
    });
  });

  it('deletes the interest pause only after it is confirmed', () => {
    setup('2026-12-05', '2026-12-14');

    click('delete');
    expect(loansService.deleteInterestPause).not.toHaveBeenCalled();

    dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });
    click('delete');
    expect(loansService.deleteInterestPause).toHaveBeenCalledWith(10, 7);
  });
});
