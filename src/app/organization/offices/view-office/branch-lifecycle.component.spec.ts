/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TranslateModule } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { OrganizationService } from '../../organization.service';
import type { Stop } from '../branch';
import { BranchDialogComponent } from './branch-dialog.component';
import { GeneralTabComponent } from './general-tab/general-tab.component';
import { ViewOfficeComponent } from './view-office.component';
import { RouteStopsComponent, overlaps } from './route-stops.component';

describe('Branch lifecycle', () => {
  const profile = { officeId: 7, status: 'ACTIVE', officeType: 'MOBILE' };
  const close = jest.fn();
  const alert = jest.fn();
  const api = {
    disableOffice: jest.fn(),
    enableOffice: jest.fn(),
    getMobileStops: jest.fn().mockReturnValue(of([])),
    updateMobileStop: jest.fn(() => of({})),
    deleteMobileStop: jest.fn(() => of({})),
    createMobileStop: jest.fn().mockReturnValue(of({}))
  };
  const view = { profile: () => profile, officeData: { id: 7 }, refreshProfile: jest.fn() };
  const open = jest.fn(() => ({ afterClosed: () => of(true) }));
  beforeEach(() => {
    jest.clearAllMocks();
    profile.status = 'ACTIVE';
    profile.officeType = 'MOBILE';
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: AlertService, useValue: { alert } },
        { provide: MAT_DIALOG_DATA, useValue: profile },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MatDialog, useValue: { open } },
        { provide: OrganizationService, useValue: api },
        { provide: ViewOfficeComponent, useValue: view },
        { provide: ActivatedRoute, useValue: { parent: { data: of({ office: { id: 7, parentId: 1 } }) } } }
      ]
    });
  });
  it('requires a note for Other and a later reopening date', () => {
    const dialog = TestBed.createComponent(BranchDialogComponent).componentInstance;
    dialog.form.patchValue({ reason: 'Other', note: ' ', effectiveFrom: '2026-01-01' });
    expect(dialog.form.hasError('note')).toBe(true);
    dialog.form.patchValue({ note: 'Repairs', plannedReenableOn: '2026-01-01' });
    expect(dialog.form.hasError('dates')).toBe(true);
    dialog.form.patchValue({ plannedReenableOn: '2026-02-01' });
    expect(dialog.form.valid).toBe(true);
  });
  it('shows cashier errors without closing the dialog', () => {
    api.disableOffice.mockReturnValue(
      throwError(() => ({ error: { errors: [{ defaultUserMessage: 'Open drawer 3' }] } }))
    );
    const dialog = TestBed.createComponent(BranchDialogComponent).componentInstance;
    dialog.form.patchValue({ reason: 'Maintenance', effectiveFrom: '2026-01-01' });
    dialog.save();
    expect(dialog.error()).toBe('Open drawer 3');
    expect(close).not.toHaveBeenCalled();
  });
  it.each([
    'ACTIVE',
    'DISABLED'
  ])('reports pending approval without changing a %s branch', (status) => {
    profile.status = status;
    const request = status === 'ACTIVE' ? api.disableOffice : api.enableOffice;
    request.mockReturnValueOnce(of({ commandId: 42 }));
    const dialog = TestBed.createComponent(BranchDialogComponent).componentInstance;
    dialog.form.patchValue({ reason: 'Maintenance', effectiveFrom: '2026-01-01' });
    dialog.save();
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(close).toHaveBeenCalledWith(false);
  });

  it('enables a disabled branch after confirmation', () => {
    profile.status = 'DISABLED';
    api.enableOffice.mockReturnValue(of({}));
    TestBed.createComponent(BranchDialogComponent).componentInstance.save();
    expect(api.enableOffice).toHaveBeenCalledWith(7);
    expect(close).toHaveBeenCalledWith(true);
  });
  it('refreshes the general tab after success and protects the head office', () => {
    TestBed.overrideComponent(GeneralTabComponent, { set: { template: '', imports: [] } });
    const general = TestBed.createComponent(GeneralTabComponent).componentInstance;
    general.changeStatus();
    expect(view.refreshProfile).toHaveBeenCalled();
    general.officeData = { id: 1 };
    general.changeStatus();
    expect(open).toHaveBeenCalledTimes(1);
  });
  const stop: Stop = {
    stopName: 'Market',
    address: 'Main',
    latitude: null,
    longitude: null,
    weekday: 'MONDAY',
    arrivalTime: '09:00',
    departureTime: '10:00',
    active: true
  };
  it('keeps the current stops when deletion awaits approval', () => {
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    tab.stops.set([stop]);
    tab.deleting = 3;
    api.deleteMobileStop.mockReturnValueOnce(of({ rollbackTransaction: true }));
    tab.remove(3);
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'Pending Approval' }));
    expect(tab.stops()).toEqual([stop]);
    expect(api.getMobileStops).not.toHaveBeenCalled();
    expect(tab.busy()).toBe(false);
    expect(tab.deleting).toBeUndefined();
  });

  it('excludes inactive and adjacent stops from conflicts', () => {
    expect(overlaps(stop, { ...stop })).toBe(true);
    expect(overlaps(stop, { ...stop, active: false })).toBe(false);
    expect(overlaps(stop, { ...stop, arrivalTime: '10:00', departureTime: '12:00' })).toBe(false);
  });
  it('validates a stop location before posting', () => {
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    tab.form.patchValue({ ...stop, address: '' });
    tab.save();
    expect(api.createMobileStop).not.toHaveBeenCalled();
    tab.form.patchValue({ latitude: 0, longitude: 0 });
    tab.save();
    expect(api.createMobileStop).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ latitude: 0, longitude: 0 }),
      expect.stringMatching(/^[a-f0-9]{32}$/)
    );
  });
  it('refreshes after an uncertain create and reuses the key only until success', () => {
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    api.createMobileStop.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    api.getMobileStops.mockReturnValueOnce(of([{ ...stop, id: 42 }]));
    const submit = () => {
      tab.edit();
      tab.form.patchValue(stop);
      tab.save();
    };
    submit();
    expect(tab.editing).toBe(false);
    expect(tab.stops()[0].id).toBe(42);
    expect(tab.error()).toBeTruthy();
    expect(api.createMobileStop).toHaveBeenCalledTimes(1);
    submit();
    submit();
    const keys = api.createMobileStop.mock.calls.map((call) => call[2]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
  it('retains an unresolved stop key across another create', () => {
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    api.createMobileStop.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    api.getMobileStops.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    for (const stopName of [
      'Market',
      'Library',
      'Market'
    ]) {
      tab.edit();
      tab.form.patchValue({ ...stop, stopName });
      tab.save();
    }
    const keys = api.createMobileStop.mock.calls.map((call) => call[2]);
    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
  });
  it('keeps a branch active and displays the API child list', () => {
    api.disableOffice.mockReturnValue(
      throwError(() => ({ status: 403, error: { defaultUserMessage: 'Close the active child offices first: Market' } }))
    );
    const dialog = TestBed.createComponent(BranchDialogComponent).componentInstance;
    dialog.form.patchValue({
      reason: 'Seasonal closure',
      effectiveFrom: '2026-03-01',
      plannedReenableOn: '2026-04-01'
    });
    dialog.save();
    expect(dialog.error()).toContain('Market');
    expect(close).not.toHaveBeenCalled();
    expect(profile.status).toBe('ACTIVE');
  });
  it('sorts the route, deactivates and deletes without unlocking during reload', () => {
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    const loaded = new Subject<(typeof stop)[]>();
    api.getMobileStops.mockReturnValueOnce(loaded);
    tab.edit({ ...stop, id: 8 });
    tab.form.patchValue({ active: false });
    tab.save();
    expect(api.updateMobileStop).toHaveBeenCalledWith(7, 8, expect.objectContaining({ active: false }));
    expect(tab.busy()).toBe(true);
    tab.remove(8);
    expect(api.deleteMobileStop).not.toHaveBeenCalled();
    loaded.next([
      { ...stop, weekday: 'FRIDAY' },
      stop
    ]);
    loaded.complete();
    expect(tab.stops()[0].weekday).toBe('MONDAY');
    expect(tab.busy()).toBe(false);
    tab.remove(8);
    expect(api.deleteMobileStop).toHaveBeenCalledWith(7, 8);
  });
  it('prevents writes after a missing plugin response', () => {
    api.getMobileStops.mockReturnValueOnce(throwError(() => ({ status: 404, error: { error: 'Not Found' } })));
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    tab.load(7);
    tab.remove(8);
    expect(tab.unavailable()).toBe(true);
    expect(api.deleteMobileStop).not.toHaveBeenCalled();
  });
  it('explains a fixed office direct route without querying stops', () => {
    profile.officeType = 'FIXED';
    const fixture = TestBed.createComponent(RouteStopsComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('branch.mobileOnly');
    expect(api.getMobileStops).not.toHaveBeenCalled();
  });

  it('matches plugin limits on Unicode names and coordinate precision', () => {
    const tab = TestBed.createComponent(RouteStopsComponent).componentInstance;
    tab.form.patchValue({ ...stop, stopName: '𐐀'.repeat(255), latitude: '0.1234567890123', longitude: '1e-13' });
    expect(tab.form.valid).toBe(true);
    tab.form.patchValue({ stopName: 'a'.repeat(256), latitude: '0.12345678901234', longitude: '1e-14' });
    expect(tab.form.controls.stopName.invalid).toBe(true);
    expect(tab.form.controls.latitude.invalid).toBe(true);
    expect(tab.form.controls.longitude.invalid).toBe(true);
    tab.save();
    expect(api.createMobileStop).not.toHaveBeenCalled();
  });
});
