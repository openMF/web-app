/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faBriefcase, faExclamationTriangle, faInfoCircle, faLock, faSearch } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { IndustryClass } from '../economic-classification.models';
import { SCIAN_2018, industryClass, industryMetadata } from '../testing/economic-classification.fixtures';
import { IndustryClassFieldComponent, IndustryClassValue } from './industry-class-field.component';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

@Component({
  imports: [
    ReactiveFormsModule,
    IndustryClassFieldComponent
  ],
  template: `<mifosx-industry-class-field
    [formControl]="control"
    [valueType]="valueType()"
    [readonly]="readonly()"
    [industryClass]="known()"
    (industryClassChange)="changes.push($event)"
    ><h3>Economic activity</h3></mifosx-industry-class-field
  >`
})
class HostComponent {
  readonly control = new FormControl<number | string | null>(null, Validators.required);
  readonly valueType = signal<IndustryClassValue>('id');
  readonly readonly = signal(false);
  readonly changes: (IndustryClass | null)[] = [];
  readonly known = signal<IndustryClass | null | undefined>(undefined);
}

describe('IndustryClassFieldComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  let element: HTMLElement;
  const dialog = { open: jest.fn() };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialog, useValue: dialog },
        { provide: SettingsService, useValue: { server: 'https://bank.example', tenantIdentifier: 'default' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 1, sessionId: 's' }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faBriefcase, faExclamationTriangle, faInfoCircle, faLock, faSearch);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    jest.clearAllMocks();
  });

  const button = () => element.querySelector<HTMLButtonElement>('.field-head button');
  const text = (selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('starts empty with the "Choose activity" action and projected heading', () => {
    expect(text('.field-title')).toBe('Economic activity');
    expect(text('.field-head button')).toBe('Choose activity');
    expect(text('.activity-empty')).toBe('No economic activity selected yet.');
  });

  it('writes the internal id for legal figure shareholdings and keeps the code available', () => {
    dialog.open.mockReturnValue({ afterClosed: () => of(industryClass()) });

    button()!.click();
    fixture.detectChanges();

    expect(dialog.open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: { selected: null } }));
    expect(host.control.value).toBe(211112);
    expect(host.control.touched).toBe(true);
    expect(host.changes[0]).toEqual(expect.objectContaining({ id: 211112, code: '211112' }));
    expect(text('.field-head button')).toBe('Change activity');
    expect(text('.activity-code')).toBe('211112');
  });

  it('writes the six-digit SCIAN code for client economic activity', () => {
    host.valueType.set('code');
    fixture.detectChanges();
    dialog.open.mockReturnValue({ afterClosed: () => of(industryClass()) });

    button()!.click();
    expect(host.control.value).toBe('211112');
  });

  it('passes the shown class to the picker so Browse opens at it', () => {
    host.control.setValue(211112);
    http.expectOne('/industry-catalog/classes/id/211112').flush(industryClass());
    http.expectOne('/industry-catalog/metadata').flush(industryMetadata());
    fixture.detectChanges();
    dialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    button()!.click();
    expect(dialog.open.mock.calls[0][1].data.selected).toEqual(expect.objectContaining({ id: 211112 }));
    expect(host.control.value).toBe(211112);
  });

  it('resolves a stored code in the active version', () => {
    host.valueType.set('code');
    fixture.detectChanges();
    host.control.setValue('211112');
    http.expectOne('/industry-catalog/classes/211112').flush(industryClass());
    http.expectOne('/industry-catalog/metadata').flush(industryMetadata());
    fixture.detectChanges();

    expect(text('.activity-name')).toBe('Extracción de gas natural no asociado');
    expect(host.control.valid).toBe(true);
  });

  it('keeps a historical class it resolved by id and flags it instead of substituting a newer one', () => {
    host.control.setValue(77);
    fixture.detectChanges();
    expect(text('.field-status')).toBe('Loading the saved activity…');
    http.expectOne('/industry-catalog/classes/id/77').flush(industryClass({ id: 77, catalog: SCIAN_2018 }));
    http.expectOne('/industry-catalog/metadata').flush(industryMetadata());
    fixture.detectChanges();

    expect(host.control.value).toBe(77);
    expect(host.control.hasError('industryClassUnavailable')).toBe(true);
    expect(text('.activity-notice')).toContain('belongs to SCIAN 2018');
    expect(text('.field-error')).toBe(
      'Class 211112 can no longer be chosen. Choose an active class of the current catalog.'
    );
  });

  it('drops a read for an earlier value when the shown class is written back', () => {
    host.control.setValue(211112);
    http.expectOne('/industry-catalog/classes/id/211112').flush(industryClass());
    http.expectOne('/industry-catalog/metadata').flush(industryMetadata());
    fixture.detectChanges();

    host.control.setValue(77);
    const stale = http.expectOne('/industry-catalog/classes/id/77');
    http.match('/industry-catalog/metadata');
    host.control.setValue(211112);
    fixture.detectChanges();

    expect(stale.cancelled).toBe(true);
    expect(text('.activity-name')).toBe('Extracción de gas natural no asociado');
    expect(host.control.valid).toBe(true);
  });

  it('ignores a class from the host that does not fit the written value', () => {
    host.control.setValue(211112);
    const stored = http.expectOne('/industry-catalog/classes/id/211112');
    host.known.set(null);
    fixture.detectChanges();

    expect(stored.cancelled).toBe(false);
    stored.flush(industryClass());
    http.match('/industry-catalog/metadata').forEach((request) => request.flush(industryMetadata()));
    fixture.detectChanges();
    expect(text('.activity-name')).toBe('Extracción de gas natural no asociado');
  });

  it('reports a stored value it cannot read and a missing required choice once used', () => {
    host.control.setValue(5);
    const stored = http.expectOne('/industry-catalog/classes/id/5');
    http.expectOne('/industry-catalog/metadata').flush(industryMetadata());
    stored.flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(host.control.hasError('industryClassUnresolved')).toBe(true);
    expect(text('.field-error')).toBe('The saved activity (5) could not be loaded.');

    host.control.setValue(null);
    fixture.detectChanges();
    expect(text('.field-error')).toBe('');
    host.control.markAsTouched();
    fixture.detectChanges();
    expect(text('.field-error')).toBe('Choose an economic activity.');
  });

  it('hides the action when read-only or disabled', () => {
    host.readonly.set(true);
    fixture.detectChanges();
    expect(button()).toBeNull();

    host.readonly.set(false);
    host.control.disable();
    fixture.detectChanges();
    expect(button()!.disabled).toBe(true);
  });
});
