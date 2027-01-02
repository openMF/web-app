/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { PickedAmount, RepaymentPlanStore } from '../repayment-plan.store';
import { RepaymentPickerComponent } from './repayment-picker.component';

describe('RepaymentPickerComponent', () => {
  function render(strategy = 'mifos-standard-strategy') {
    const periods = [
      1,
      2,
      3
    ].map((number) => ({
      period: number,
      fromDate: [
        2026,
        number,
        10
      ],
      dueDate: [
        2026,
        number + 1,
        10
      ],
      totalDueForPeriod: 100,
      principalOutstanding: number === 1 ? 40 : 100
    }));
    TestBed.configureTestingModule({
      imports: [
        RepaymentPickerComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        RepaymentPlanStore,
        {
          provide: LoansService,
          useValue: {
            getRepaymentPlanLoan: () =>
              of({
                clientName: 'Asha Rao',
                currency: { code: 'USD', decimalPlaces: 2 },
                transactionProcessingStrategyCode: strategy,
                repaymentSchedule: { periods }
              })
          }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: ([
              y,
              m,
              d
            ]: number[]) => new Date(y, m - 1, d),
            angularToMomentFormat: () => 'DD MMMM YYYY',
            getMomentLocale: () => 'en'
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faCheck);
    const store = TestBed.inject(RepaymentPlanStore);
    store.date.set(new Date(2026, 1, 20));
    store.amount.set(90);
    store.load('1');
    const fixture = TestBed.createComponent(RepaymentPickerComponent);
    const picked: PickedAmount[] = [];
    fixture.componentInstance.picked.subscribe((pick) => picked.push(pick));
    fixture.detectChanges();
    return { fixture, picked, element: fixture.nativeElement as HTMLElement };
  }

  it('fills every installment with what was paid before and what this repayment pays', () => {
    const { fixture } = render();

    expect(
      fixture.componentInstance.buckets().map(({ paid, covered, overdue, settled }) => [
        Math.round(paid),
        Math.round(covered),
        overdue,
        settled
      ])
    ).toEqual([
      [
        60,
        40,
        true,
        true
      ],
      [
        0,
        50,
        false,
        false
      ],
      [
        0,
        0,
        false,
        false
      ]
    ]);
  });

  it('pays everything up to the installment that is clicked', () => {
    const { element, picked } = render();

    element.querySelectorAll<HTMLButtonElement>('.bucket')[1].click();
    const amounts = element.querySelectorAll<HTMLButtonElement>('.amount');
    amounts[0].click();
    amounts[amounts.length - 1].click();

    expect(picked).toEqual([
      { amount: 140, upTo: 2 },
      { amount: 40, upTo: 1 },
      { amount: 240, upTo: null }
    ]);
  });

  it('shows no strip when the loan does not tell how it splits payments', () => {
    const { element } = render('creocore-strategy');

    expect(element.querySelector('.strip')).toBeNull();
    expect(element.querySelectorAll('.amount').length).toBeGreaterThan(0);
  });
});
