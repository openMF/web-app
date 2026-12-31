/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AccountingService } from '../../accounting.service';
import { CreateRuleComponent } from './create-rule.component';

describe('CreateRuleComponent', () => {
  let fixture: ComponentFixture<CreateRuleComponent>;
  let createAccountingRule: jest.Mock;

  beforeEach(async () => {
    createAccountingRule = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        CreateRuleComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              accountingRulesTemplate: {
                allowedOffices: [{ id: 1, name: 'Head Office' }],
                allowedAccounts: [
                  { id: 3, name: 'Petty cash' },
                  { id: 4, name: 'Office rent' }
                ],
                allowedDebitTagOptions: [],
                allowedCreditTagOptions: []
              }
            })
          }
        },
        { provide: AccountingService, useValue: { createAccountingRule } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: MatSnackBar, useValue: { open: jest.fn() } }
      ]
    }).compileComponents();
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(CreateRuleComponent);
    fixture.detectChanges();
    fixture.componentInstance.accountingRuleForm.patchValue({
      name: 'Pay office rent',
      officeId: 1,
      accountToDebit: 4,
      accountToCredit: 3
    });
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  });

  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

  it('creates the rule once when Submit is clicked again before the rule opens', () => {
    const created = new Subject<any>();
    createAccountingRule.mockReturnValue(created);

    submitButton().click();
    submitButton().click();
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(true);

    created.next({ resourceId: 2 });
    fixture.detectChanges();
    submitButton().click();

    expect(createAccountingRule).toHaveBeenCalledTimes(1);
  });

  it('sends the same accounts again after a refused request', () => {
    const created = new Subject<any>();
    createAccountingRule.mockReturnValue(created);
    const rule = { name: 'Pay office rent', officeId: 1, accountToDebit: 4, accountToCredit: 3, description: '' };

    submitButton().click();
    fixture.detectChanges();
    created.error(new Error('Refused'));
    fixture.detectChanges();
    submitButton().click();

    expect(createAccountingRule.mock.calls).toEqual([
      [rule],
      [rule]
    ]);
  });
});
