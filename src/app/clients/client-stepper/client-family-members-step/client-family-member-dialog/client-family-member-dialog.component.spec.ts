/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import 'moment/locale/fr';

import { ClientFamilyMemberDialogComponent } from './client-family-member-dialog.component';

describe('ClientFamilyMemberDialogComponent', () => {
  beforeEach(() =>
    (localStorage.getItem as jest.Mock).mockImplementation((key: string) =>
      key === 'mifosXLanguage'
        ? JSON.stringify({ name: 'English', code: 'en' })
        : key === 'mifosXDateFormat'
          ? JSON.stringify('dd MMMM yyyy')
          : null
    )
  );

  afterEach(() => (localStorage.getItem as jest.Mock).mockReset());

  const openToEdit = (member: any) => {
    TestBed.configureTestingModule({
      imports: [
        ClientFamilyMemberDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        { provide: MatDialogRef, useValue: { close: jest.fn() } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            context: 'Edit',
            member,
            options: {
              relationshipIdOptions: [],
              genderIdOptions: [],
              professionIdOptions: [],
              maritalStatusIdOptions: []
            }
          }
        }
      ]
    });
    const fixture = TestBed.createComponent(ClientFamilyMemberDialogComponent);
    fixture.detectChanges();
    return fixture.componentInstance.familyMemberForm.get('dateOfBirth').value;
  };

  it('reads a date of birth written in dd/MM/yyyy with that format', () => {
    expect(
      openToEdit({ firstName: 'Rosa', dateOfBirth: '05/03/1990', dateFormat: 'dd/MM/yyyy', locale: 'en' })
    ).toEqual(new Date(1990, 2, 5));
  });

  it('reads a date of birth written in French', () => {
    expect(
      openToEdit({ firstName: 'Rosa', dateOfBirth: '15 décembre 1990', dateFormat: 'dd MMMM yyyy', locale: 'fr' })
    ).toEqual(new Date(1990, 11, 15));
  });
});
