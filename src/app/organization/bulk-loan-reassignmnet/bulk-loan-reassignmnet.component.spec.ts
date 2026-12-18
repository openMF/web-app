/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject } from 'rxjs';
import { BulkLoanReassignmnetComponent } from './bulk-loan-reassignmnet.component';
import { OrganizationService } from '../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

describe('BulkLoanReassignmnetComponent', () => {
  let component: BulkLoanReassignmnetComponent;
  let fixture: ComponentFixture<BulkLoanReassignmnetComponent>;
  let organizationService: jest.Mocked<OrganizationService>;

  const offices = [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'Branch Office' }
  ];
  const officeTemplate = (officeId: number) => ({
    officeId,
    loanOfficerOptions: [
      { id: officeId * 10, displayName: 'Officer, One' },
      { id: officeId * 10 + 1, displayName: 'Officer, Two' }
    ]
  });
  const officerTemplate = {
    accountSummaryCollection: {
      clients: [{ displayName: 'Old Client', loans: [{ id: 7, productName: 'Loan', accountNo: '007' }] }],
      groups: [] as any[]
    }
  };

  const fromOfficerField = () => fixture.nativeElement.querySelector('[formcontrolname="fromLoanOfficerId"]');

  const pickOfficeAndOfficer = () => {
    component.getOffice('1');
    component.bulkLoanForm.get('fromLoanOfficerId').setValue(10);
    component.getFromOfficers(10);
    component.bulkLoanForm.controls.toLoanOfficerId.setValue(11);
    component.getLoans({ checked: true }, 7);
  };

  beforeEach(async () => {
    organizationService = {
      getOfficeTemplate: jest.fn((officeId: any) => of(officeTemplate(Number(officeId)))),
      getOfficerTemplate: jest.fn(() => of(officerTemplate)),
      createLoanReassignment: jest.fn(() => of({}))
    } as any;

    await TestBed.configureTestingModule({
      imports: [
        BulkLoanReassignmnetComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ offices }) } },
        { provide: OrganizationService, useValue: organizationService },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 8, 1) }
        },
        { provide: AuthenticationService, useValue: { getCredentials: jest.fn(() => ({ permissions: [] })) } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '01 September 2026') } },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BulkLoanReassignmnetComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should clear the officers and loans when the office changes', () => {
    pickOfficeAndOfficer();
    organizationService.getOfficeTemplate.mockReturnValueOnce(new Subject<any>());

    component.getOffice('2');

    expect(component.bulkLoanForm.get('fromLoanOfficerId').value).toBe('');
    expect(component.bulkLoanForm.controls.toLoanOfficerId.value).toBe('');
    expect(component.fromLoanOfficers).toBeUndefined();
    expect(component.toLoanOfficers).toBeUndefined();
    expect(component.officerTemplate).toBeUndefined();
    expect(component.loans).toEqual([]);
  });

  it('should send only the loans of the officer that is selected now', () => {
    pickOfficeAndOfficer();

    component.getFromOfficers(11);
    component.getLoans({ checked: true }, 8);
    component.submit();

    expect(organizationService.createLoanReassignment).toHaveBeenCalledWith(expect.objectContaining({ loans: [8] }));
  });

  it('should drop the old loans from the page and an officer that is now on both sides', () => {
    pickOfficeAndOfficer();
    organizationService.getOfficerTemplate.mockReturnValueOnce(new Subject<any>());

    component.getFromOfficers(11);

    expect(component.officerTemplate).toBeUndefined();
    expect(component.bulkLoanForm.controls.toLoanOfficerId.value).toBe('');
  });

  it('should ignore responses that arrive late for the previous office', () => {
    const office$ = new Subject<any>();
    const officer$ = new Subject<any>();
    component.getOffice('1');
    organizationService.getOfficerTemplate.mockReturnValueOnce(officer$);
    component.getFromOfficers(10);
    organizationService.getOfficeTemplate.mockReturnValueOnce(office$);
    component.getOffice('1');
    component.getOffice('2');

    office$.next(officeTemplate(1));
    officer$.next(officerTemplate);

    expect(component.fromLoanOfficers).toEqual(officeTemplate(2).loanOfficerOptions);
    expect(component.officerTemplate).toBeUndefined();
  });

  it('should show the loan officer field as soon as the officers arrive', () => {
    const office$ = new Subject<any>();
    organizationService.getOfficeTemplate.mockReturnValueOnce(office$);
    component.getOffice('1');
    fixture.detectChanges();
    expect(fromOfficerField()).toBeNull();

    office$.next(officeTemplate(1));
    fixture.detectChanges();

    expect(fromOfficerField()).not.toBeNull();
  });
});
