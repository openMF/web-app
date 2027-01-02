/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowRight, faCheck, faExclamationTriangle } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { RepaymentPlanStore } from '../repayment-plan.store';
import { RepaymentSplitComponent } from './repayment-split.component';

describe('RepaymentSplitComponent', () => {
  const plan = {
    parts: { penalty: 0, fee: 0, interest: 25, principal: 75 },
    covered: [
      { installment: { number: 4, dueDate: new Date(2026, 3, 10) }, amount: 60, left: 0 },
      { installment: { number: 5, dueDate: new Date(2026, 4, 10) }, amount: 40, left: 20 }
    ],
    surplus: 0
  };

  function render(state: any = {}) {
    const values = {
      amount: 100,
      date: new Date(2026, 3, 20),
      rules: {},
      plan,
      currencyCode: 'USD',
      digits: '1.2-2',
      owedBefore: 500,
      owedAfter: 400,
      overdueBefore: 120,
      overdueAfter: 20,
      surplus: 0,
      laterRepayment: null as Date | null,
      recalculates: false,
      ...state
    };
    TestBed.configureTestingModule({
      imports: [
        RepaymentSplitComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: RepaymentPlanStore,
          useValue: Object.fromEntries(
            Object.entries(values).map(
              ([
                key,
                value
              ]) => [
                key,
                signal(value)
              ]
            )
          )
        },
        { provide: Dates, useValue: { angularToMomentFormat: () => 'DD MMMM YYYY', getMomentLocale: () => 'en' } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowRight, faCheck, faExclamationTriangle);
    const fixture = TestBed.createComponent(RepaymentSplitComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('shows only the parts that are paid, with their share', () => {
    const { component, element } = render();

    expect(
      component.parts().map(({ part, share }) => [
        part,
        share
      ])
    ).toEqual([
      [
        'interest',
        25
      ],
      [
        'principal',
        75
      ]
    ]);
    expect(element.querySelectorAll('.parts dt')).toHaveLength(2);
  });

  it('lists the installments and marks the settled ones', () => {
    const { element } = render();
    const rows = element.querySelectorAll('.covered li');

    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.settled')).not.toBeNull();
    expect(rows[1].querySelector('.settled')).toBeNull();
    expect(element.querySelector('.after')?.textContent).toContain('$400.00');
  });

  it('says so when the split is not known, and keeps the totals', () => {
    const { element } = render({ rules: null, plan: null, overdueAfter: null });

    expect(element.textContent).toContain('repaymentPlan.noSplit');
    expect(element.querySelector('.bar')).toBeNull();
    expect(element.querySelectorAll('.after > div')).toHaveLength(1);
  });

  it('shows the reason instead of a split when the interest depends on the date', () => {
    const { element } = render({ recalculates: true, plan: null, overdueAfter: null });

    expect(element.textContent).toContain('repaymentPlan.recalculates');
    expect(element.querySelector('.bar')).toBeNull();
    expect(element.querySelector('.parts')).toBeNull();
  });

  it('asks for a date while there is none, without an empty preview', () => {
    const { element } = render({ date: null, plan: null });

    expect(element.textContent).toContain('labels.text.Enter a valid date');
    expect(element.textContent).not.toContain('repaymentPlan.preview');
    expect(element.querySelector('.bar')).toBeNull();
  });

  it('warns about paying too much and about a later repayment', () => {
    const { element } = render({ surplus: 5, laterRepayment: new Date(2026, 5, 1) });

    expect(element.querySelectorAll('.warning')).toHaveLength(2);
  });

  it('asks for an amount while there is none', () => {
    const { element } = render({ amount: 0, plan: null });

    expect(element.textContent).toContain('repaymentPlan.enterAmount');
  });
});
