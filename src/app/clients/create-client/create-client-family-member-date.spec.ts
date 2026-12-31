/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeFR from '@angular/common/locales/fr';
import { ApplicationRef, ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { TranslateModule } from '@ngx-translate/core';
import moment from 'moment';
import { of } from 'rxjs';
import { ClientFamilyMembersStepComponent } from '../client-stepper/client-family-members-step/client-family-members-step.component';
import { ClientFamilyMemberDialogComponent } from '../client-stepper/client-family-members-step/client-family-member-dialog/client-family-member-dialog.component';
import { ClientsService } from '../clients.service';
import { CreateClientComponent } from './create-client.component';

registerLocaleData(localeFR);

describe('CreateClientComponent family member date of birth', () => {
  let fixture: ComponentFixture<CreateClientComponent>;
  let createClient: jest.Mock<any>;

  const getItem = localStorage.getItem as jest.Mock<any>;

  const template = {
    isAddressEnabled: false,
    datatables: [] as any[],
    officeOptions: [{ id: 1, name: 'Head Office' }],
    staffOptions: [] as any[],
    savingProductOptions: [] as any[],
    genderOptions: [] as any[],
    clientTypeOptions: [] as any[],
    clientClassificationOptions: [] as any[],
    clientNonPersonConstitutionOptions: [] as any[],
    clientNonPersonMainBusinessLineOptions: [] as any[],
    clientLegalFormOptions: [{ id: 1, value: 'Person' }],
    familyMemberOptions: {
      relationshipIdOptions: [{ id: 30, name: 'Sister' }],
      genderIdOptions: [{ id: 28, name: 'Female' }],
      maritalStatusIdOptions: [] as any[],
      professionIdOptions: [] as any[]
    }
  };

  async function setUp(dateFormat: string, code: string): Promise<void> {
    const stored: Record<string, string> = {
      mifosXDateFormat: JSON.stringify(dateFormat),
      mifosXLanguage: JSON.stringify({ name: code, code })
    };
    getItem.mockImplementation((key: string) => stored[key] ?? null);
    createClient = jest.fn(() => of({ resourceId: 123 }));
    await TestBed.configureTestingModule({
      imports: [
        CreateClientComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: Router, useValue: { navigate: jest.fn(() => Promise.resolve(true)) } },
        {
          provide: ActivatedRoute,
          useValue: { data: of({ clientTemplate: template, clientAddressFieldConfig: [] }), snapshot: { data: {} } }
        },
        { provide: ClientsService, useValue: { createClient } },
        DatePipe,
        DecimalPipe,
        provideNativeDateAdapter(),
        provideNoopAnimations()
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(CreateClientComponent);
    fixture.detectChanges();
    fixture.componentInstance.clientGeneralForm.patchValue({ officeId: 1, legalFormId: 1 });
    fixture.componentInstance.clientGeneralForm.patchValue({ firstname: 'Ana', lastname: 'Lima' });
    await refresh();
  }

  async function refresh(): Promise<void> {
    fixture.debugElement
      .query(By.directive(ClientFamilyMembersStepComponent))
      .injector.get(ChangeDetectorRef)
      .markForCheck();
    fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function openDialog(): ClientFamilyMemberDialogComponent {
    TestBed.inject(ApplicationRef).tick();
    return TestBed.inject(MatDialog).openDialogs[0].componentInstance;
  }

  async function confirmDialog(): Promise<void> {
    TestBed.inject(ApplicationRef).tick();
    const confirm: HTMLButtonElement = document.querySelector('mat-dialog-actions button[color="primary"]');
    confirm.click();
    await refresh();
  }

  async function addMember(details: { dateOfBirth?: Date } = {}): Promise<void> {
    fixture.componentInstance.clientFamilyMembersStep.addFamilyMember();
    openDialog().familyMemberForm.patchValue({
      firstName: 'Rosa',
      lastName: 'Lima',
      relationshipId: 30,
      genderId: 28,
      ...details
    });
    await confirmDialog();
  }

  function editMember(): ClientFamilyMemberDialogComponent {
    const step = fixture.componentInstance.clientFamilyMembersStep;
    step.editFamilyMember(step.clientFamilyMembers[0], 0);
    return openDialog();
  }

  function shownDate(step: string): string {
    const text = fixture.nativeElement.querySelector(`${step} .family-member p`).textContent;
    return text.split('labels.inputs.Date Of Birth : ')[1].trim();
  }

  function sentMember(): any {
    fixture.componentInstance.submit();
    return (createClient.mock.calls[0][0] as any).familyMembers[0];
  }

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    getItem.mockReset();
    moment.locale('en');
  });

  it.each([
    { dateFormat: 'dd/MM/yyyy', code: 'en', birth: new Date(1990, 2, 5), text: '05/03/1990', sent: '1990-03-05' },
    { dateFormat: 'dd/MM/yyyy', code: 'en', birth: new Date(1990, 2, 15), text: '15/03/1990', sent: '1990-03-15' },
    { dateFormat: 'dd-MM-yy', code: 'en', birth: new Date(1950, 2, 5), text: '05-03-50', sent: '1950-03-05' },
    {
      dateFormat: 'dd MMMM yyyy',
      code: 'fr',
      birth: new Date(1990, 11, 15),
      text: '15 décembre 1990',
      sent: '1990-12-15'
    }
  ])('keeps $text entered with $dateFormat in $code', async ({ dateFormat, code, birth, text, sent }) => {
    await setUp(dateFormat, code);
    await addMember({ dateOfBirth: birth });
    expect(shownDate('mifosx-client-family-members-step')).toBe(text);
    expect(shownDate('mifosx-client-preview-step')).toBe(text);

    expect(editMember().familyMemberForm.value.dateOfBirth).toEqual(birth);
    await confirmDialog();

    expect(shownDate('mifosx-client-family-members-step')).toBe(text);
    expect(sentMember()).toEqual(
      expect.objectContaining({ dateOfBirth: sent, dateFormat: 'yyyy-MM-dd', locale: code })
    );
  });

  it('sends a member without a date of birth', async () => {
    await setUp('dd/MM/yyyy', 'en');
    await addMember();
    expect(shownDate('mifosx-client-family-members-step')).toBe('');

    expect(JSON.parse(JSON.stringify(sentMember()))).toEqual({
      firstName: 'Rosa',
      lastName: 'Lima',
      relationshipId: 30,
      genderId: 28,
      dateFormat: 'yyyy-MM-dd',
      locale: 'en'
    });
  });
});
