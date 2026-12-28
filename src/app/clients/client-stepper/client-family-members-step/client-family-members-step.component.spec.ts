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
import { of } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faEdit, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CdkStepper } from '@angular/cdk/stepper';

import { ClientFamilyMembersStepComponent } from './client-family-members-step.component';

describe('ClientFamilyMembersStepComponent', () => {
  let fixture: ComponentFixture<ClientFamilyMembersStepComponent>;
  let dialog: { open: jest.Mock<any> };

  const rosa = { firstName: 'Rosa', lastName: 'Lima', relationshipId: 30, genderId: 28 };

  const closeDialogWith = (response: any) =>
    dialog.open.mockReturnValueOnce({ afterClosed: () => of(response), componentInstance: {} });

  const panels = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('mat-expansion-panel'));

  const actionButton = (color: string): HTMLButtonElement =>
    fixture.nativeElement.querySelector(`.family-member-actions button[color="${color}"]`);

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

    closeDialogWith({ member: rosa });
    fixture.componentInstance.addFamilyMember();
    fixture.detectChanges();
  });

  it('lists an added member with the relationship in the panel header', () => {
    expect(panels().length).toBe(1);
    const header = fixture.nativeElement.querySelector('mat-expansion-panel-header').textContent;
    expect(header).toContain('Rosa');
    expect(header).toContain('Sister');
  });

  it('shows the edited member in place of the old one', () => {
    closeDialogWith({ member: { ...rosa, firstName: 'Rosana' } });
    actionButton('primary').click();
    fixture.detectChanges();

    expect(dialog.open).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ data: expect.objectContaining({ member: rosa }) })
    );
    expect(panels().length).toBe(1);
    expect(panels()[0].textContent).toContain('Rosana');
  });

  it('removes a deleted member from the list', () => {
    closeDialogWith({ delete: true });
    actionButton('warn').click();
    fixture.detectChanges();

    expect(panels().length).toBe(0);
    expect(fixture.componentInstance.familyMembers).toEqual({ familyMembers: [] });
  });
});
