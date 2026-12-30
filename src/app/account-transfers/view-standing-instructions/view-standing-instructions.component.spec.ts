/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { ViewStandingInstructionsComponent } from './view-standing-instructions.component';

describe('ViewStandingInstructionsComponent', () => {
  /**
   * Builds the component for the given standing instruction, without rendering the template.
   * @param overrides Fields to override in the resolved standing instruction.
   * @returns The component.
   */
  function createComponent(overrides: any = {}): ViewStandingInstructionsComponent {
    const data = { fromClient: { id: 2 }, toClient: { id: 2 }, recurrenceOnDay: 5, recurrenceOnMonth: 7, ...overrides };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: ActivatedRoute, useValue: { data: of({ standingInstructionsData: data }) } }]
    });
    return TestBed.runInInjectionContext(() => new ViewStandingInstructionsComponent());
  }

  it('should build the saved day of the month from recurrenceOnDay and recurrenceOnMonth', () => {
    expect(createComponent().recurrenceOnMonthDay).toEqual([
      2000,
      7,
      5
    ]);
  });

  it('should keep 29 February', () => {
    expect(createComponent({ recurrenceOnDay: 29, recurrenceOnMonth: 2 }).recurrenceOnMonthDay).toEqual([
      2000,
      2,
      29
    ]);
  });

  it('should be empty when no day is saved', () => {
    expect(createComponent({ recurrenceOnDay: 0, recurrenceOnMonth: 0 }).recurrenceOnMonthDay).toBeNull();
  });

  it('should treat an instruction to another client as Within Bank', () => {
    expect(createComponent({ toClient: { id: 3 } }).allowclientedit).toBe(true);
  });

  it('should treat an instruction to the same client as Own Account', () => {
    expect(createComponent().allowclientedit).toBe(false);
  });
});

describe('ViewStandingInstructionsComponent page', () => {
  /** An As per dues instruction as GET /standinginstructions/{id} returns it: Fineract leaves out recurrenceFrequency. */
  const asPerDues = {
    id: 22,
    name: 'Loan dues',
    fromClient: { id: 2, displayName: 'Client Two' },
    toClient: { id: 2, displayName: 'Client Two' },
    toOffice: { id: 1, name: 'Head Office' },
    transferType: { id: 2, value: 'Loan Repayment' },
    priority: { id: 2, value: 'High Priority' },
    status: { id: 1, value: 'Active' },
    fromAccountType: { id: 2, value: 'Savings Account' },
    fromAccount: { id: 31, accountNo: '000000031', productName: 'Savings' },
    toAccountType: { id: 1, value: 'Loan Account' },
    toAccount: { id: 7, accountNo: '000000007', productName: 'Loan' },
    instructionType: { id: 2, value: 'Dues' },
    validFrom: '2026-03-01',
    recurrenceType: { id: 2, value: 'As Per Dues Recurrence' },
    recurrenceOnDay: 0,
    recurrenceOnMonth: 0
  };

  /** Renders the page and returns its text. */
  function render(overrides: any = {}): string {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        ViewStandingInstructionsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { data: of({ standingInstructionsData: { ...asPerDues, ...overrides } }) }
        },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        DatePipe
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit);
    const fixture = TestBed.createComponent(ViewStandingInstructionsComponent);

    fixture.detectChanges();
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  }

  it('should show an As per dues instruction', () => {
    const page = render();

    expect(page).toContain('As Per Dues Recurrence');
    expect(page).toContain('labels.inputs.On Month Day');
  });

  it('should show that partial transfers are off and that there is no successful run yet', () => {
    const page = render();

    expect(page).toContain('labels.inputs.Allow partial transfer:labels.buttons.No');
    expect(page).toContain('labels.inputs.Last Run Date: labels.catalogs.No successful run yet');
  });

  it('should show that partial transfers are allowed and the last run date', () => {
    const page = render({
      allowPartialTransfer: true,
      lastRunDate: [
        2026,
        12,
        29
      ]
    });

    expect(page).toContain('labels.inputs.Allow partial transfer:labels.buttons.Yes');
    expect(page).toContain('labels.inputs.Last Run Date: 29 December 2026');
  });
});
