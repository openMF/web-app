/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faEdit, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CdkStepper } from '@angular/cdk/stepper';

import { ClientFamilyMembersStepComponent } from './client-family-members-step.component';

/** English with the default dd MMMM yyyy display format, as the date pipe reads them. */
const useEnglishSettings = () =>
  (localStorage.getItem as jest.Mock).mockImplementation((key: string) =>
    key === 'mifosXLanguage'
      ? JSON.stringify({ name: 'English', code: 'en' })
      : key === 'mifosXDateFormat'
        ? JSON.stringify('dd MMMM yyyy')
        : null
  );

describe('ClientFamilyMembersStepComponent', () => {
  let fixture: ComponentFixture<ClientFamilyMembersStepComponent>;
  let dialog: { open: jest.Mock<any> };

  const rosa = { firstName: 'Rosa', lastName: 'Lima', relationshipId: 30, genderId: 28 };

  /** The next dialog stays open until the returned subject emits its response. */
  const nextDialog = () => {
    const afterClosed = new Subject<any>();
    dialog.open.mockReturnValueOnce({ afterClosed: () => afterClosed, componentInstance: {} });
    return afterClosed;
  };

  /** Closes the dialog after a detection pass, as a user would, so only the step can mark itself for check. */
  const close = (afterClosed: Subject<any>, response: any) => {
    fixture.detectChanges();
    afterClosed.next(response);
    afterClosed.complete();
    fixture.detectChanges();
  };

  const panels = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('mat-expansion-panel'));

  const actionButton = (color: string): HTMLButtonElement =>
    fixture.nativeElement.querySelector(`.family-member-actions button[color="${color}"]`);

  afterEach(() => (localStorage.getItem as jest.Mock).mockReset());

  beforeEach(async () => {
    dialog = { open: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [
        ClientFamilyMembersStepComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        { provide: MatDialog, useValue: dialog },
        { provide: CdkStepper, useValue: { next: jest.fn(), previous: jest.fn() } },
        provideNoopAnimations()
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight, faEdit, faPlus, faTrash);

    fixture = TestBed.createComponent(ClientFamilyMembersStepComponent);
    fixture.componentRef.setInput('clientTemplate', {
      familyMemberOptions: {
        relationshipIdOptions: [{ id: 30, name: 'Sister' }],
        genderIdOptions: [{ id: 28, name: 'Female' }],
        maritalStatusIdOptions: [],
        professionIdOptions: []
      }
    });
    fixture.detectChanges();

    const added = nextDialog();
    fixture.componentInstance.addFamilyMember();
    close(added, { member: rosa });
  });

  it('lists an added member with the relationship in the panel header', () => {
    expect(panels().length).toBe(1);
    const header = fixture.nativeElement.querySelector('mat-expansion-panel-header').textContent;
    expect(header).toContain('Rosa');
    expect(header).toContain('Sister');
  });

  it('shows the edited member in place of the old one', () => {
    const edited = nextDialog();
    actionButton('primary').click();
    close(edited, { member: { ...rosa, firstName: 'Rosana' } });

    expect(dialog.open).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ data: expect.objectContaining({ member: rosa }) })
    );
    expect(panels().length).toBe(1);
    expect(panels()[0].textContent).toContain('Rosana');
  });

  it.each([
    [
      '05/03/1990',
      'dd/MM/yyyy',
      'en',
      '05 March 1990'
    ],
    [
      '15 March 1990',
      'dd MMMM yyyy',
      'en',
      '15 March 1990'
    ],
    [
      '15 décembre 1990',
      'dd MMMM yyyy',
      'fr',
      '15 December 1990'
    ]
  ])('shows the date of birth %s written in %s (%s) as %s', (dateOfBirth, dateFormat, locale, shown) => {
    useEnglishSettings();
    const edited = nextDialog();
    actionButton('primary').click();
    close(edited, { member: { ...rosa, dateOfBirth, dateFormat, locale } });

    expect(panels()[0].textContent).toContain(shown);
  });

  it('removes a deleted member from the list', () => {
    const deleted = nextDialog();
    actionButton('warn').click();
    close(deleted, { delete: true });

    expect(panels().length).toBe(0);
    expect(fixture.componentInstance.familyMembers).toEqual({ familyMembers: [] });
  });
});
