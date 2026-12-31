/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { environment } from 'environments/environment';
import { ServiceCatalogService } from '../service-catalog.service';
import { ServiceListComponent } from './service-list.component';

const service = (id: number, code: string, name: string, active: boolean, categoryCvId: number | null = null) => ({
  id,
  code,
  name,
  active,
  categoryCvId,
  description: null as string | null,
  customerInstructions: null as string | null
});
const REMITTANCE = service(1, 'REM', 'Remisión', true, 40);
const BILL = service(2, 'BILL', 'Bill payment', false);
const failure = (status: number, code?: string) =>
  throwError(() => new HttpErrorResponse({ status, error: { userMessageGlobalisationCode: code } }));

describe('ServiceListComponent', () => {
  const rbac = environment.productionModeEnableRBAC;
  let fixture: ComponentFixture<ServiceListComponent>;
  let component: ServiceListComponent;
  let catalog: Record<string, jest.Mock>;
  let dialog: { open: jest.Mock };

  function create(permissions = ['ALL_FUNCTIONS']): void {
    TestBed.configureTestingModule({
      imports: [
        ServiceListComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ServiceCatalogService, useValue: catalog },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).overrideProvider(MatDialog, { useValue: dialog });
    fixture = TestBed.createComponent(ServiceListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }
  const text = () => {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent;
  };
  const shown = () => component.filteredServices().map((item) => item.code);

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    catalog = {
      getCodeLists: jest.fn(() => of({ categories: [{ id: 40, name: 'Transfers', active: true }], documentTypes: [] })),
      getServices: jest.fn(() =>
        of([
          REMITTANCE,
          BILL
        ])
      ),
      getRequirements: jest.fn((id: number) => (id === 1 ? of([{}]) : failure(500))),
      setActive: jest.fn(() => of({})),
      deleteService: jest.fn(() => of({}))
    };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of({ confirm: true, delete: true }) })) };
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbac;
  });

  it('lists services with their category and requirement count', () => {
    create();

    expect(text()).toContain('Remisión');
    expect(text()).toContain('Transfers');
    expect(component.requirementCounts()).toEqual({ 1: 1, 2: null });
  });

  it('filters by code or name ignoring accents, by category and by status', () => {
    create();

    component.filters.patchValue({ search: 'remision' });
    expect(shown()).toEqual(['REM']);
    component.filters.patchValue({ search: 'bill' });
    expect(shown()).toEqual(['BILL']);
    component.filters.patchValue({ search: '', category: 40 });
    expect(shown()).toEqual(['REM']);
    component.filters.patchValue({ category: null, status: 'INACTIVE' });
    expect(shown()).toEqual(['BILL']);
  });

  it('deactivates and activates after confirmation', () => {
    create();

    component.changeStatus(REMITTANCE);
    component.changeStatus(BILL);

    expect(catalog['setActive'].mock.calls).toEqual([
      [
        1,
        false
      ],
      [
        2,
        true
      ]
    ]);
    expect(catalog['getServices']).toHaveBeenCalledTimes(3);
  });

  it('changes nothing when the dialog is cancelled', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });
    create();

    component.changeStatus(REMITTANCE);
    component.delete(REMITTANCE);

    expect(catalog['setActive']).not.toHaveBeenCalled();
    expect(catalog['deleteService']).not.toHaveBeenCalled();
  });

  it('offers to deactivate a service that cannot be deleted because it is in use', () => {
    catalog['deleteService'].mockReturnValue(failure(403, 'error.msg.service.catalog.in.use'));
    create();

    component.delete(REMITTANCE);

    expect(dialog.open).toHaveBeenLastCalledWith(ConfirmationDialogComponent, {
      data: expect.objectContaining({ dialogContext: 'serviceManagement.dialogs.deactivateInstead' })
    });
    expect(catalog['setActive']).toHaveBeenCalledWith(1, false);
    expect(component.notice().tone).toBe('success');
  });

  it('explains why an inactive service in use cannot be deleted', () => {
    catalog['deleteService'].mockReturnValue(failure(403, 'error.msg.service.catalog.in.use'));
    create();

    component.delete(BILL);

    expect(catalog['setActive']).not.toHaveBeenCalled();
    expect(component.notice().key).toBe('serviceManagement.notices.inUseInactive');
  });

  it.each([
    0,
    502
  ])('reads the list again when status %s leaves the outcome of a change unknown', (status) => {
    catalog['deleteService'].mockReturnValue(failure(status));
    create();
    catalog['getServices'].mockReturnValue(of([BILL]));

    component.delete(REMITTANCE);

    expect(component.notice()).toEqual({ key: 'serviceManagement.errors.changeUnknown', tone: 'error' });
    expect(shown()).toEqual(['BILL']);
  });

  it('keeps the list when the server refuses a change', () => {
    catalog['setActive'].mockReturnValue(failure(403));
    create();

    component.changeStatus(REMITTANCE);

    expect(component.notice().key).toBe('serviceManagement.errors.change');
    expect(catalog['getServices']).toHaveBeenCalledTimes(1);
  });

  it('offers no changes to a user who may only read', () => {
    create(['READ_SERVICECATALOG']);

    expect(component.displayedColumns).not.toContain('actions');
    expect(text()).not.toContain('serviceManagement.createTitle');
  });

  it('says so when the server has no service catalog, and lets a failed load be retried', () => {
    catalog['getServices'].mockReturnValueOnce(failure(404)).mockReturnValueOnce(failure(500));
    create();
    expect(text()).toContain('serviceManagement.states.unavailable');

    component.load();
    expect(text()).toContain('serviceManagement.errors.load');

    component.retry();
    expect(text()).toContain('Bill payment');
  });
});
