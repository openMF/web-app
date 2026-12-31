/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Dates } from 'app/core/utils/dates';
import { DatePipe, Location } from '@angular/common';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { environment } from 'environments/environment';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OfficeDisabledService } from 'app/core/http/office-disabled.service';
import { provideNativeDateAdapter } from '@angular/material/core';
import { SettingsService } from 'app/settings/settings.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { OrganizationService } from '../organization.service';
import { OfficeTreeService } from './office-tree-service.service';
import { PendingOfficeTypeService } from './pending-office-type.service';
import { OfficesComponent } from './offices.component';
import { CreateOfficeComponent } from './create-office/create-office.component';
import { EditOfficeComponent } from './edit-office/edit-office.component';
import { BranchBannerComponent } from './branch-banner.component';
import { ViewOfficeComponent } from './view-office/view-office.component';
import { GeneralTabComponent } from './view-office/general-tab/general-tab.component';
import { AddressTabComponent } from './view-office/address-tab/address-tab.component';
import { SchedulesTabComponent } from './view-office/schedules-tab/schedules-tab.component';
import { ServicesTabComponent } from './view-office/services-tab/services-tab.component';
import { StatusHistoryComponent } from './view-office/change-history-tab/status-history.component';

describe('Office operations', () => {
  const rbac = environment.productionModeEnableRBAC;
  let permissions: string[];
  const head = { id: 1, name: 'Head office', hierarchy: '.' };
  const branch = { id: 2, name: 'Market', parentId: 1, hierarchy: '.2.', officeType: 'MOBILE', status: 'DISABLED' };
  let office: any;
  const profile = { officeId: 2, status: 'ACTIVE', officeType: 'MOBILE' };
  const api = {
    getOfficeProfile: jest.fn(),
    getLoanOffice: jest.fn(),
    getOfficeStatusHistory: jest.fn(),
    getOfficeCommand: jest.fn(),
    createOffice: jest.fn(),
    setOfficeType: jest.fn(),
    updateOffice: jest.fn()
  };
  beforeEach(() => {
    const storage = new Map<string, string>();
    jest.mocked(localStorage.getItem).mockImplementation((key) => storage.get(key) ?? null);
    jest.mocked(localStorage.setItem).mockImplementation((key, value) => storage.set(key, value));
    jest.mocked(localStorage.removeItem).mockImplementation((key) => storage.delete(key));
    Object.values(api).forEach((mock) => mock.mockReset());
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_OFFICE'];
    office = { ...branch, openingDate: [
        2026,
        1,
        1
      ], allowedParents: [] };
    profile.status = 'ACTIVE';
    api.getOfficeProfile.mockReturnValue(of(profile));
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
            data: of({ offices: [
                head,
                branch
              ], officeTemplate: office }),
            parent: { paramMap: of(convertToParamMap({ officeId: '2' })), data: of({ office }) }
          }
        },
        { provide: MatDialog, useValue: {} },
        { provide: ViewOfficeComponent, useValue: { profile: () => profile } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'yyyy-MM-dd' } },
        provideNativeDateAdapter(),
        { provide: OrganizationService, useValue: api },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ authenticated: true, permissions, officeId: 1, userId: 9 }) }
        },
        { provide: PopoverService, useValue: {} },
        { provide: ConfigurationWizardService, useValue: {} }
      ]
    });
  });
  afterEach(() => {
    jest.mocked(localStorage.getItem).mockReset();
    jest.mocked(localStorage.setItem).mockReset();
    jest.mocked(localStorage.removeItem).mockReset();
    environment.productionModeEnableRBAC = rbac;
  });

  it.each([
    [
      'ACTIVE',
      'DISABLE_OFFICE',
      'branch.disable'
    ],
    [
      'DISABLED',
      'ENABLE_OFFICE',
      'branch.enable'
    ],
    [
      'ACTIVE',
      'ENABLE_OFFICE',
      ''
    ],
    [
      'DISABLED',
      'DISABLE_OFFICE',
      ''
    ],
    [
      'ACTIVE',
      'HEAD',
      ''
    ]
  ])('renders only permitted actions for %s with %s', (status, permission, expected) => {
    profile.status = status;
    if (permission === 'HEAD') {
      delete office.parentId;
      permission = 'DISABLE_OFFICE';
    }
    permissions.push(permission);
    TestBed.overrideComponent(GeneralTabComponent, { remove: { imports: [
          AddressTabComponent,
          ServicesTabComponent,
          SchedulesTabComponent
        ] }, add: { schemas: [NO_ERRORS_SCHEMA] } });
    const fixture = TestBed.createComponent(GeneralTabComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('section button');
    expect(button?.textContent.trim() ?? '').toBe(expected);
  });

  it('combines name, type and status while retaining tree ancestors', () => {
    const list = TestBed.createComponent(OfficesComponent).componentInstance;
    list.ngOnInit();
    list.searchControl.setValue('MARK');
    list.statusFilter.setValue('DISABLED');
    list.typeFilter.setValue('MOBILE');
    expect(list.dataSource.data.map((n) => n.id)).toEqual([2]);
    expect(list.treeRows.map((row) => row.node.id)).toEqual([
      1,
      2
    ]);
    list.typeFilter.setValue('FIXED');
    expect(list.treeRows).toEqual([]);
    expect(list.dataSource.data).toEqual([]);
  });

  it('keeps legacy offices searchable without invented lifecycle values or stale filters', () => {
    const fixture = TestBed.createComponent(OfficesComponent);
    const list = fixture.componentInstance;
    list.ngOnInit();
    list.statusFilter.setValue('DISABLED');
    list.typeFilter.setValue('MOBILE');
    list.searchControl.setValue('Head');
    fixture.debugElement.injector.get(OfficeTreeService).initialize([head]);
    expect(list.lifecycleUnavailable).toBe(true);
    expect(list.dataSource.data.map((node) => node.id)).toEqual([1]);
    expect(list.treeRows[0].node.status).toBeUndefined();
    expect(list.treeRows[0].node.officeType).toBeUndefined();
  });

  it('routes a partial create back to edit after reload', () => {
    jest.spyOn(TestBed.inject(ActivatedRoute).snapshot.queryParamMap, 'get').mockReturnValue('7');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    component.ngOnInit();
    component.submit();
    expect(navigate).toHaveBeenCalledWith(
      [
        '../',
        7,
        'edit'
      ],
      expect.objectContaining({ replaceUrl: true })
    );
    expect(api.createOffice).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    2
  ])('stops a queued create before writing the profile (resource %s)', (resourceId) => {
    const approval = jest.spyOn(TestBed.inject(PendingApprovalService), 'handle').mockReturnValue(true);
    const response = { rollbackTransaction: true, resourceId, commandId: 19 };
    api.createOffice.mockReturnValue(of(response));
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Market', parentId: 1, openingDate: '2026-01-01', officeType: 'MOBILE' });
    component.submit();
    expect(approval).toHaveBeenCalledWith(response, ['../'], expect.anything());
    expect(TestBed.inject(PendingOfficeTypeService).list()).toContainEqual({ commandId: 19, type: 'MOBILE' });
    expect(component.createdId).toBeUndefined();
    expect(api.setOfficeType).not.toHaveBeenCalled();
    expect(component.error()).toBe('');
  });

  it('allows disbursement when the profile endpoint returns a plain 404', () => {
    api.getLoanOffice.mockReturnValue(of(2));
    api.getOfficeProfile.mockReturnValue(throwError(() => ({ status: 404, error: 'Not Found' })));
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('loanId', '8');
    fixture.detectChanges();
    expect(api.getOfficeProfile).toHaveBeenCalledWith(2);
    expect(fixture.componentInstance.blocked()).toBe(false);
  });

  it('leaves the office type untouched when details are queued for approval', () => {
    const approval = jest.spyOn(TestBed.inject(PendingApprovalService), 'handle').mockReturnValue(true);
    api.updateOffice.mockReturnValue(of({ rollbackTransaction: true, commandId: 19 }));
    const component = TestBed.createComponent(EditOfficeComponent).componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Updated market', officeType: 'FIXED', confirmFixed: true });
    component.submit();
    expect(approval).toHaveBeenCalled();
    expect(component.savedDetails()).toBe(false);
    expect(TestBed.inject(PendingOfficeTypeService).list()).toContainEqual({
      commandId: 19,
      type: 'FIXED',
      officeId: 2
    });
    expect(api.setOfficeType).not.toHaveBeenCalled();
  });

  it('resumes only the approved office and saves the requested type without repeating details', () => {
    const pending = TestBed.inject(PendingOfficeTypeService);
    permissions.push('READ_AUDIT');
    pending.remember(19, 'MOBILE');
    const item = pending.list()[0];
    const audit = { id: 19, actionName: 'CREATE', entityName: 'OFFICE', processingResult: 'Processed', resourceId: 2 };
    expect(pending.verify(item, pending.key, { ...audit, processingResult: 'Awaiting approval' })).toBeNull();
    expect(pending.verify(item, pending.key, { ...audit, id: 20 })).toBeNull();
    expect(pending.verify(item, pending.key + 'old', audit)).toBeNull();
    api.getOfficeCommand.mockReturnValue(of(audit));
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const directory = TestBed.createComponent(OfficesComponent).componentInstance;
    directory.resume(item);
    expect(navigate).toHaveBeenCalledWith(
      [
        2,
        'edit'
      ],
      expect.objectContaining({ queryParams: { officeTypeCommand: 19 } })
    );
    expect(api.getOfficeCommand).toHaveBeenCalledTimes(1);
    jest.spyOn(TestBed.inject(ActivatedRoute).snapshot.queryParamMap, 'get').mockReturnValue('19');
    api.getOfficeProfile.mockReturnValue(of({ ...profile, officeType: 'FIXED' }));
    api.setOfficeType.mockReturnValue(of({}));
    const component = TestBed.createComponent(EditOfficeComponent).componentInstance;
    component.ngOnInit();
    expect(api.getOfficeCommand).toHaveBeenCalledTimes(2);
    expect(component.officeForm.controls.officeType.value).toBe('FIXED');
    component.officeForm.controls.officeType.setValue('MOBILE');
    component.submit();
    component.officeForm.controls.confirmFixed.setValue(true);
    expect(api.setOfficeType).not.toHaveBeenCalled();
    component.submit();
    expect(api.updateOffice).not.toHaveBeenCalled();
    expect(api.setOfficeType).toHaveBeenCalledWith(2, 'MOBILE');
    expect(pending.list()).toEqual([]);
  });

  it('keeps Submit available during a focus check after a missing profile endpoint', () => {
    const response = new Subject<typeof profile>();
    api.getOfficeProfile.mockReturnValueOnce(throwError(() => ({ status: 404 }))).mockReturnValueOnce(response);
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('officeId', 2);
    fixture.detectChanges();
    const banner = fixture.componentInstance;
    expect(banner.blocked()).toBe(false);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 30000);
    try {
      banner.onFocus();
    } finally {
      clock.mockRestore();
    }
    expect(api.getOfficeProfile).toHaveBeenCalledTimes(2);
    expect(banner.blocked()).toBe(false);
    response.next({ ...profile, status: 'DISABLED' });
    expect(banner.blocked()).toBe(true);
  });

  it('warns without blocking server enforcement when lookup fails, but keeps a confirmed closure', () => {
    api.getOfficeProfile
      .mockReturnValueOnce(throwError(() => ({ status: 503 })))
      .mockReturnValueOnce(of({ ...profile, status: 'DISABLED' }))
      .mockReturnValueOnce(throwError(() => ({ status: 503 })));
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('officeId', 2);
    fixture.detectChanges();
    const banner = fixture.componentInstance;
    expect(banner.warning()).toBe(true);
    expect(banner.blocked()).toBe(false);
    banner.refresh();
    banner.refresh();
    expect(banner.blocked()).toBe(true);
  });

  it('cancels a pending preflight before starting a create', () => {
    const wait = new Subject<typeof profile>();
    api.getOfficeProfile.mockReturnValue(wait);
    const fixture = TestBed.createComponent(CreateOfficeComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Market', openingDate: '2026-01-01', parentId: 1, officeType: 'MOBILE' });
    component.submit();
    expect(wait.observed).toBe(true);
    fixture.destroy();
    wait.next(profile);
    expect(wait.observed).toBe(false);
    expect(api.createOffice).not.toHaveBeenCalled();
  });

  it('cancels a delayed edit before starting the type write', () => {
    const wait = new Subject<object>();
    api.updateOffice.mockReturnValue(wait);
    const fixture = TestBed.createComponent(EditOfficeComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Moved', officeType: 'FIXED', confirmFixed: true });
    component.submit();
    expect(wait.observed).toBe(true);
    fixture.destroy();
    wait.next({});
    expect(api.setOfficeType).not.toHaveBeenCalled();
  });

  it.each([
    { resourceId: 2 },
    { commandId: 19 }
  ])('keeps a delayed create result in the original tenant %o', (response) => {
    const pending = TestBed.inject(PendingOfficeTypeService);
    const scope = pending.key;
    const wait = new Subject<object>();
    api.createOffice.mockReturnValueOnce(wait);
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Market', openingDate: '2026-01-01', parentId: 1, officeType: 'MOBILE' });
    component.submit();
    Object.assign(TestBed.inject(SettingsService), { tenantIdentifier: 'other' });
    wait.next(response);
    expect(pending.list()).toEqual([]);
    expect(pending.list(scope)).toEqual([
      expect.objectContaining({ type: 'MOBILE', ...('resourceId' in response ? { officeId: 2 } : { commandId: 19 }) })
    ]);
    expect(component.error()).toBeTruthy();
    expect(component.createdId).toBeUndefined();
    expect(api.setOfficeType).not.toHaveBeenCalled();
  });

  it('keeps verified approval recovery while a competing draft is unresolved', () => {
    permissions.push('READ_AUDIT');
    const pending = TestBed.inject(PendingOfficeTypeService);
    pending.remember(19, 'MOBILE', 2);
    const item = pending.list()[0];
    const audit = { id: 19, resourceId: 2, processingResult: 'Processed', entityName: 'OFFICE', actionName: 'UPDATE' };
    expect(pending.verify(item, pending.key, audit)).toBe(2);
    const draft = pending.partial(2, 'FIXED');
    expect(pending.verify(item, pending.key, audit)).toBe(2);
    expect(pending.current(draft, pending.key)).toBe(true);
    pending.remove(draft, pending.key);
    expect(pending.current(item, pending.key)).toBe(true);
    const replacement = pending.partial(2, 'FIXED');
    pending.remove(replacement, pending.key, true);
    expect(pending.list()).toEqual([]);
  });

  it('retains a created office and its requested type across cancellation and reload', () => {
    api.getOfficeProfile.mockReturnValue(of({ ...profile, officeType: 'FIXED' }));
    const replace = jest.spyOn(TestBed.inject(Location), 'replaceState');
    const wait = new Subject<object>();
    api.createOffice.mockReturnValue(of({ resourceId: 2 }));
    api.setOfficeType.mockReturnValueOnce(wait).mockReturnValue(of({}));
    const fixture = TestBed.createComponent(CreateOfficeComponent);
    const component = fixture.componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Market', openingDate: '2026-01-01', parentId: 1, officeType: 'MOBILE' });
    component.submit();
    expect(replace.mock.calls[0][0]).toContain('createdOffice=2&officeType=MOBILE');
    expect(replace.mock.invocationCallOrder[0]).toBeLessThan(api.setOfficeType.mock.invocationCallOrder[0]);
    fixture.destroy();
    expect(wait.observed).toBe(false);
    const pending = TestBed.inject(PendingOfficeTypeService);
    expect(pending.list()).toEqual([expect.objectContaining({ officeId: 2, type: 'MOBILE' })]);
    jest
      .spyOn(TestBed.inject(ActivatedRoute).snapshot.queryParamMap, 'get')
      .mockImplementation((key) => (key === 'officeType' ? 'MOBILE' : null));
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    api.getOfficeProfile.mockReturnValue(of({ ...profile, officeType: 'FIXED' }));
    const edit = TestBed.createComponent(EditOfficeComponent).componentInstance;
    edit.ngOnInit();
    expect(edit.officeForm.controls.officeType.value).toBe('MOBILE');
    edit.officeForm.controls.confirmFixed.setValue(true);
    edit.submit();
    expect(api.setOfficeType).toHaveBeenCalledTimes(2);
    expect(api.createOffice).toHaveBeenCalledTimes(1);
    expect(pending.list()).toEqual([]);
  });

  it('rejects superseded commands and hides audit recovery without read permission', () => {
    const pending = TestBed.inject(PendingOfficeTypeService);
    pending.remember(19, 'MOBILE', 2);
    const item = pending.list()[0];
    TestBed.createComponent(OfficesComponent).componentInstance.resume(item);
    expect(api.getOfficeCommand).not.toHaveBeenCalled();
    permissions.push('READ_AUDIT');
    const audit = { id: 19, resourceId: 2, processingResult: 'Processed', entityName: 'OFFICE', actionName: 'UPDATE' };
    expect(pending.verify(item, pending.key, audit)).toBe(2);
    pending.remember(20, 'FIXED', 2);
    const successor = pending.list().find((entry) => entry.commandId === 20)!;
    expect(pending.verify(successor, pending.key, { ...audit, id: 20, processingResult: 'Rejected' })).toBeNull();
    expect(pending.verify(item, pending.key, audit)).toBe(2);
    expect(pending.current(item, pending.key)).toBe(true);
    expect(pending.verify(successor, pending.key, { ...audit, id: 20 })).toBe(2);
    expect(pending.current(item, pending.key)).toBe(false);
    expect(pending.list().map((record) => record.commandId)).toEqual([20]);
  });

  it('does not let an older approval erase a later partial save', () => {
    permissions.push('READ_AUDIT');
    const pending = TestBed.inject(PendingOfficeTypeService);
    pending.remember(19, 'FIXED', 2);
    const item = pending.list()[0];
    const partial = pending.partial(2, 'MOBILE');
    const audit = { id: 19, resourceId: 2, processingResult: 'Processed', entityName: 'OFFICE', actionName: 'UPDATE' };
    expect(pending.verify(item, pending.key, audit)).toBeNull();
    expect(pending.current(partial, pending.key)).toBe(true);
    pending.remember(20, 'FIXED', 2);
    const successor = pending.list().find((record) => record.commandId === 20)!;
    expect(pending.verify(successor, pending.key, { ...audit, id: 20 })).toBe(2);
    expect(pending.current(partial, pending.key)).toBe(false);
  });

  it('does not navigate on an audit response from a previous tenant', () => {
    permissions.push('READ_AUDIT');
    const pending = TestBed.inject(PendingOfficeTypeService);
    const settings = TestBed.inject(SettingsService);
    const audit = new Subject<object>();
    api.getOfficeCommand.mockReturnValue(audit);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    pending.remember(19, 'MOBILE');
    const directory = TestBed.createComponent(OfficesComponent).componentInstance;
    directory.resume(pending.list()[0]);
    expect(audit.observed).toBe(true);
    Object.assign(settings, { tenantIdentifier: 'other' });
    pending.remember(19, 'MOBILE');
    audit.next({ id: 19, entityName: 'OFFICE', actionName: 'CREATE', processingResult: 'Processed', resourceId: 2 });
    expect(navigate).not.toHaveBeenCalled();
    expect(pending.list()[0].resolvedId).toBeUndefined();
  });

  it('blocks a reloaded editor when approval is still pending', () => {
    permissions.push('READ_AUDIT');
    TestBed.inject(PendingOfficeTypeService).remember(19, 'MOBILE');
    jest.spyOn(TestBed.inject(ActivatedRoute).snapshot.queryParamMap, 'get').mockReturnValue('19');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    api.getOfficeCommand.mockReturnValue(
      of({ id: 19, entityName: 'OFFICE', actionName: 'CREATE', processingResult: 'Awaiting approval', resourceId: 2 })
    );
    const component = TestBed.createComponent(EditOfficeComponent).componentInstance;
    component.ngOnInit();
    component.submit();
    expect(component.recoveryFailed()).toBe(true);
    expect(api.setOfficeType).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps recovery when an edit is destroyed during the second write', () => {
    const wait = new Subject<object>();
    api.updateOffice.mockReturnValue(of({ resourceId: 2 }));
    api.setOfficeType.mockReturnValue(wait);
    const fixture = TestBed.createComponent(EditOfficeComponent);
    fixture.componentInstance.ngOnInit();
    fixture.componentInstance.officeForm.patchValue({ name: 'Changed', officeType: 'FIXED', confirmFixed: true });
    fixture.componentInstance.submit();
    expect(wait.observed).toBe(true);
    fixture.destroy();
    expect(wait.observed).toBe(false);
    expect(TestBed.inject(PendingOfficeTypeService).list()).toEqual([
      expect.objectContaining({ officeId: 2, type: 'FIXED' })
    ]);
  });

  it('locks saved fields and retries only the mobile profile', () => {
    const format = jest.spyOn(TestBed.inject(Dates), 'formatDate');
    api.getOfficeProfile.mockReturnValue(of({ ...profile, officeType: 'FIXED' }));
    api.createOffice.mockReturnValue(of({ resourceId: 2 }));
    api.setOfficeType.mockReturnValueOnce(throwError(() => ({ status: 503 }))).mockReturnValueOnce(of({}));
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.ngOnInit();
    component.officeForm.patchValue({
      name: 'Market',
      parentId: 1,
      openingDate: new Date(2026, 0, 1),
      officeType: 'MOBILE'
    });
    component.submit();
    expect(component.officeForm.controls.name.disabled).toBe(true);
    component.submit();
    expect(format).toHaveBeenCalledTimes(1);
    expect(api.createOffice).toHaveBeenCalledWith(expect.objectContaining({ openingDate: '2026-01-01' }));
    expect(api.createOffice).toHaveBeenCalledTimes(1);
    expect(api.setOfficeType).toHaveBeenCalledTimes(2);
    expect(api.setOfficeType).toHaveBeenCalledWith(2, 'MOBILE');
  });

  it('uses the created office revision instead of the parent revision', () => {
    api.getOfficeProfile
      .mockReturnValueOnce(of({ ...profile, officeId: 1, etag: '"parent"' }))
      .mockReturnValueOnce(of({ ...profile, officeType: 'FIXED', etag: '"child"' }));
    api.createOffice.mockReturnValue(of({ resourceId: 2 }));
    api.setOfficeType.mockReturnValue(of({}));
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Market', openingDate: '2026-01-01', parentId: 1, officeType: 'MOBILE' });
    component.submit();
    expect(api.setOfficeType).toHaveBeenCalledWith(2, 'MOBILE', '"child"');
  });

  it('accepts a lost mobile update response when the created office is already mobile', () => {
    api.getOfficeProfile.mockReturnValueOnce(of(profile)).mockReturnValueOnce(of({ ...profile, officeType: 'FIXED' }));
    api.createOffice.mockReturnValue(of({ resourceId: 2 }));
    api.setOfficeType.mockReturnValue(throwError(() => ({ status: 0 })));
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.ngOnInit();
    component.officeForm.patchValue({
      name: 'Market',
      parentId: 1,
      openingDate: new Date(2026, 0, 1),
      officeType: 'MOBILE'
    });
    component.submit();
    expect(api.getOfficeProfile).toHaveBeenLastCalledWith(2);
    expect(component.error()).toBe('');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(api.setOfficeType).toHaveBeenCalledTimes(1);
  });

  it.each([
    'MOBILE',
    'FIXED'
  ])('checks an uncertain edit before retry when persisted type is %s', (officeType) => {
    api.updateOffice.mockReturnValue(of({}));
    api.setOfficeType.mockReturnValueOnce(throwError(() => ({ status: 504 }))).mockReturnValue(of({}));
    api.getOfficeProfile
      .mockReturnValueOnce(of(profile))
      .mockReturnValueOnce(throwError(() => ({ status: 0 })))
      .mockReturnValueOnce(of({ ...profile, officeType }));
    const component = TestBed.createComponent(EditOfficeComponent).componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Updated market', officeType: 'FIXED', confirmFixed: true });
    component.submit();
    expect(component.typeSave.unverified()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    component.submit();
    expect(component.typeSave.unverified()).toBe(false);
    expect(api.updateOffice).toHaveBeenCalledTimes(1);
    expect(api.getOfficeProfile).toHaveBeenCalledTimes(3);
    expect(api.setOfficeType).toHaveBeenCalledTimes(officeType === 'FIXED' ? 1 : 2);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    'create',
    'edit'
  ])('checks tenant again after an uncertain %s retry read', (mode) => {
    const wait = new Subject<typeof profile>();
    api.createOffice.mockReturnValue(of({ resourceId: 2 }));
    api.setOfficeType.mockReturnValue(throwError(() => ({ status: 504 })));
    api.getOfficeProfile.mockReturnValueOnce(of(profile));
    if (mode === 'create') api.getOfficeProfile.mockReturnValueOnce(of({ ...profile, officeType: 'FIXED' }));
    api.getOfficeProfile.mockReturnValueOnce(throwError(() => ({ status: 0 }))).mockReturnValueOnce(wait);
    const component =
      mode === 'create'
        ? TestBed.createComponent(CreateOfficeComponent).componentInstance
        : TestBed.createComponent(EditOfficeComponent).componentInstance;
    component.ngOnInit();
    if (mode === 'create')
      component.officeForm.patchValue({ name: 'Market', openingDate: '2026-01-01', parentId: 1, officeType: 'MOBILE' });
    else component.officeForm.patchValue({ officeType: 'FIXED', confirmFixed: true });
    component.submit();
    expect(component.typeSave.unverified()).toBe(true);
    component.submit();
    expect(wait.observed).toBe(true);
    Object.assign(TestBed.inject(SettingsService), { tenantIdentifier: 'changed' });
    wait.next({ ...profile, officeType: mode === 'create' ? 'FIXED' : 'MOBILE' });
    expect(api.setOfficeType).toHaveBeenCalledTimes(1);
  });

  it('rejects a resumed edit when the profile revision changed even if its type is unchanged', () => {
    const pending = TestBed.inject(PendingOfficeTypeService);
    pending.partial(2, 'FIXED', '"v1"');
    jest
      .spyOn(TestBed.inject(ActivatedRoute).snapshot.queryParamMap, 'get')
      .mockImplementation((key) => (key === 'officeType' ? 'FIXED' : null));
    api.getOfficeProfile.mockReturnValue(of({ ...profile, etag: '"v3"' }));
    const component = TestBed.createComponent(EditOfficeComponent).componentInstance;
    component.ngOnInit();
    expect(component.recoveryFailed()).toBe(true);
    component.submit();
    expect(api.setOfficeType).not.toHaveBeenCalled();
  });

  it('requires acknowledgement before switching a mobile office to fixed', () => {
    api.updateOffice.mockReturnValue(of({}));
    api.setOfficeType.mockReturnValue(of({}));
    const component = TestBed.createComponent(EditOfficeComponent).componentInstance;
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.ngOnInit();
    component.officeForm.patchValue({ officeType: 'FIXED' });
    component.submit();
    expect(api.updateOffice).not.toHaveBeenCalled();
    expect(api.setOfficeType).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    component.officeForm.patchValue({ confirmFixed: true });
    component.submit();
    expect(api.setOfficeType).toHaveBeenCalledTimes(1);
    expect(api.setOfficeType).toHaveBeenCalledWith(2, 'FIXED');
    expect(api.updateOffice).not.toHaveBeenCalled();
  });

  it('tracks the loan office instead of the user office and refreshes on a rejected posting', () => {
    api.getLoanOffice.mockReturnValue(of(2));
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('loanId', '8');
    fixture.detectChanges();
    expect(api.getOfficeProfile).toHaveBeenCalledWith(2);
    expect(fixture.componentInstance.blocked()).toBe(false);
    api.getOfficeProfile.mockReturnValue(
      of({ ...profile, status: 'DISABLED', statusReason: 'Maintenance', plannedReenableOn: '2026-11-01' })
    );
    TestBed.inject(OfficeDisabledService).report({
      officeId: 2,
      userMessageGlobalisationCode: 'error.msg.office.disabled'
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.blocked()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Maintenance');
    expect(fixture.nativeElement.textContent).toContain('2026-11-01');
  });

  it('ignores late results after switching the cashier office', () => {
    const first = new Subject<unknown>();
    api.getOfficeProfile.mockReturnValueOnce(first);
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('officeId', 1);
    fixture.detectChanges();
    fixture.componentRef.setInput('officeId', 2);
    fixture.detectChanges();
    first.next({ ...profile, status: 'DISABLED' });
    expect(first.observed).toBe(false);
    expect(fixture.componentInstance.profile()?.officeId).toBe(2);
    expect(fixture.componentInstance.blocked()).toBe(false);
  });

  it('allows server enforcement for missing profile permission and retries network failures', () => {
    api.getOfficeProfile
      .mockReturnValueOnce(throwError(() => ({ status: 403 })))
      .mockReturnValueOnce(throwError(() => ({ status: 0 })));
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('officeId', 2);
    fixture.detectChanges();
    const banner = fixture.componentInstance;
    expect(banner.blocked()).toBe(false);
    banner.refresh();
    expect(banner.blocked()).toBe(true);
    banner.refresh();
    expect(banner.blocked()).toBe(false);
  });

  it('shows both transitions with operator, date, reason and note', () => {
    api.getOfficeStatusHistory.mockReturnValue(
      of({
        totalFilteredRecords: 2,
        pageItems: [
          {
            id: 1,
            changedBy: 'Staff',
            changedOn: '2026-01-01',
            fromStatus: 'ACTIVE',
            toStatus: 'DISABLED',
            reason: 'Other',
            note: 'Storm'
          },
          { id: 2, changedBy: 'Admin', changedOn: '2026-01-02', fromStatus: 'DISABLED', toStatus: 'ACTIVE' }
        ]
      })
    );
    const fixture = TestBed.createComponent(StatusHistoryComponent);
    fixture.detectChanges();
    expect(api.getOfficeStatusHistory).toHaveBeenCalledWith(2, 0);
    for (const text of [
      'Staff',
      '2026-01-01',
      'Other',
      'Storm',
      'Admin',
      'branch.ACTIVE',
      'branch.DISABLED'
    ]) expect(fixture.nativeElement.textContent).toContain(text);
  });
  it('does not create a fixed office when mobile profile support is unavailable', () => {
    api.getOfficeProfile.mockReturnValue(throwError(() => ({ status: 404, error: { error: 'Not Found' } })));
    const component = TestBed.createComponent(CreateOfficeComponent).componentInstance;
    component.ngOnInit();
    component.officeForm.patchValue({ name: 'Market', parentId: 1, openingDate: '2026-01-01', officeType: 'MOBILE' });
    component.submit();
    expect(component.error()).toBe('branch.unavailable');
    expect(api.createOffice).not.toHaveBeenCalled();
    expect(component.officeForm.controls.name.enabled).toBe(true);
  });

  it('isolates rejected offices and lets a restricted teller retry without replaying a command', () => {
    api.getOfficeProfile.mockReturnValue(throwError(() => ({ status: 403 })));
    const banner = TestBed.createComponent(BranchBannerComponent);
    banner.componentRef.setInput('officeId', 2);
    banner.detectChanges();
    const events = TestBed.inject(OfficeDisabledService);
    const error = { userMessageGlobalisationCode: 'error.msg.office.disabled' };
    events.report({ ...error, officeId: 3 });
    expect(api.getOfficeProfile).toHaveBeenCalledTimes(1);
    events.report(error);
    expect(banner.componentInstance.blocked()).toBe(false);
    events.report('invalid JSON');
    expect(banner.componentInstance.blocked()).toBe(false);
    events.report(JSON.stringify({ errors: [{ ...error, defaultUserMessage: 'Office 2 is disabled.' }] }));
    expect(banner.componentInstance.blocked()).toBe(true);
    banner.componentInstance.onFocus();
    expect(banner.componentInstance.blocked()).toBe(true);
    banner.componentInstance.refresh();
    expect(banner.componentInstance.blocked()).toBe(false);
    expect(banner.componentInstance.error()).toBe('');
  });

  it('refreshes a confirmed disabled office without submitting the surrounding form', () => {
    const response = new Subject<typeof profile>();
    api.getOfficeProfile.mockReturnValueOnce(of({ ...profile, status: 'DISABLED' })).mockReturnValueOnce(response);
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('officeId', 2);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button');
    expect(button.type).toBe('button');
    button.click();
    expect(api.getOfficeProfile).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.blocked()).toBe(true);
    response.next(profile);
    fixture.detectChanges();
    expect(fixture.componentInstance.blocked()).toBe(false);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('does not bypass a confirmed closure on retry and reuses the loan office on focus', () => {
    api.getLoanOffice.mockReturnValue(of(2));
    api.getOfficeProfile
      .mockReturnValueOnce(of({ ...profile, status: 'DISABLED' }))
      .mockReturnValueOnce(throwError(() => ({ status: 403 })));
    const fixture = TestBed.createComponent(BranchBannerComponent);
    fixture.componentRef.setInput('loanId', '77');
    fixture.detectChanges();
    fixture.componentInstance.onFocus();
    expect(api.getOfficeProfile).toHaveBeenCalledTimes(1);
    fixture.componentInstance.refresh();
    expect(fixture.componentInstance.blocked()).toBe(true);
    fixture.componentInstance.refresh();
    expect(fixture.componentInstance.blocked()).toBe(false);
    expect(api.getLoanOffice).toHaveBeenCalledTimes(1);
  });
});
