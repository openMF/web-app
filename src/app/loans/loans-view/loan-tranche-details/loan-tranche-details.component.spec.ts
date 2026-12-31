/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SettingsService } from 'app/settings/settings.service';
import { LoanTrancheDetailsComponent } from './loan-tranche-details.component';

describe('LoanTrancheDetailsComponent', () => {
  const tranche = (id: number, principal: number, month: number) => ({
    id,
    principal,
    expectedDisbursementDate: [
      2027,
      month,
      1
    ]
  });
  const loanWithTranches = () => ({
    id: 101,
    status: { value: 'Active' },
    approvedPrincipal: 10000,
    emiAmountVariations: [] as unknown[],
    disbursementDetails: [
      tranche(11, 4000, 1),
      tranche(12, 3000, 2)
    ]
  });

  let loan: ReturnType<typeof loanWithTranches>;
  let dialogResponse: unknown;
  let fixture: ComponentFixture<LoanTrancheDetailsComponent>;
  let component: LoanTrancheDetailsComponent;

  beforeEach(() => {
    const storageSharedByAllTabs: Record<string, string> = {
      mifosXLanguage: JSON.stringify({ name: 'en-US', code: 'en' }),
      disbursementData: JSON.stringify([tranche(21, 25000, 5)])
    };
    jest.mocked(localStorage.getItem).mockImplementation((key: string) => storageSharedByAllTabs[key] ?? null);

    loan = loanWithTranches();
    TestBed.configureTestingModule({
      imports: [
        LoanTrancheDetailsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        DecimalPipe,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { parent: { data: of({ loanDetailsData: loan }) } } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(dialogResponse) }) } },
        {
          provide: SettingsService,
          useValue: {
            dateFormat: 'dd MMMM yyyy',
            decimals: 2,
            language: { code: 'en' },
            maxFutureDate: new Date(2100, 0, 1)
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faPlus, faTrash);
  });

  function openTab(): void {
    fixture = TestBed.createComponent(LoanTrancheDetailsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function shownPrincipals(): string[] {
    fixture.detectChanges();
    return Array.from<HTMLTableRowElement, string>(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row'), (row) =>
      row.cells[2].textContent.trim()
    );
  }

  function offersToApplyChanges(): boolean {
    fixture.detectChanges();
    return fixture.nativeElement.textContent.includes('labels.buttons.Apply Changes');
  }

  function addTranche(): void {
    dialogResponse = { data: { value: { principal: 2000, expectedDisbursementDate: new Date(2027, 2, 1) } } };
    component.addDisbursementDataEntry();
  }

  function editSecondTranche(): void {
    dialogResponse = { data: { value: { principal: 5000, expectedDisbursementDate: new Date(2027, 1, 1) } } };
    component.editDisbursementDataEntry(1);
  }

  function deleteSecondTranche(): void {
    dialogResponse = { delete: true };
    component.removeDisbursementDataEntry(1);
  }

  const changes = [
    { name: 'added', change: addTranche, principals: [
        '4000',
        '3000',
        '2000'
      ] },
    { name: 'edited', change: editSecondTranche, principals: [
        '4000',
        '5000'
      ] },
    { name: 'deleted', change: deleteSecondTranche, principals: ['4000'] }
  ];

  it('shows the tranches of its own loan when another loan was opened in a second browser tab', () => {
    openTab();

    expect(shownPrincipals()).toEqual([
      '4000',
      '3000'
    ]);
    expect(offersToApplyChanges()).toBe(false);
  });

  it('shows no tranches when the loan has none', fakeAsync(() => {
    loan.disbursementDetails = undefined;

    openTab();
    flush();

    expect(shownPrincipals()).toEqual([]);
  }));

  it('sends every saved tranche with its id when a new one is applied', () => {
    openTab();

    addTranche();
    component.editDisbursementData();

    const request = TestBed.inject(HttpTestingController).expectOne('/loans/101/disbursements/editDisbursements');
    expect(request.request.body.disbursementData).toEqual([
      { id: 11, principal: 4000, expectedDisbursementDate: '01 January 2027' },
      { id: 12, principal: 3000, expectedDisbursementDate: '01 February 2027' },
      { principal: 2000, expectedDisbursementDate: '01 March 2027' }
    ]);
  });

  it.each(changes)('updates the page right after a tranche was $name', ({ change, principals }) => {
    openTab();

    change();

    expect(shownPrincipals()).toEqual(principals);
    expect(offersToApplyChanges()).toBe(true);
  });

  it.each(changes)(
    'still offers to apply a tranche that was $name after a visit to another tab of the loan',
    ({ change, principals }) => {
      openTab();
      change();

      fixture.destroy();
      openTab();

      expect(shownPrincipals()).toEqual(principals);
      expect(offersToApplyChanges()).toBe(true);
    }
  );

  it.each(changes)('leaves the loaded loan as it is until a tranche that was $name is applied', ({ change }) => {
    openTab();

    change();

    expect(loan.disbursementDetails).toEqual(loanWithTranches().disbursementDetails);
  });
});
