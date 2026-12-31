/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AccountingService } from '../../accounting.service';
import { CreateFinancialActivityMappingComponent } from './create-financial-activity-mapping.component';

describe('CreateFinancialActivityMappingComponent', () => {
  const cash = { id: 1, glCode: '10001', name: 'Cash' };
  const deposits = { id: 3, glCode: '20001', name: 'Client Deposits' };
  const template = {
    glAccountOptions: {
      assetAccountOptions: [cash],
      liabilityAccountOptions: [deposits],
      equityAccountOptions: [{ id: 2, glCode: '30001', name: 'Capital' }]
    },
    financialActivityOptions: [
      { id: 100, name: 'assetTransfer' },
      { id: 103, name: 'fundSource' },
      { id: 200, name: 'liabilityTransfer' }
    ]
  };

  function createComponent(
    financialActivityAccountsTemplate: object = template,
    queryParams: Record<string, string> = {}
  ): CreateFinancialActivityMappingComponent {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ financialActivityAccountsTemplate }),
            snapshot: { queryParamMap: convertToParamMap(queryParams) }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountingService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateFinancialActivityMappingComponent());
    component.ngOnInit();
    return component;
  }

  it('selects the activity of the link that opened the page, and offers its accounts', () => {
    const component = createComponent(template, { financialActivityId: '200' });

    expect(component.financialActivityMappingForm.get('financialActivityId').value).toBe(200);
    expect(component.glAccountData).toEqual([deposits]);
  });

  it.each([
    {},
    { financialActivityId: '999' },
    { financialActivityId: 'abc' }
  ])('selects no activity for %j', (queryParams: Record<string, string>) => {
    const component = createComponent(template, queryParams);

    expect(component.financialActivityMappingForm.get('financialActivityId').value).toBe('');
  });

  it('clears the account when the new activity is for another account type', () => {
    const component = createComponent();
    const form = component.financialActivityMappingForm;
    form.get('financialActivityId').setValue(100);
    form.get('glAccountId').setValue(cash.id);

    form.get('financialActivityId').setValue(200);

    expect(component.glAccountData).toEqual([deposits]);
    expect(form.get('glAccountId').value).toBeNull();
    expect(form.valid).toBe(false);
  });

  it('keeps the account when the new activity offers it too', () => {
    const component = createComponent();
    const form = component.financialActivityMappingForm;
    form.get('financialActivityId').setValue(100);
    form.get('glAccountId').setValue(cash.id);

    form.get('financialActivityId').setValue(103);

    expect(form.get('glAccountId').value).toBe(cash.id);
    expect(form.valid).toBe(true);
  });

  it('offers no account when Fineract sends no list for the new type', () => {
    // Fineract leaves out the list of an account type that has no accounts, here equity.
    const component = createComponent({
      ...template,
      glAccountOptions: { assetAccountOptions: [cash], liabilityAccountOptions: [deposits] }
    });
    const form = component.financialActivityMappingForm;
    form.get('financialActivityId').setValue(100);
    form.get('glAccountId').setValue(cash.id);

    form.get('financialActivityId').setValue(300);

    expect(component.glAccountData).toEqual([]);
    expect(form.get('glAccountId').value).toBeNull();
  });
});
