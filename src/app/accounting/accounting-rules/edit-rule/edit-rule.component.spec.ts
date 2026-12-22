/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AccountingService } from '../../accounting.service';
import { EditRuleComponent } from './edit-rule.component';

describe('EditRuleComponent', () => {
  let component: EditRuleComponent;
  let fixture: ComponentFixture<EditRuleComponent>;
  let accountingService: { updateAccountingRule: jest.Mock };

  function createComponent(accountingRule: any) {
    accountingService = {
      updateAccountingRule: jest.fn().mockReturnValue(of({ resourceId: accountingRule.id }))
    };

    TestBed.configureTestingModule({
      imports: [
        EditRuleComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              accountingRule,
              accountingRulesTemplate: {
                allowedOffices: [{ id: 1, name: 'Head Office' }],
                allowedAccounts: [{ id: 10, name: 'Cash in Hand' }],
                allowedDebitTagOptions: [{ id: 101, name: 'Asset Tag' }],
                allowedCreditTagOptions: [{ id: 201, name: 'Income Tag' }]
              }
            })
          }
        },
        { provide: AccountingService, useValue: accountingService },
        { provide: PendingApprovalService, useValue: { handle: jest.fn().mockReturnValue(false) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) }
        }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    });

    fixture = TestBed.createComponent(EditRuleComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('handles empty debitAccounts/creditAccounts arrays without throwing and populates tags', () => {
    createComponent({
      id: 5,
      name: 'Tag Rule',
      officeId: 1,
      debitAccounts: [],
      creditAccounts: [],
      debitTags: [{ tag: { id: 101, name: 'Asset Tag' } }],
      creditTags: [{ tag: { id: 201, name: 'Income Tag' } }],
      allowMultipleDebitEntries: true,
      allowMultipleCreditEntries: false,
      description: 'Tag-based rule'
    });

    expect(component.accountingRuleForm.value.debitRuleType).toBe('listOfAccounts');
    expect(component.accountingRuleForm.value.debitTags).toEqual([101]);
    expect(component.accountingRuleForm.value.creditRuleType).toBe('listOfAccounts');
    expect(component.accountingRuleForm.value.creditTags).toEqual([201]);
    expect(component.accountingRuleForm.valid).toBe(true);
  });

  it('marks the form invalid when debitTags or creditTags is an empty array', () => {
    createComponent({
      id: 1,
      name: 'Fixed Rule',
      officeId: 1,
      debitAccounts: [{ id: 10, name: 'Cash in Hand' }],
      creditAccounts: [{ id: 20, name: 'Interest Income' }],
      description: ''
    });

    expect(component.accountingRuleForm.valid).toBe(true);

    component.accountingRuleForm.get('debitRuleType').setValue('listOfAccounts');
    component.accountingRuleForm.get('debitTags').setValue([]);

    expect(component.accountingRuleForm.invalid).toBe(true);

    component.submit();
    expect(accountingService.updateAccountingRule).not.toHaveBeenCalled();
  });

  it('guards against duplicate in-flight submit requests', () => {
    createComponent({
      id: 1,
      name: 'Fixed Rule',
      officeId: 1,
      debitAccounts: [{ id: 10, name: 'Cash in Hand' }],
      creditAccounts: [{ id: 20, name: 'Interest Income' }],
      description: ''
    });
    const response$ = new Subject<any>();
    accountingService.updateAccountingRule.mockReturnValue(response$);

    component.submit();
    component.submit();

    expect(accountingService.updateAccountingRule).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    response$.next({ resourceId: 1 });
    response$.complete();

    expect(component.isSubmitting).toBe(false);
  });

  it('does not navigate when the component is destroyed before update response arrives', () => {
    createComponent({
      id: 1,
      name: 'Fixed Rule',
      officeId: 1,
      debitAccounts: [{ id: 10, name: 'Cash in Hand' }],
      creditAccounts: [{ id: 20, name: 'Interest Income' }],
      description: ''
    });
    const response$ = new Subject<any>();
    const router = TestBed.inject(Router) as unknown as { navigate: jest.Mock };
    accountingService.updateAccountingRule.mockReturnValue(response$);

    component.submit();
    fixture.destroy();
    response$.next({ resourceId: 1 });
    response$.complete();

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
