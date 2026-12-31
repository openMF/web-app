/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { ClientsService } from 'app/clients/clients.service';
import { GuaranteedLoan } from 'app/clients/models/guaranteed-loan.model';
import { environment } from 'environments/environment';
import { GuaranteesTabComponent } from './guarantees-tab.component';

describe('GuaranteesTabComponent', () => {
  const guarantee: GuaranteedLoan = {
    displayName: 'Asha Borrower',
    accountNumber: '000000011',
    loanAmount: 1000,
    guaranteeAmount: 200,
    amountReleased: 40,
    amountTransferred: 0,
    loan: { id: 11, accountNo: '000000011', status: { value: 'Active' }, currency: { code: 'USD' } }
  };

  let params: BehaviorSubject<any>;
  let clientsService: { getGuaranteedLoans: jest.Mock };
  let fixture: ComponentFixture<GuaranteesTabComponent>;

  const text = () => fixture.nativeElement.textContent as string;
  const rows = () => [...fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')] as HTMLElement[];

  function create(): void {
    TestBed.configureTestingModule({
      imports: [
        GuaranteesTabComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        DatePipe,
        DecimalPipe,
        { provide: ActivatedRoute, useValue: { parent: { paramMap: params } } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' }, decimals: '2' } },
        { provide: ClientsService, useValue: clientsService }
      ]
    });
    fixture = TestBed.createComponent(GuaranteesTabComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ clientId: '14' }));
    clientsService = { getGuaranteedLoans: jest.fn(() => of([guarantee])) };
  });

  it('shows the guaranteed loan with its amounts and a link to it', () => {
    create();

    expect(clientsService.getGuaranteedLoans).toHaveBeenCalledWith('14');
    const row = rows()[0].textContent;
    for (const value of [
      'Asha Borrower',
      'labels.status.Active',
      'USD',
      '1,000.00',
      '200.00',
      '40.00',
      '0.00'
    ]) {
      expect(row).toContain(value);
    }
    expect(rows()[0].querySelector('a')?.getAttribute('href')).toBe('/loans/11/general');
  });

  it('shows the account number without a link when the loan can not be read', () => {
    clientsService.getGuaranteedLoans.mockReturnValue(of([{ ...guarantee, loan: undefined }]));
    create();

    expect(rows()[0].textContent).toContain('000000011');
    expect(rows()[0].querySelector('a')).toBeNull();
  });

  it('masks the borrower name when client data is hidden', () => {
    const hide = environment.complianceHideClientData;
    environment.complianceHideClientData = true;
    try {
      create();
      expect(rows()[0].textContent).toContain('A*** B*******');
      expect(text()).not.toContain('Asha Borrower');
    } finally {
      environment.complianceHideClientData = hide;
    }
  });

  it('says when the client guarantees no loan', () => {
    clientsService.getGuaranteedLoans.mockReturnValue(of([]));
    create();

    expect(text()).toContain('labels.text.This client does not guarantee any loan');
  });

  it('shows an error instead of an empty list when the request fails, and can retry', () => {
    clientsService.getGuaranteedLoans.mockReturnValueOnce(throwError(() => new Error('500')));
    create();

    expect(text()).toContain('labels.text.Guarantees could not be loaded');
    expect(text()).not.toContain('labels.text.This client does not guarantee any loan');

    fixture.nativeElement.querySelector('.load-error button').click();
    fixture.detectChanges();

    expect(rows()).toHaveLength(1);
  });

  it('loads the guarantees of the next client', () => {
    create();
    params.next(convertToParamMap({ clientId: '15' }));

    expect(clientsService.getGuaranteedLoans).toHaveBeenLastCalledWith('15');
  });
});
