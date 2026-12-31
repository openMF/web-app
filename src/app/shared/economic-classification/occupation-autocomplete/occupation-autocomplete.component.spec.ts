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
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faSearch, faTimes } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { Occupation } from '../economic-classification.models';
import { catalogUnavailableBody, occupation, occupationMetadata } from '../testing/economic-classification.fixtures';
import { OccupationAutocompleteComponent } from './occupation-autocomplete.component';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));

@Component({
  imports: [
    ReactiveFormsModule,
    OccupationAutocompleteComponent
  ],
  template: `<mifosx-occupation-autocomplete
    [formControl]="control"
    [readonly]="readonly()"
    [required]="true"
    (occupationChange)="changes.push($event)"
  ></mifosx-occupation-autocomplete>`
})
class HostComponent {
  readonly control = new FormControl<number | null>(null, Validators.required);
  readonly readonly = signal(false);
  readonly changes: (Occupation | null)[] = [];
}

describe('OccupationAutocompleteComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let http: HttpTestingController;
  let input: HTMLInputElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: SettingsService, useValue: { server: 'https://bank.example', tenantIdentifier: 'default' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 1, sessionId: 's' }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faSearch, faTimes);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('input');
  });

  afterEach(() => http.verify());

  const type = (value: string) => {
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const optionElements = () => Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
  const searchResult = (items: Occupation[], truncated = false) => ({
    catalog: { code: 'SINCO_MX', version: '2019' },
    matchedBy: 'NAME',
    items,
    truncated
  });
  const error = () => fixture.nativeElement.querySelector('mat-error')?.textContent?.trim() ?? '';

  it('searches after a short pause, cancels superseded searches and stores the internal id', fakeAsync(() => {
    type('inge');
    tick(100);
    type('ingeniero');
    tick(200);
    const first = http.expectOne((request) => request.url === '/occupations/search');
    expect(first.request.params.get('q')).toBe('ingeniero');
    expect(first.request.params.get('limit')).toBe('20');

    type('ingeniero sis');
    tick(200);
    expect(first.cancelled).toBe(true);
    http
      .expectOne((request) => request.params.get('q') === 'ingeniero sis')
      .flush(
        searchResult(
          [
            occupation(),
            occupation({ id: 9, code: '2272', name: 'Ingenieros en telecomunicaciones', active: false })
          ],
          true
        )
      );
    fixture.detectChanges();
    flush();

    const options = optionElements();
    expect(options[0].querySelector('.option-name mark')?.textContent).toBe('Ingeniero');
    expect(options[0].querySelector('.option-code')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('SINCO 2271');
    expect(options[1].getAttribute('aria-disabled')).toBe('true');
    expect(options[2].textContent).toContain('Keep typing');

    options[0].click();
    fixture.detectChanges();
    flush();
    expect(host.control.value).toBe(2271);
    expect(host.changes.at(-1)?.code).toBe('2271');
    expect(input.value).toBe('Ingenieros en sistemas y en informática');
    expect(input.classList).toContain('chosen');
    expect(fixture.nativeElement.querySelector('.sinco-code')?.textContent?.trim()).toBe('SINCO 2271');
  }));

  it('searches by code prefix and marks only the code', fakeAsync(() => {
    type('227');
    tick(200);
    http.expectOne((request) => request.params.get('q') === '227').flush(searchResult([occupation()]));
    fixture.detectChanges();
    flush();

    const option = optionElements()[0];
    expect(option.querySelector('.option-code mark')?.textContent).toBe('227');
    expect(option.querySelector('.option-name mark')).toBeNull();
  }));

  it('explains an empty result, a rejected query and an unavailable catalog', fakeAsync(() => {
    type('zzz');
    tick(200);
    http.expectOne((request) => request.params.get('q') === 'zzz').flush(searchResult([]));
    fixture.detectChanges();
    flush();
    expect(optionElements()[0].textContent).toContain('No occupations match “zzz”');

    type('22711');
    tick(200);
    http.expectNone((request) => request.url === '/occupations/search');
    fixture.detectChanges();
    expect(optionElements()[0].textContent).toContain('too many digits');

    type('abogado');
    tick(200);
    http
      .expectOne((request) => request.params.get('q') === 'abogado')
      .flush(catalogUnavailableBody, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    flush();
    expect(optionElements()[0].textContent).toContain('not available yet');
  }));

  it('clears the selection when the text changes and requires a choice from the list', fakeAsync(() => {
    host.control.setValue(2271);
    http.expectOne('/occupations/id/2271').flush(occupation());
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    fixture.detectChanges();
    flush();
    expect(input.value).toBe('Ingenieros en sistemas y en informática');

    type('Ingenieros en sis');
    tick(200);
    http.expectOne((request) => request.url === '/occupations/search').flush(searchResult([]));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    flush();
    expect(host.control.value).toBeNull();
    expect(host.changes.at(-1)).toBeNull();
    expect(host.control.hasError('occupationIncomplete')).toBe(true);
    expect(error()).toBe('Choose an occupation from the list.');
  }));

  it('drops a read for an earlier value when the shown occupation is written back', fakeAsync(() => {
    host.control.setValue(2271);
    http.expectOne('/occupations/id/2271').flush(occupation());
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    fixture.detectChanges();
    flush();

    host.control.setValue(15);
    const stale = http.expectOne('/occupations/id/15');
    http.match('/occupations/metadata');
    host.control.setValue(2271);
    fixture.detectChanges();
    flush();

    expect(stale.cancelled).toBe(true);
    expect(input.value).toBe('Ingenieros en sistemas y en informática');
    expect(host.control.valid).toBe(true);
  }));

  it('resolves a stored id and rejects an inactive or older-version occupation for new writes', async () => {
    host.control.setValue(15);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mat-hint')?.textContent).toContain('Loading the saved occupation');
    http
      .expectOne('/occupations/id/15')
      .flush(occupation({ id: 15, code: '9999', name: 'Ocupación retirada', active: false }));
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    fixture.detectChanges();
    await fixture.whenStable();

    expect(input.value).toBe('Ocupación retirada');
    expect(host.control.hasError('occupationUnavailable')).toBe(true);
    expect(error()).toBe('Occupation 9999 can no longer be chosen. Choose an active occupation.');

    host.control.setValue(16);
    http.expectOne('/occupations/id/16').flush(occupation({ id: 16, catalog: { code: 'SINCO_MX', version: '2011' } }));
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    fixture.detectChanges();
    expect(host.control.hasError('occupationUnavailable')).toBe(true);
  });

  it('reports a stored id it cannot read', () => {
    host.control.setValue(404);
    const stored = http.expectOne('/occupations/id/404');
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    stored.flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();

    expect(host.control.hasError('occupationUnresolved')).toBe(true);
    expect(error()).toBe('The saved occupation (404) could not be loaded.');
  });

  it('clears with the clear button and shows the required error once touched', async () => {
    host.control.setValue(2271);
    http.expectOne('/occupations/id/2271').flush(occupation());
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.nativeElement.querySelector('button[aria-label="Clear occupation"]').click();
    fixture.detectChanges();
    expect(host.control.value).toBeNull();
    expect(input.value).toBe('');
    expect(error()).toBe('Choose an occupation.');
  });

  it('shows a read-only or disabled value without search or clear', () => {
    host.readonly.set(true);
    host.control.setValue(2271);
    http.expectOne('/occupations/id/2271').flush(occupation());
    http.expectOne('/occupations/metadata').flush(occupationMetadata());
    fixture.detectChanges();

    expect(input.readOnly).toBe(true);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
    expect(input.getAttribute('aria-haspopup')).toBeNull();

    host.readonly.set(false);
    host.control.disable();
    fixture.detectChanges();
    expect(input.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });
});
