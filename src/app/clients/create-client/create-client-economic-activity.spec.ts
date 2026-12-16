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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { ClientDatatableStepComponent } from '../client-stepper/client-datatable-step/client-datatable-step.component';
import { ClientsService } from '../clients.service';
import { EconomicActivityDraftStore } from '../clients-view/economic-activity/economic-activity-draft.store';
import { congruence, failureBody } from '../clients-view/economic-activity/economic-activity.fixtures';
import { CreateClientComponent } from './create-client.component';

const CLIENT = 123;
const ACTIVITY = `/clients/${CLIENT}/economic-activity`;

describe('CreateClientComponent with economic activity', () => {
  let fixture: ComponentFixture<CreateClientComponent>;
  let component: CreateClientComponent;
  let http: HttpTestingController;
  let router: { navigate: jest.Mock };
  let alerts: jest.SpyInstance;
  let createClient: jest.Mock;
  let permissions: string[];
  const original = environment.enableEconomicActivity;

  const template = {
    isAddressEnabled: false,
    datatables: [
      {
        registeredTableName: 'client_socioeconomic_information',
        entitySubType: 'person',
        columnHeaderData: [
          { columnName: 'occupation', columnDisplayType: 'STRING', columnType: 'varchar', isColumnNullable: true },
          { columnName: 'work_phone', columnDisplayType: 'STRING', columnType: 'varchar', isColumnNullable: true },
          { columnName: 'period', columnDisplayType: 'STRING', columnType: 'varchar', isColumnNullable: true }
        ]
      }
    ],
    officeOptions: [{ id: 1, name: 'Head Office' }],
    staffOptions: [] as unknown[],
    savingsProductOptions: [] as unknown[],
    genderOptions: [] as unknown[],
    clientTypeOptions: [] as unknown[],
    clientClassificationOptions: [] as unknown[],
    clientNonPersonConstitutionOptions: [] as unknown[],
    clientNonPersonMainBusinessLineOptions: [] as unknown[],
    clientLegalFormOptions: [{ id: 1, value: 'Person' }]
  };

  function setUp(): void {
    TestBed.configureTestingModule({
      imports: [
        CreateClientComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            data: new BehaviorSubject({ clientTemplate: template, clientAddressFieldConfig: {} }).asObservable(),
            snapshot: { data: {} }
          }
        },
        { provide: ClientsService, useValue: { createClient } },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            server: 'https://bank.example',
            tenantIdentifier: 'default'
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId: 1, sessionId: 's', permissions }) }
        },
        DatePipe,
        DecimalPipe,
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    http = TestBed.inject(HttpTestingController);
    alerts = jest.spyOn(TestBed.inject(AlertService), 'alert');
    fixture = TestBed.createComponent(CreateClientComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    for (const request of http.match('/codes')) request.flush([]);
    Object.defineProperty(component.clientGeneralStep, 'clientGeneralDetails', {
      get: () => ({ firstname: 'Ana', lastname: 'López', officeId: 1, legalFormId: 1, active: true }),
      configurable: true
    });
    Object.defineProperty(component.clientFamilyMembersStep, 'familyMembers', {
      get: () => ({ familyMembers: [] }),
      configurable: true
    });
  }

  function enterActivity(): void {
    component.economicActivityStep?.form.patchValue({
      occupationId: 2271,
      industryClassCode: '211112',
      employerName: 'Pemex',
      workPhone: '5512345678'
    });
    component.economicActivityStep?.form.markAsDirty();
    // The pickers read the entries they were given; those reads are not under test here.
    http.match(() => true).forEach((request) => request.flush({}));
  }

  beforeEach(() => {
    environment.enableEconomicActivity = true;
    permissions = ['ALL_FUNCTIONS'];
    router = { navigate: jest.fn(() => Promise.resolve(true)) };
    createClient = jest.fn(() => of({ resourceId: CLIENT, clientId: CLIENT }));
  });

  afterEach(() => (environment.enableEconomicActivity = original));

  it('offers the step and leaves the replaced legacy columns out of their datatable', () => {
    setUp();
    expect(component.economicActivityStep).toBeDefined();
    const datatable = component.clientDatatables.first as ClientDatatableStepComponent;
    expect(datatable.datatableInputs.map((input: { columnName: string }) => input.columnName)).toEqual(['period']);
  });

  it('keeps legacy columns and hides the step without the update permission', () => {
    permissions = ['READ_CLIENTECONOMICACTIVITY'];
    setUp();
    expect(component.economicActivityStep).toBeUndefined();
    const datatable = component.clientDatatables.first as ClientDatatableStepComponent;
    expect(datatable.datatableInputs).toHaveLength(3);
  });

  it('saves the activity after the client exists and opens the client', () => {
    setUp();
    enterActivity();
    expect(component.hasUnsavedChanges()).toBe(true);
    component.submit();

    const request = http.expectOne({ method: 'PUT', url: ACTIVITY });
    expect(request.request.body).toEqual({
      expectedVersion: 0,
      occupationId: 2271,
      industryClassCode: '211112',
      employerName: 'Pemex',
      seniorityId: null,
      workPhone: '5512345678',
      economicDependents: null
    });
    expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f]{32}$/);
    expect(router.navigate).not.toHaveBeenCalled();
    request.flush({ commandId: 1, resourceId: CLIENT, changes: { version: 1, congruence: congruence() } });

    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        CLIENT
      ],
      expect.anything()
    );
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('opens the activity tab when the new pair needs a congruence review', () => {
    setUp();
    enterActivity();
    component.submit();
    http.expectOne({ method: 'PUT', url: ACTIVITY }).flush({
      commandId: 1,
      resourceId: CLIENT,
      changes: { version: 1, congruence: congruence({ status: 'INCOMPATIBLE', ok: false }) }
    });
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        CLIENT,
        'economic-activity'
      ],
      expect.anything()
    );
    expect(alerts).toHaveBeenCalled();
  });

  it('keeps the draft for the activity tab when the save fails, without creating the client again', () => {
    setUp();
    enterActivity();
    component.submit();
    const request = http.expectOne({ method: 'PUT', url: ACTIVITY });
    const key = request.request.headers.get('Idempotency-Key');
    request.flush(failureBody('error.msg.economic.activity.class.invalid', 400), {
      status: 400,
      statusText: 'Bad Request'
    });

    expect(createClient).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        CLIENT,
        'economic-activity'
      ],
      expect.anything()
    );
    expect(alerts).toHaveBeenCalled();
    const draft = TestBed.inject(EconomicActivityDraftStore).take(CLIENT);
    expect(draft).toEqual(
      expect.objectContaining({
        failure: 'invalid',
        idempotencyKey: key,
        // The draft keeps the exact request its key was sent with.
        request: request.request.body,
        value: expect.objectContaining({ employerName: 'Pemex' })
      })
    );
  });

  it('reports a save waiting for a checker and opens the client', () => {
    setUp();
    enterActivity();
    component.submit();
    http.expectOne({ method: 'PUT', url: ACTIVITY }).flush({ commandId: 9, rollbackTransaction: true });
    expect(alerts).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        CLIENT
      ],
      expect.anything()
    );
  });

  it('does not save the activity of a client waiting for approval', () => {
    createClient = jest.fn(() => of({ commandId: 5, rollbackTransaction: true }));
    setUp();
    enterActivity();
    component.submit();
    http.expectNone({ method: 'PUT', url: ACTIVITY });
    expect(alerts).toHaveBeenCalledTimes(2);
  });

  it('creates the client alone when the step is empty', () => {
    setUp();
    component.submit();
    http.expectNone({ method: 'PUT', url: ACTIVITY });
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../',
        CLIENT
      ],
      expect.anything()
    );
  });

  it('holds the preview step back while only one selection is made', () => {
    setUp();
    component.economicActivityStep?.form.patchValue({ occupationId: 2271 });
    http.match(() => true).forEach((request) => request.flush({}));
    expect(component.economicActivityStep?.form.hasError('selectionIncomplete')).toBe(true);
    expect(component.areFormvalids()).toBe(false);
  });
});
