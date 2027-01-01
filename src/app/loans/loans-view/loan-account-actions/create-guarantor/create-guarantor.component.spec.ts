/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateGuarantorComponent } from './create-guarantor.component';

describe('CreateGuarantorComponent', () => {
  const LOAN_ID = '42';

  let loansServiceStub: { createNewGuarantor: jest.Mock; guarantorAccountResource: jest.Mock };
  let getFilteredClients: jest.Mock;

  function configure() {
    loansServiceStub = {
      createNewGuarantor: jest.fn(() => of({})),
      guarantorAccountResource: jest.fn(() => of({ accountLinkingOptions: [] }))
    };
    getFilteredClients = jest.fn(() => of({ pageItems: [] }));

    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideNativeDateAdapter(),
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: LOAN_ID } }, pathFromRoot: [] } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isWorkingCapital: false, isLoanProduct: true, productType: { value: 'loans' } }
        },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 9, 13) }
        },
        { provide: ClientsService, useValue: { getFilteredClients } },
        { provide: Dates, useValue: { formatDate: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
  }

  function createComponent(): CreateGuarantorComponent {
    configure();
    const component = TestBed.runInInjectionContext(() => new CreateGuarantorComponent());
    component.dataObject = { allowedClientRelationshipTypes: [] };
    component.ngOnInit();
    return component;
  }

  it('does not accept a typed name until a client is picked from the list', () => {
    const component = createComponent();
    const name = component.newGuarantorForm.get('name');

    name.setValue('Ada');

    expect(name.hasError('clientNotPicked')).toBe(true);
    expect(component.newGuarantorForm.valid).toBe(false);
  });

  it('sends the picked client as entityId', () => {
    const component = createComponent();
    component.newGuarantorForm.get('name').setValue({ id: 7, displayName: 'Ada Lovelace' });

    expect(component.newGuarantorForm.valid).toBe(true);

    component.submit();

    expect(loansServiceStub.createNewGuarantor).toHaveBeenCalledWith(
      LOAN_ID,
      expect.objectContaining({ entityId: 7, guarantorTypeId: 1 })
    );
  });

  it('searches all clients, also those in a group', () => {
    const component = createComponent();

    component.newGuarantorForm.get('name').setValue('QA');

    expect(getFilteredClients).toHaveBeenLastCalledWith('displayName', 'ASC', false, 'QA');
  });

  it('keeps a leading zero and a plus in the phone numbers of an external guarantor', () => {
    configure();
    const fixture = TestBed.createComponent(CreateGuarantorComponent);
    const component = fixture.componentInstance;
    component.dataObject = { allowedClientRelationshipTypes: [] };
    fixture.detectChanges();
    component.newGuarantorForm.get('existingClient').setValue(false);
    fixture.detectChanges();
    const type = (control: string, value: string) => {
      const input: HTMLInputElement = fixture.nativeElement.querySelector(`input[formcontrolname="${control}"]`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    type('firstname', 'Ada');
    type('lastname', 'Lovelace');
    type('mobileNumber', '0712345678');
    type('housePhoneNumber', '+5215522649494');
    component.submit();

    expect(loansServiceStub.createNewGuarantor).toHaveBeenCalledWith(
      LOAN_ID,
      expect.objectContaining({ mobileNumber: '0712345678', housePhoneNumber: '+5215522649494' })
    );
  });

  describe('Submit', () => {
    let fixture: ComponentFixture<CreateGuarantorComponent>;
    let navigate: jest.Mock;

    const submitButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

    beforeEach(() => {
      configure();
      navigate = TestBed.inject(Router).navigate as jest.Mock;
      fixture = TestBed.createComponent(CreateGuarantorComponent);
      fixture.componentInstance.dataObject = { allowedClientRelationshipTypes: [] };
      fixture.detectChanges();
      // A client who guarantees 100 from one of their savings accounts.
      fixture.componentInstance.newGuarantorForm.patchValue({
        name: { id: 3, displayName: 'Guarantor Test' },
        savingsId: 3,
        amount: 100
      });
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    });

    it('adds the guarantor once when Submit is clicked again before Fineract answers', () => {
      const added = new Subject<any>();
      loansServiceStub.createNewGuarantor.mockReturnValue(added);

      submitButton().click();
      submitButton().click();
      fixture.detectChanges();

      expect(loansServiceStub.createNewGuarantor).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.createNewGuarantor).toHaveBeenCalledWith(LOAN_ID, {
        savingsId: 3,
        amount: 100,
        locale: 'en',
        guarantorTypeId: 1,
        entityId: 3
      });
      expect(submitButton().disabled).toBe(true);

      added.next({ resourceId: 7 });

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('lets the user add the guarantor again after Fineract refuses it', () => {
      const refused = new Subject<any>();
      loansServiceStub.createNewGuarantor.mockReturnValueOnce(refused).mockReturnValueOnce(of({ resourceId: 7 }));

      submitButton().click();
      // Render the pending state first, so only the error handler can enable Submit again.
      fixture.detectChanges();
      expect(submitButton().disabled).toBe(true);
      refused.error(new Error('Refused'));
      fixture.detectChanges();
      expect(submitButton().disabled).toBe(false);

      submitButton().click();

      expect(loansServiceStub.createNewGuarantor).toHaveBeenCalledTimes(2);
      expect(loansServiceStub.createNewGuarantor.mock.calls[1][1]).toEqual(
        loansServiceStub.createNewGuarantor.mock.calls[0][1]
      );
      expect(navigate).toHaveBeenCalledTimes(1);
    });
  });
});
