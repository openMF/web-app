/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { environment } from 'environments/environment';
import { OrganizationService } from '../organization.service';
import { PaymentType, PaymentTypesComponent, SEARCH_DEBOUNCE_MS } from './payment-types.component';

const PAYMENT_TYPES: PaymentType[] = [
  {
    id: 1,
    name: 'Money Transfer',
    description: 'Money transfer',
    isCashPayment: true,
    isSystemDefined: false,
    position: 2
  },
  {
    id: 2,
    name: 'Repayment Refund',
    description: 'Refunds a repayment',
    codeName: 'REPAYMENT_REFUND',
    isCashPayment: false,
    isSystemDefined: true,
    position: 10
  },
  { id: 3, name: 'cheque', isCashPayment: false, isSystemDefined: false, position: 1 }
];

describe('PaymentTypesComponent', () => {
  let fixture: ComponentFixture<PaymentTypesComponent>;
  let component: PaymentTypesComponent;
  let permissions: string[];
  let dialogResult: { delete?: boolean } | undefined;
  let dialog: { open: jest.Mock };
  let organizationService: { deletePaymentType: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.payment-types-row'));
  const names = () => rows().map((row) => row.querySelector('.payment-types-name')!.textContent!.trim());

  beforeEach(async () => {
    permissions = ['ALL_FUNCTIONS'];
    dialogResult = { delete: true };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(dialogResult) })) };
    organizationService = { deletePaymentType: jest.fn().mockReturnValue(of({ resourceId: 1 })) };
    pendingApproval = { handle: jest.fn().mockReturnValue(false) };
    await TestBed.configureTestingModule({
      imports: [
        PaymentTypesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ paymentTypes: PAYMENT_TYPES }) } },
        { provide: MatDialog, useValue: dialog },
        { provide: OrganizationService, useValue: organizationService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(PaymentTypesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows the code of a payment type, and its description unless it repeats the name', () => {
    expect(names()).toEqual([
      'Money Transfer',
      'Repayment Refund',
      'cheque'
    ]);
    expect(rows()[1].textContent).toContain('REPAYMENT_REFUND');
    expect(rows().map((row) => row.querySelector('.payment-types-description')?.textContent)).toEqual([
      undefined,
      'Refunds a repayment',
      undefined
    ]);
  });

  it('combines the filters and counts what each choice would show', () => {
    component.methodControl.setValue('OTHER');
    fixture.detectChanges();
    expect(names()).toEqual([
      'Repayment Refund',
      'cheque'
    ]);
    expect(component.originCounts().get('SYSTEM')).toBe(1);
    expect(component.originCounts().get('CUSTOM')).toBe(1);

    component.originControl.setValue('CUSTOM');
    fixture.detectChanges();
    expect(names()).toEqual(['cheque']);
    expect(component.methodCounts().get('ALL')).toBe(2);
  });

  it('searches name, description and code, and offers to clear filters that match nothing', fakeAsync(() => {
    component.searchControl.setValue('repayment_refund');
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(names()).toEqual(['Repayment Refund']);

    component.methodControl.setValue('CASH');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
    expect(element().querySelector('.payment-types-message button')).not.toBeNull();
    component.clearFilters();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
  }));

  it('selects All again when the selected chip is cleared', () => {
    component.methodControl.setValue(null as any);
    expect(component.methodControl.value).toBe('ALL');
  });

  it('sorts names without regard to case, and positions as numbers', () => {
    component.sort.sort({ id: 'name', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()[0]).toBe('cheque');

    component.sort.sort({ id: 'position', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'cheque',
      'Money Transfer',
      'Repayment Refund'
    ]);
  });

  it('deletes a payment type after asking with its name', () => {
    rows()[0].querySelector<HTMLElement>('.payment-types-delete')!.click();
    fixture.detectChanges();
    expect(dialog.open.mock.calls[0][1]).toEqual({ data: { deleteContext: 'Money Transfer' } });
    expect(organizationService.deletePaymentType).toHaveBeenCalledWith('1');
    expect(names()).not.toContain('Money Transfer');
  });

  it('deletes nothing when the dialog is dismissed', () => {
    dialogResult = undefined;
    component.deletePaymentType(PAYMENT_TYPES[0]);
    expect(organizationService.deletePaymentType).not.toHaveBeenCalled();
  });

  it('keeps a payment type whose delete awaits approval', () => {
    pendingApproval.handle.mockReturnValue(true);
    component.deletePaymentType(PAYMENT_TYPES[0]);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
  });

  it('offers to delete only the payment types someone created', () => {
    expect(rows().map((row) => !!row.querySelector('.payment-types-delete'))).toEqual([
      true,
      false,
      true
    ]);
  });

  it('hides the create, edit and delete buttons without permission', () => {
    permissions = ['READ_PAYMENTTYPE'];
    environment.productionModeEnableRBAC = true;
    // The buttons read the permissions when they are created.
    fixture = TestBed.createComponent(PaymentTypesComponent);
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
    expect(element().querySelector('.payment-types-summary button')).toBeNull();
    expect(element().querySelector('.payment-types-actions-cell button')).toBeNull();
  });
});
