/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { createRequirementForm } from '../requirements-editor/requirement-form';
import { ServiceCatalogService } from '../service-catalog.service';
import { ServiceFormComponent } from './service-form.component';

const SERVICE = {
  id: 5,
  code: 'REMITTANCE',
  name: 'Remittance',
  description: null as string | null,
  categoryCvId: null as number | null,
  customerInstructions: null as string | null,
  active: true
};
const requirement = (id: number, name: string, displayOrder: number) => ({
  id,
  serviceId: 5,
  requirementType: 'DOCUMENT',
  name,
  description: null as string | null,
  mandatory: true,
  displayOrder,
  documentTypeIds: [] as number[]
});
const failure = (status: number, code = 'error.other') =>
  throwError(
    () => new HttpErrorResponse({ status, error: { userMessageGlobalisationCode: code, defaultUserMessage: 'Why' } })
  );

describe('ServiceFormComponent', () => {
  let fixture: ComponentFixture<ServiceFormComponent>;
  let component: ServiceFormComponent;
  let navigate: jest.SpyInstance;
  let catalog: Record<string, jest.Mock>;

  function create(serviceId?: string): void {
    TestBed.configureTestingModule({
      imports: [
        ServiceFormComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ServiceCatalogService, useValue: catalog },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(serviceId ? { serviceId } : {}) } }
        }
      ]
    });
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(ServiceFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function addRequirement(name: string): void {
    const row = createRequirementForm();
    row.patchValue({ name, requirementType: 'IDENTITY_DOCUMENT' });
    component.requirements.push(row);
    component.form.markAsDirty();
  }

  beforeEach(() => {
    catalog = {
      getCodeLists: jest.fn(() => of({ categories: [], documentTypes: [] })),
      getService: jest.fn(() => of(SERVICE)),
      getRequirements: jest.fn(() =>
        of([
          requirement(1, 'ID', 0),
          requirement(2, 'Folio', 1)
        ])
      ),
      createService: jest.fn(() => of(9)),
      updateService: jest.fn(() => of({})),
      createRequirement: jest.fn(() => of(30)),
      updateRequirement: jest.fn(() => of({})),
      deleteRequirement: jest.fn(() => of({}))
    };
  });

  it('creates a service, then its requirements in order', () => {
    create();
    component.form.patchValue({ code: ' REMITTANCE ', name: 'Remittance' });
    addRequirement('Official ID');
    addRequirement('Folio');

    component.save();

    expect(catalog['createService']).toHaveBeenCalledWith({
      code: 'REMITTANCE',
      name: 'Remittance',
      description: null,
      categoryCvId: null,
      customerInstructions: null,
      active: true
    });
    expect(catalog['createRequirement'].mock.calls).toEqual([
      [
        9,
        expect.objectContaining({ name: 'Official ID', mandatory: true, displayOrder: 0 })
      ],
      [
        9,
        expect.objectContaining({ name: 'Folio', displayOrder: 1 })
      ]
    ]);
    expect(navigate).toHaveBeenCalledWith(['/organization/service-management']);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('sends nothing while a required field holds only spaces', () => {
    create();
    component.form.patchValue({ code: 'X', name: '   ' });

    component.save();

    expect(catalog['createService']).not.toHaveBeenCalled();
    expect(component.form.controls.name.touched).toBe(true);
  });

  it('sends only what changed when editing', () => {
    create('5');
    component.form.patchValue({ name: 'Remittances' });
    component.requirements.at(1).patchValue({ mandatory: false });

    component.save();

    expect(catalog['updateService']).toHaveBeenCalledWith(5, { name: 'Remittances' });
    expect(catalog['updateRequirement'].mock.calls).toEqual([[
        5,
        2,
        { mandatory: false }
      ]]);
    expect(catalog['createRequirement']).not.toHaveBeenCalled();
    expect(catalog['deleteRequirement']).not.toHaveBeenCalled();
  });

  it('saves removals and the new order', () => {
    catalog['getRequirements'].mockReturnValue(
      of([
        requirement(1, 'ID', 0),
        requirement(2, 'Folio', 1),
        requirement(3, 'Bill', 2)
      ])
    );
    create('5');
    component.requirements.removeAt(0);
    const [first] = component.requirements.controls;
    component.requirements.removeAt(0);
    component.requirements.push(first);

    component.save();

    expect(catalog['deleteRequirement'].mock.calls).toEqual([[
        5,
        1
      ]]);
    expect(catalog['updateRequirement'].mock.calls).toEqual([[
        5,
        2,
        { displayOrder: 3 }
      ]]);
    expect(catalog['updateService']).not.toHaveBeenCalled();
  });

  it('finishes saving when a removed requirement is already gone, but not when removing it fails', () => {
    create('5');
    component.requirements.removeAt(0);
    catalog['deleteRequirement'].mockReturnValue(failure(403));
    component.save();
    expect(navigate).not.toHaveBeenCalled();

    catalog['deleteRequirement'].mockReturnValue(failure(404, 'error.msg.service.catalog.requirement.not.found'));
    component.save();
    expect(navigate).toHaveBeenCalled();
  });

  it('does not go to the list when the user leaves before the save has finished', () => {
    create('5');
    component.form.patchValue({ name: 'Remittances' });
    component.form.markAsDirty();
    catalog['updateService'].mockReturnValue(new Subject());

    component.save();
    fixture.destroy();

    expect(navigate).not.toHaveBeenCalled();
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('continues where a failed save stopped, without creating anything twice', () => {
    create();
    component.form.patchValue({ code: 'BILL', name: 'Bill payment' });
    addRequirement('Reference');
    addRequirement('Bill');
    catalog['createRequirement'].mockReturnValueOnce(of(30)).mockReturnValueOnce(failure(400));

    component.save();
    expect(component.notice()).toEqual({ key: 'serviceManagement.errors.partlySaved', detail: 'Why', tone: 'error' });
    expect(navigate).not.toHaveBeenCalled();

    component.save();
    expect(catalog['createService']).toHaveBeenCalledTimes(1);
    expect(
      catalog['createRequirement'].mock.calls.map(
        ([
          ,
          data
        ]) => data.name
      )
    ).toEqual([
      'Reference',
      'Bill',
      'Bill'
    ]);
    expect(navigate).toHaveBeenCalled();
  });

  it.each([
    0,
    502
  ])('blocks another save when status %s leaves the outcome unknown', (status) => {
    create();
    component.form.patchValue({ code: 'BILL', name: 'Bill payment' });
    catalog['createService'].mockReturnValue(failure(status));

    component.save();
    component.save();

    expect(catalog['createService']).toHaveBeenCalledTimes(1);
    expect(component.notice().key).toBe('serviceManagement.errors.outcomeUnknown');
  });

  it.each([
    [
      'duplicate',
      400
    ],
    [
      'immutable',
      403
    ]
  ])('marks the code field when the backend reports a %s code', (name, status) => {
    create('5');
    component.form.patchValue({ code: 'OTHER' });
    catalog['updateService'].mockReturnValue(failure(status, `error.msg.service.catalog.code.${name}`));

    component.save();

    expect(component.form.controls.code.hasError(name)).toBe(true);
    component.form.patchValue({ code: 'REMITTANCE' });
    expect(component.form.valid).toBe(true);
  });

  it('distinguishes a missing service from a failed load', () => {
    catalog['getService'].mockReturnValue(failure(404));
    create('5');
    expect(component.state()).toBe('notFound');

    catalog['getService'].mockReturnValue(failure(500));
    component.load();
    expect(component.state()).toBe('error');
  });

  it('keeps a category it cannot name', () => {
    catalog['getService'].mockReturnValue(of({ ...SERVICE, categoryCvId: 77 }));
    create('5');

    expect(component.categoryOptions()).toEqual([{ id: 77, name: '#77' }]);
  });
});
