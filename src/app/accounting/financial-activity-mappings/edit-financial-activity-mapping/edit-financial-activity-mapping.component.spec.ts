/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faTimes } from '@fortawesome/free-solid-svg-icons';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AccountingService } from '../../accounting.service';
import { EditFinancialActivityMappingComponent } from './edit-financial-activity-mapping.component';

describe('EditFinancialActivityMappingComponent', () => {
  const cash = { id: 1, glCode: '10001', name: 'Cash' };
  const deposits = { id: 3, glCode: '20001', name: 'Client Deposits' };
  /** A saved mapping of Liability Transfer (200) to Client Deposits, with the template. */
  const mapping = {
    id: 5,
    financialActivityData: { id: 200, name: 'liabilityTransfer' },
    glAccountData: deposits,
    glAccountOptions: {
      assetAccountOptions: [cash],
      liabilityAccountOptions: [deposits],
      equityAccountOptions: [{ id: 2, glCode: '30001', name: 'Capital' }]
    },
    financialActivityOptions: [
      { id: 100, name: 'assetTransfer' },
      { id: 200, name: 'liabilityTransfer' },
      { id: 201, name: 'payableDividends' }
    ]
  };

  function createComponent(): EditFinancialActivityMappingComponent {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ financialActivityAccountAndTemplate: mapping }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountingService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditFinancialActivityMappingComponent());
    component.ngOnInit();
    return component;
  }

  it('opens with the saved activity and account', () => {
    const component = createComponent();
    expect(component.financialActivityMappingForm.value).toEqual({
      financialActivityId: 200,
      glAccountId: deposits.id
    });
    expect(component.glAccountData).toEqual([deposits]);
  });

  it('clears the account when the activity is changed to another account type', () => {
    const component = createComponent();
    const form = component.financialActivityMappingForm;

    form.get('financialActivityId').setValue(100);

    expect(component.glAccountData).toEqual([cash]);
    expect(form.get('glAccountId').value).toBeNull();
    expect(form.valid).toBe(false);
  });

  it('keeps the account when the new activity offers it too', () => {
    const component = createComponent();
    const form = component.financialActivityMappingForm;

    form.get('financialActivityId').setValue(201);

    expect(form.get('glAccountId').value).toBe(deposits.id);
  });

  it('keeps Submit disabled once the account is cleared', async () => {
    await TestBed.configureTestingModule({
      imports: [
        EditFinancialActivityMappingComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ financialActivityAccountAndTemplate: mapping }) } },
        { provide: AccountingService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faTimes);
    const fixture = TestBed.createComponent(EditFinancialActivityMappingComponent);
    fixture.detectChanges();
    const submit: HTMLButtonElement = fixture.nativeElement.querySelector('button[color="primary"]');
    const activity = fixture.componentInstance.financialActivityMappingForm.get('financialActivityId');

    // As when the user picks (100) Asset Transfer in the list.
    activity.setValue(100);
    activity.markAsDirty();
    fixture.detectChanges();

    expect(fixture.componentInstance.financialActivityMappingForm.get('glAccountId').value).toBeNull();
    expect(submit.disabled).toBe(true);
  });
});
