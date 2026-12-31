/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../../environments/environment';
import { GeneralTabComponent } from './general-tab/general-tab.component';
import { ViewEmployeeComponent } from './view-employee.component';

@Component({ template: 'documents of the employee' })
class DocumentsStubComponent {}

describe('ViewEmployeeComponent', () => {
  const rbacEnabled = environment.productionModeEnableRBAC;

  const open = async (url: string, permissions: string[]): Promise<HTMLElement> => {
    TestBed.configureTestingModule({
      imports: [
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideRouter([
          {
            path: 'employees/:id',
            resolve: {
              employee: () => ({
                firstname: 'Grace',
                lastname: 'Mwangi',
                officeName: 'Head Office',
                isActive: true,
                joiningDate: [
                  2026,
                  12,
                  1
                ]
              })
            },
            children: [
              {
                path: '',
                component: ViewEmployeeComponent,
                children: [
                  { path: '', redirectTo: 'general', pathMatch: 'full' },
                  { path: 'general', component: GeneralTabComponent },
                  { path: 'documents', component: DocumentsStubComponent }
                ]
              }
            ]
          }
        ]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit);
    const harness = await RouterTestingHarness.create(url);
    harness.detectChanges();
    return harness.routeNativeElement;
  };

  const tabs = (page: HTMLElement) =>
    Array.from(page.querySelectorAll('a[mat-tab-link]')).map((tab) => tab.textContent.trim());

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('opens on the details of the employee', async () => {
    const page = await open('/employees/1', ['READ_DOCUMENT']);

    expect(tabs(page)).toEqual([
      'labels.inputs.General',
      'labels.inputs.Documents'
    ]);
    expect(page.textContent).toContain('Grace');
    expect(page.textContent).toContain('Mwangi');
    expect(page.textContent).toContain('01 December 2026');
  });

  it('shows the documents in their own tab', async () => {
    const page = await open('/employees/1/documents', ['READ_DOCUMENT']);

    expect(page.textContent).toContain('documents of the employee');
    expect(page.textContent).not.toContain('Mwangi');
  });

  it('hides the Documents tab from a user who may not read documents', async () => {
    const page = await open('/employees/1', ['READ_STAFF']);

    expect(tabs(page)).toEqual(['labels.inputs.General']);
  });
});
