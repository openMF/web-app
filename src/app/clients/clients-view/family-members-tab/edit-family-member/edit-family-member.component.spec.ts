/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { EditFamilyMemberComponent } from './edit-family-member.component';

registerLocaleData(localeEN);

describe('EditFamilyMemberComponent', () => {
  let clientsService: { editFamilyMember: jest.Mock };

  function createComponent(dateOfBirth: number[] | string | null, dateFormat = 'dd MMMM yyyy') {
    clientsService = { editFamilyMember: jest.fn(() => of({})) };

    TestBed.configureTestingModule({
      providers: [
        Dates,
        DatePipe,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              clientTemplate: { familyMemberOptions: {} },
              editFamilyMember: {
                id: 47,
                clientId: 12,
                firstName: 'Asha',
                lastName: 'Rao',
                age: 36,
                relationshipId: 1,
                genderId: 2,
                dateOfBirth
              }
            })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ClientsService, useValue: clientsService },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 31), dateFormat, language: { code: 'en' } }
        }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new EditFamilyMemberComponent());
    component.ngOnInit();
    return component;
  }

  function submittedMember(): any {
    return clientsService.editFamilyMember.mock.calls[0][2];
  }

  it.each([
    {
      source: 'an array',
      dateOfBirth: [
        1990,
        5,
        12
      ]
    },
    { source: 'ISO text', dateOfBirth: '1990-05-12' }
  ])('keeps a date of birth read as $source when only another field is changed', ({ dateOfBirth }) => {
    const component = createComponent(dateOfBirth);
    component.editFamilyMemberForm.patchValue({ firstName: 'Usha' });

    component.submit();

    expect(clientsService.editFamilyMember).toHaveBeenCalledWith(12, 47, expect.anything());
    expect(submittedMember()).toEqual(
      expect.objectContaining({
        firstName: 'Usha',
        dateOfBirth: '12 May 1990',
        age: 36,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      })
    );
  });

  it('sends the saved date of birth in the date format of the user', () => {
    const component = createComponent(
      [
        1990,
        5,
        12
      ],
      'dd/MM/yyyy'
    );

    component.submit();

    expect(submittedMember()).toEqual(expect.objectContaining({ dateOfBirth: '12/05/1990', dateFormat: 'dd/MM/yyyy' }));
  });

  it('sends a newly picked date of birth and its age', () => {
    const component = createComponent([
      1990,
      5,
      12
    ]);
    component.editFamilyMemberForm.patchValue({ dateOfBirth: new Date(2000, 0, 31) });

    component.submit();

    expect(submittedMember()).toEqual(expect.objectContaining({ dateOfBirth: '31 January 2000', age: 26 }));
  });

  it('leaves out the date of birth and the age when no date is saved', () => {
    const component = createComponent(null);

    component.submit();

    expect(submittedMember()).not.toHaveProperty('dateOfBirth');
    expect(submittedMember()).not.toHaveProperty('age');
  });
});
