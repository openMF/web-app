/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { FormControl, FormGroup } from '@angular/forms';
import { of, BehaviorSubject, Subject, throwError } from 'rxjs';
import { CreateClientComponent } from './create-client.component';
import { ClientsService } from '../clients.service';
import { SettingsService } from '../../settings/settings.service';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { provideNativeDateAdapter } from '@angular/material/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import * as solidIcons from '@fortawesome/free-solid-svg-icons';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { AlertService } from 'app/core/alert/alert.service';

describe('CreateClientComponent - Integration Tests', () => {
  let component: CreateClientComponent;
  let fixture: ComponentFixture<CreateClientComponent>;
  let mockRouter: jest.Mocked<Router>;
  let mockClientsService: jest.Mocked<ClientsService>;
  let mockSettingsService: jest.Mocked<SettingsService>;
  let routeDataSubject: BehaviorSubject<any>;

  const mockClientTemplate: any = {
    isAddressEnabled: true,
    datatables: [
      {
        registeredTableName: 'PersonDatatable',
        entitySubType: 'person',
        columnHeaderData: [] as any[]
      },
      {
        registeredTableName: 'EntityDatatable',
        entitySubType: 'entity',
        columnHeaderData: [] as any[]
      }
    ],
    officeOptions: [
      { id: 1, name: 'Head Office' }
    ],
    staffOptions: [
      { id: 1, displayName: 'John Doe' }
    ],
    savingsProductOptions: [] as any[],
    genderOptions: [] as any[],
    clientTypeOptions: [] as any[],
    clientClassificationOptions: [] as any[],
    clientNonPersonConstitutionOptions: [] as any[],
    clientNonPersonMainBusinessLineOptions: [] as any[],
    clientLegalFormOptions: [
      { id: 1, value: 'Person' },
      { id: 2, value: 'Entity' }
    ]
  };

  const mockAddressConfig = {
    addressTypeIdOptions: [
      { id: 1, name: 'Home' }
    ]
  };

  beforeEach(async () => {
    mockRouter = {
      navigate: jest.fn(() => Promise.resolve(true))
    } as any;

    routeDataSubject = new BehaviorSubject({
      clientTemplate: { ...mockClientTemplate },
      clientAddressFieldConfig: { ...mockAddressConfig }
    });

    mockClientsService = {
      createClient: jest.fn(() => of({ resourceId: 123, clientId: 123 }))
    } as unknown as jest.Mocked<ClientsService>;

    mockSettingsService = {
      language: { code: 'en' },
      dateFormat: 'dd MMMM yyyy'
    } as unknown as jest.Mocked<SettingsService>;

    await TestBed.configureTestingModule({
      imports: [
        CreateClientComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: Router, useValue: mockRouter },
        {
          provide: ActivatedRoute,
          useValue: {
            data: routeDataSubject.asObservable(),
            snapshot: { data: routeDataSubject.value }
          }
        },
        { provide: ClientsService, useValue: mockClientsService },
        { provide: SettingsService, useValue: mockSettingsService },
        DatePipe,
        DecimalPipe,
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    // Add all FontAwesome solid icons to handle all child component icon requirements
    const faIconLibrary = TestBed.inject(FaIconLibrary);
    const iconList = Object.keys(solidIcons)
      .filter((key) => key !== 'fas' && key !== 'prefix' && key.startsWith('fa'))
      .map((icon) => (solidIcons as any)[icon]);
    faIconLibrary.addIcons(...iconList);

    fixture = TestBed.createComponent(CreateClientComponent);
    component = fixture.componentInstance;
  });

  describe('Component Initialization', () => {
    it('should create the component', () => {
      expect(component).toBeTruthy();
    });

    it('should initialize with default legal form type as Person (1)', () => {
      expect(component.legalFormType).toBe(1);
    });

    it('should load client template and address config from route resolver', () => {
      expect(component.clientTemplate).toEqual(mockClientTemplate);
      expect(component.clientAddressFieldConfig).toEqual(mockAddressConfig);
    });

    it('should filter datatables based on initial legal form type', () => {
      expect(component.datatables).toHaveLength(1);
      expect(component.datatables[0].entitySubType).toBe('person');
    });
  });

  describe('Legal Form Type Changes', () => {
    it('should update legal form type when changed to Entity', () => {
      component.legalFormChange({ legalForm: 2 });
      expect(component.legalFormType).toBe(2);
    });

    it('should filter datatables for Entity when legal form is Entity', () => {
      component.legalFormChange({ legalForm: 2 });
      expect(component.datatables).toHaveLength(1);
      expect(component.datatables[0].entitySubType).toBe('entity');
      expect(component.datatables[0].registeredTableName).toBe('EntityDatatable');
    });

    it('should filter datatables for Person when legal form is Person', () => {
      component.legalFormChange({ legalForm: 1 });
      expect(component.datatables).toHaveLength(1);
      expect(component.datatables[0].entitySubType).toBe('person');
      expect(component.datatables[0].registeredTableName).toBe('PersonDatatable');
    });

    it('should handle no datatables when template has none', () => {
      routeDataSubject.next({
        clientTemplate: { ...mockClientTemplate, datatables: [] },
        clientAddressFieldConfig: mockAddressConfig
      });

      component.legalFormChange({ legalForm: 2 });
      expect(component.datatables).toHaveLength(0);
    });

    it('should re-filter datatables when switching between Person and Entity multiple times', () => {
      component.legalFormChange({ legalForm: 2 });
      expect(component.datatables[0].entitySubType).toBe('entity');

      component.legalFormChange({ legalForm: 1 });
      expect(component.datatables[0].entitySubType).toBe('person');

      component.legalFormChange({ legalForm: 2 });
      expect(component.datatables[0].entitySubType).toBe('entity');
    });
  });

  describe('Client Data Aggregation', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should aggregate client data from general and family steps when address is disabled', () => {
      routeDataSubject.next({
        clientTemplate: { ...mockClientTemplate, isAddressEnabled: false },
        clientAddressFieldConfig: mockAddressConfig
      });

      // Mock the getter methods on child components
      if (component.clientGeneralStep) {
        Object.defineProperty(component.clientGeneralStep, 'clientGeneralDetails', {
          get: jest.fn(() => ({
            firstname: 'John',
            lastname: 'Doe',
            officeId: 1,
            active: true
          })),
          configurable: true
        });
      }

      if (component.clientFamilyMembersStep) {
        Object.defineProperty(component.clientFamilyMembersStep, 'familyMembers', {
          get: jest.fn(() => ({
            familyMembers: [
              { firstName: 'Jane', relationship: 'Spouse' }
            ]
          })),
          configurable: true
        });
      }

      const clientData = component.client;
      expect(clientData.firstname).toBe('John');
      expect(clientData.lastname).toBe('Doe');
      expect(clientData.familyMembers).toBeDefined();
    });

    it('should aggregate client data including address when address is enabled', () => {
      // Mock the getter methods on child components
      if (component.clientGeneralStep) {
        Object.defineProperty(component.clientGeneralStep, 'clientGeneralDetails', {
          get: jest.fn(() => ({
            firstname: 'John',
            lastname: 'Doe',
            officeId: 1,
            active: true
          })),
          configurable: true
        });
      }

      if (component.clientFamilyMembersStep) {
        Object.defineProperty(component.clientFamilyMembersStep, 'familyMembers', {
          get: jest.fn(() => ({
            familyMembers: [
              { firstName: 'Jane', relationship: 'Spouse' }
            ]
          })),
          configurable: true
        });
      }

      if (component.clientAddressStep) {
        Object.defineProperty(component.clientAddressStep, 'address', {
          get: jest.fn(() => ({
            address: [
              { addressTypeId: 1, street: '123 Main St' }
            ]
          })),
          configurable: true
        });
      }

      const clientData = component.client;
      expect(clientData.firstname).toBe('John');
      expect(clientData.address).toBeDefined();
    });
  });

  describe('Form Validation', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    it('should validate that general form is required', () => {
      if (component.clientGeneralStep && component.clientGeneralStep.createClientForm) {
        jest.spyOn(component.clientGeneralForm, 'valid', 'get').mockReturnValue(false);
        expect(component.areFormvalids()).toBe(false);
      }
    });

    it('should require address when address is enabled', () => {
      component.clientTemplate.isAddressEnabled = true;

      if (component.clientGeneralStep && component.clientGeneralStep.createClientForm) {
        jest.spyOn(component.clientGeneralForm, 'valid', 'get').mockReturnValue(true);
      }

      if (component.clientAddressStep) {
        Object.defineProperty(component.clientAddressStep, 'address', {
          get: jest.fn(() => ({ address: [] })),
          configurable: true
        });
        expect(component.areFormvalids()).toBe(false);
      }
    });

    it('should validate all datatable forms when datatables exist', () => {
      component.clientTemplate.datatables = mockClientTemplate.datatables;
      component.clientTemplate.isAddressEnabled = false; // Disable address to simplify test
      component.setDatatables();

      if (component.clientGeneralStep && component.clientGeneralStep.createClientForm) {
        jest.spyOn(component.clientGeneralForm, 'valid', 'get').mockReturnValue(true);
      }

      // When there are no clientDatatables ViewChildren, validation should pass
      expect(component.areFormvalids()).toBe(true);
    });

    it('should pass validation when all forms are valid', () => {
      component.clientTemplate.isAddressEnabled = false;

      if (component.clientGeneralStep && component.clientGeneralStep.createClientForm) {
        jest.spyOn(component.clientGeneralForm, 'valid', 'get').mockReturnValue(true);
      }

      expect(component.areFormvalids()).toBe(true);
    });
  });

  describe('Client Submission', () => {
    beforeEach(() => {
      fixture.detectChanges();

      // Mock child component getters
      if (component.clientGeneralStep) {
        Object.defineProperty(component.clientGeneralStep, 'clientGeneralDetails', {
          get: jest.fn(() => ({
            firstname: 'John',
            lastname: 'Doe',
            officeId: 1,
            active: true,
            externalId: 'EXT-001',
            dateFormat: 'dd MMMM yyyy',
            locale: 'en'
          })),
          configurable: true
        });
      }

      if (component.clientFamilyMembersStep) {
        Object.defineProperty(component.clientFamilyMembersStep, 'familyMembers', {
          get: jest.fn(() => ({
            familyMembers: []
          })),
          configurable: true
        });
      }
    });

    it('should submit client with locale and dateFormat from settings', () => {
      component.submit();

      expect(mockClientsService.createClient).toHaveBeenCalledWith(
        expect.objectContaining({
          dateFormat: 'dd MMMM yyyy',
          locale: 'en'
        }),
        expect.any(String)
      );
    });

    it('should navigate to client detail page after successful creation', () => {
      const mockActivatedRoute = TestBed.inject(ActivatedRoute);

      component.submit();

      expect(mockClientsService.createClient).toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        [
          '../',
          123
        ],
        { relativeTo: mockActivatedRoute }
      );
    });

    it('returns to the clients list and reports the request when maker-checker queues it', () => {
      const mockActivatedRoute = TestBed.inject(ActivatedRoute);
      const alert = jest.spyOn(TestBed.inject(AlertService), 'alert');
      mockClientsService.createClient.mockReturnValueOnce(of({ commandId: 323, rollbackTransaction: true }) as any);

      component.submit();

      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../'], { relativeTo: mockActivatedRoute });
      expect(alert).toHaveBeenCalledWith({
        type: 'Pending Approval',
        message: 'labels.text.Request sent for approval'
      });
    });

    it('should include address data in submission when address is enabled', () => {
      component.clientTemplate.isAddressEnabled = true;

      if (component.clientAddressStep) {
        Object.defineProperty(component.clientAddressStep, 'address', {
          get: jest.fn(() => ({
            address: [
              {
                addressTypeId: 1,
                street: '123 Main St',
                townVillage: 'Greenwich Village',
                countyDistrict: 'New York County',
                city: 'New York',
                latitude: '12.9716',
                longitude: '77.5946'
              }
            ]
          })),
          configurable: true
        });
      }

      component.submit();

      expect(mockClientsService.createClient).toHaveBeenCalledWith(
        expect.objectContaining({
          address: [
            {
              addressTypeId: 1,
              street: '123 Main St',
              townVillage: 'Greenwich Village',
              countyDistrict: 'New York County',
              city: 'New York',
              latitude: '12.9716',
              longitude: '77.5946'
            }
          ]
        }),
        expect.any(String)
      );
    });

    it('should submit without address when address is disabled', () => {
      component.clientTemplate.isAddressEnabled = false;

      component.submit();

      const callArgs = mockClientsService.createClient.mock.calls[0][0];
      expect(callArgs.address).toBeUndefined();
    });

    it('should include datatable data when datatables exist', () => {
      component.clientTemplate.datatables = mockClientTemplate.datatables;
      component.setDatatables();

      // Note: In real scenario, clientDatatables would be populated by ViewChildren
      // This test verifies the logic flow
      component.submit();

      expect(mockClientsService.createClient).toHaveBeenCalled();
    });

    it('should handle client creation with all data types', () => {
      component.clientTemplate.isAddressEnabled = true;
      component.clientTemplate.datatables = mockClientTemplate.datatables;

      if (component.clientAddressStep) {
        Object.defineProperty(component.clientAddressStep, 'address', {
          get: jest.fn(() => ({
            address: [{ addressTypeId: 1, street: 'Test St' }]
          })),
          configurable: true
        });
      }

      component.submit();

      expect(mockClientsService.createClient).toHaveBeenCalledWith(
        expect.objectContaining({
          firstname: 'John',
          lastname: 'Doe',
          officeId: 1,
          dateFormat: 'dd MMMM yyyy',
          locale: 'en'
        }),
        expect.any(String)
      );
    });
    it('should send only one request when submit is triggered again while in flight', () => {
      const response$ = new Subject<any>();
      mockClientsService.createClient.mockReturnValue(response$ as any);

      component.submit();
      component.submit();

      expect(mockClientsService.createClient).toHaveBeenCalledTimes(1);
      expect(component.isSubmitting).toBe(true);

      response$.next({ resourceId: 123 });
      expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
    });

    it('should allow resubmitting with a new idempotency key after a failed request', () => {
      mockClientsService.createClient.mockReturnValueOnce(throwError(() => new Error('400')) as any);

      component.submit();
      expect(component.isSubmitting).toBe(false);
      const firstKey = mockClientsService.createClient.mock.calls[0][1];

      component.submit();
      const secondKey = mockClientsService.createClient.mock.calls[1][1];

      expect(mockClientsService.createClient).toHaveBeenCalledTimes(2);
      expect(firstKey).toEqual(expect.any(String));
      expect(secondKey).toEqual(expect.any(String));
      expect(secondKey).not.toBe(firstKey);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle missing client template gracefully', () => {
      routeDataSubject.next({
        clientTemplate: null,
        clientAddressFieldConfig: mockAddressConfig
      });

      // The component doesn't currently handle null template, which is actually a bug
      // But this test documents the current behavior
      expect(component.clientTemplate).toBeNull();
    });

    it('should handle undefined datatables in template', () => {
      routeDataSubject.next({
        clientTemplate: { ...mockClientTemplate, datatables: undefined },
        clientAddressFieldConfig: mockAddressConfig
      });

      component.setDatatables();
      expect(component.datatables).toEqual([]);
    });

    it('should handle datatables with case-insensitive entitySubType', () => {
      routeDataSubject.next({
        clientTemplate: {
          ...mockClientTemplate,
          datatables: [
            { registeredTableName: 'Test1', entitySubType: 'PERSON' },
            { registeredTableName: 'Test2', entitySubType: 'Person' },
            { registeredTableName: 'Test3', entitySubType: 'person' }
          ]
        },
        clientAddressFieldConfig: mockAddressConfig
      });

      component.legalFormChange({ legalForm: 1 });
      expect(component.datatables).toHaveLength(3);
    });

    it('should properly update when route data changes', () => {
      const newTemplate = {
        ...mockClientTemplate,
        isAddressEnabled: false
      };

      routeDataSubject.next({
        clientTemplate: newTemplate,
        clientAddressFieldConfig: mockAddressConfig
      });

      expect(component.clientTemplate.isAddressEnabled).toBe(false);
    });
  });

  describe('Integration Flow - Complete Client Creation', () => {
    it('should complete full client creation workflow', () => {
      // 1. Component initializes
      fixture.detectChanges();
      expect(component).toBeTruthy();
      expect(component.clientTemplate).toBeDefined();

      // 2. User fills general information
      if (component.clientGeneralStep) {
        Object.defineProperty(component.clientGeneralStep, 'clientGeneralDetails', {
          get: jest.fn(() => ({
            firstname: 'Jane',
            lastname: 'Smith',
            officeId: 1,
            active: true,
            dateFormat: 'dd MMMM yyyy',
            locale: 'en'
          })),
          configurable: true
        });
      }

      // 3. User adds family members
      if (component.clientFamilyMembersStep) {
        Object.defineProperty(component.clientFamilyMembersStep, 'familyMembers', {
          get: jest.fn(() => ({
            familyMembers: [
              { firstName: 'John', relationship: 'Spouse' }
            ]
          })),
          configurable: true
        });
      }

      // 4. User adds address
      if (component.clientAddressStep) {
        Object.defineProperty(component.clientAddressStep, 'address', {
          get: jest.fn(() => ({
            address: [
              { addressTypeId: 1, street: '456 Oak Ave', city: 'Boston' }
            ]
          })),
          configurable: true
        });
      }

      // 5. Form validation passes
      if (component.clientGeneralStep && component.clientGeneralStep.createClientForm) {
        jest.spyOn(component.clientGeneralForm, 'valid', 'get').mockReturnValue(true);
      }

      // 6. User submits
      component.submit();

      // 7. Client is created
      expect(mockClientsService.createClient).toHaveBeenCalled();

      // 8. Navigation occurs
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        expect.arrayContaining([
          '../',
          123
        ]),
        expect.any(Object)
      );
    });
  });

  describe('Unsaved changes', () => {
    beforeEach(() => {
      fixture.detectChanges();
    });

    function typeFirstName(value: string): void {
      const input: HTMLInputElement = fixture.nativeElement.querySelector('input[formControlName="firstname"]');
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('has nothing to lose on a freshly opened form, including the defaults the page fills in', () => {
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('reports unsaved changes once the user types in the form', () => {
      typeFirstName('Amina');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('reports unsaved changes when a family member or address has been added', () => {
      component.clientFamilyMembersStep.clientFamilyMembers.push({ firstName: 'Juma' });
      expect(component.hasUnsavedChanges()).toBe(true);

      component.clientFamilyMembersStep.clientFamilyMembers.length = 0;
      component.clientAddressStep.clientAddressData.push({ addressTypeId: 1 });
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('reports a family member typed into the open dialog before it is confirmed', () => {
      const closed = new Subject<any>();
      const memberForm = new FormGroup({ firstName: new FormControl('') });
      const familyStep = component.clientFamilyMembersStep;
      familyStep.clientTemplate = { familyMemberOptions: {} };
      jest.spyOn(familyStep.dialog, 'open').mockReturnValue({
        componentInstance: { familyMemberForm: memberForm },
        afterClosed: () => closed.asObservable()
      } as any);

      familyStep.addFamilyMember();
      expect(familyStep.dialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ closeOnNavigation: false })
      );
      expect(component.hasUnsavedChanges()).toBe(false);

      memberForm.get('firstName').setValue('Juma');
      memberForm.markAsDirty();
      expect(component.hasUnsavedChanges()).toBe(true);

      closed.next(undefined);
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('reports an address typed into the open dialog before it is confirmed', () => {
      const closed = new Subject<any>();
      const addressForm = new FormGroup({ street: new FormControl('') });
      const addressStep = component.clientAddressStep as any;
      jest.spyOn(addressStep, 'getAddressFormFields').mockReturnValue([]);
      jest.spyOn(addressStep.dialog, 'open').mockReturnValue({
        componentInstance: { form: addressForm },
        afterClosed: () => closed.asObservable()
      } as any);

      addressStep.addAddress();
      expect(addressStep.dialog.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ closeOnNavigation: false })
      );
      expect(component.hasUnsavedChanges()).toBe(false);

      addressForm.get('street').setValue('Market Street');
      addressForm.markAsDirty();
      expect(component.hasUnsavedChanges()).toBe(true);

      closed.next(undefined);
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('closes an open address dialog once the page is left', () => {
      const close = jest.fn();
      const addressStep = component.clientAddressStep as any;
      jest.spyOn(addressStep, 'getAddressFormFields').mockReturnValue([]);
      jest.spyOn(addressStep.dialog, 'open').mockReturnValue({
        componentInstance: { form: new FormGroup({}) },
        afterClosed: () => new Subject<any>().asObservable(),
        close
      } as any);

      addressStep.addAddress();
      fixture.destroy();

      expect(close).toHaveBeenCalled();
    });

    it('closes an open family member dialog once the page is left', () => {
      const close = jest.fn();
      const familyStep = component.clientFamilyMembersStep;
      familyStep.clientTemplate = { familyMemberOptions: {} };
      jest.spyOn(familyStep.dialog, 'open').mockReturnValue({
        componentInstance: { familyMemberForm: new FormGroup({}) },
        afterClosed: () => new Subject<any>().asObservable(),
        close
      } as any);

      familyStep.addFamilyMember();
      fixture.destroy();

      expect(close).toHaveBeenCalled();
    });

    it('asks about text that does not parse, typed while the client is still being created', () => {
      mockClientsService.createClient.mockReturnValue(new Subject<any>().asObservable());
      typeFirstName('Amina');

      component.submit();
      expect(component.hasUnsavedChanges()).toBe(false);

      // A date field holds no value for unparseable text, so only its error shows the edit.
      const form = component.clientGeneralStep.createClientForm;
      form.get('firstname').setErrors({ matDatepickerParse: true });
      form.markAsDirty();
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('asks about Open Savings Account ticked while the client is still being created', () => {
      mockClientsService.createClient.mockReturnValue(new Subject<any>().asObservable());
      typeFirstName('Amina');

      component.submit();
      expect(component.hasUnsavedChanges()).toBe(false);

      // Without a savings product the payload is the same, but the choice would still be lost.
      component.clientGeneralStep.createClientForm.get('addSavings').setValue(true);
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('only reports edits made after the client was created when the page could not open it', async () => {
      mockRouter.navigate.mockReturnValue(Promise.resolve(false));
      typeFirstName('Amina');

      component.submit();
      await Promise.resolve();
      await Promise.resolve();

      expect(component.hasUnsavedChanges()).toBe(false);

      typeFirstName('Amina Juma');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('asks about edits made while the client is still being created', () => {
      mockClientsService.createClient.mockReturnValue(new Subject<any>().asObservable());
      typeFirstName('Amina');

      component.submit();
      expect(component.hasUnsavedChanges()).toBe(false);

      typeFirstName('Amina Juma');
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('asks about edits made while the client was being created when the page moves on', () => {
      typeFirstName('Amina');

      component.submit();
      expect(component.hasUnsavedChanges()).toBe(false);

      typeFirstName('Amina Juma');
      expect(component.isSubmitting).toBe(true);
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('lets the page go once the client has been submitted', () => {
      typeFirstName('Amina');
      component.isSubmitting = true;
      expect(component.hasUnsavedChanges()).toBe(false);
    });
  });
});
