/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import {
  faBriefcase,
  faCheck,
  faCheckCircle,
  faChevronRight,
  faExclamationCircle,
  faExclamationTriangle,
  faQuestionCircle,
  faSearch,
  faTimes
} from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { IndustryClass, PopularIndustryClasses } from '../economic-classification.models';
import {
  catalogUnavailableBody,
  SCIAN_2018,
  SECTORS,
  childrenOf,
  industryClass,
  industryMetadata,
  manufacturingClass
} from '../testing/economic-classification.fixtures';
import { IndustryClassPickerData, IndustryClassPickerDialogComponent } from './industry-class-picker-dialog.component';

const english = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/translations/en-US.json'), 'utf8'));
const children = (code: string) => `/industry-catalog/nodes/${code}/children`;

describe('IndustryClassPickerDialogComponent', () => {
  let fixture: ComponentFixture<IndustryClassPickerDialogComponent>;
  let component: IndustryClassPickerDialogComponent;
  let http: HttpTestingController;
  let element: HTMLElement;
  const ref = { close: jest.fn() };

  function create(data: IndustryClassPickerData = {}) {
    TestBed.configureTestingModule({
      imports: [
        IndustryClassPickerDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: ref },
        { provide: SettingsService, useValue: { server: 'https://bank.example', tenantIdentifier: 'default' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ userId: 1, sessionId: 's' }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(
      faBriefcase,
      faCheck,
      faCheckCircle,
      faChevronRight,
      faExclamationCircle,
      faExclamationTriangle,
      faQuestionCircle,
      faSearch,
      faTimes
    );
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', english);
    translate.use('en-US');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(IndustryClassPickerDialogComponent);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    fixture.detectChanges();
  }

  function loadCatalog(
    popular: PopularIndustryClasses | 'error' = { officeId: 1, institutionFallback: false, items: [] },
    metadata = industryMetadata()
  ) {
    http.expectOne('/industry-catalog/metadata').flush(metadata);
    http.expectOne('/industry-catalog/sectors').flush(SECTORS);
    const shortcuts = http.expectOne((request) => request.url === '/industry-catalog/classes/popular');
    if (popular === 'error') {
      shortcuts.flush(
        { userMessageGlobalisationCode: 'error.msg.classification.industry.class.code.invalid' },
        { status: 400, statusText: 'Bad Request' }
      );
    } else {
      shortcuts.flush(popular);
    }
    fixture.detectChanges();
  }

  const text = (selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const options = (column: number) =>
    Array.from(element.querySelectorAll<HTMLElement>(`[data-column="${column}"] [data-option]`));
  const option = (column: number, code: string) =>
    options(column).find((entry) => entry.querySelector('.node-code')?.textContent?.trim() === code)!;
  const confirmButton = () =>
    Array.from(element.querySelectorAll<HTMLButtonElement>('.picker-footer button')).find((button) =>
      button.textContent?.includes('Use this activity')
    )!;
  const click = (target: HTMLElement) => {
    target.click();
    fixture.detectChanges();
  };
  const respond = (url: string, body: object) => {
    http.expectOne(url).flush(body);
    fixture.detectChanges();
  };

  beforeAll(() => {
    // jsdom has no scrolling; the virtual list scrolls the active result into view.
    Element.prototype.scrollTo ??= function () {};
  });

  afterEach(() => {
    http.verify();
    jest.clearAllMocks();
  });

  it('shows the active class count from metadata and groups sectors by their catalog group', () => {
    create();
    loadCatalog(undefined, industryMetadata({ activeEntries: 1059 }));

    expect(text('.picker-subtitle')).toBe('SCIAN México 2023 catalog · 1,059 classes');
    expect(Array.from(element.querySelectorAll('.group-title')).map((title) => title.textContent?.trim())).toEqual([
      'Primary',
      'Secondary',
      'Tertiary'
    ]);
    expect(options(0).map((entry) => entry.querySelector('.node-code')?.textContent?.trim())).toEqual([
      '11',
      '21',
      '31–33',
      '43',
      '48–49'
    ]);
    expect(element.querySelector('[data-column="0"] [role="listbox"]')).not.toBeNull();
    expect(confirmButton().disabled).toBe(true);
    expect(element.querySelector('.popular')).toBeNull();
  });

  it('loads each level only when its parent is chosen and returns the full class details', () => {
    create();
    loadCatalog();
    http.expectNone((request) => request.url.includes('/children'));

    click(option(0, '21'));
    respond(children('21'), childrenOf('21'));
    expect(text('#industry-column-subsector')).toBe('Subsector · 21');
    click(option(1, '211'));
    respond(children('211'), childrenOf('211'));
    expect(text('#industry-column-rama')).toBe('Branch · 211');
    click(option(2, '2111'));
    respond(children('2111'), childrenOf('2111'));

    expect(text('.subrama-title')).toBe('21111 · Extracción de petróleo y gas');
    const radios = element.querySelectorAll<HTMLElement>('.class-options [role="radio"]');
    expect(radios).toHaveLength(2);
    expect(radios[0].querySelector('mifosx-risk-badge')).toBeNull();
    expect(radios[1].querySelector('mifosx-risk-badge')?.textContent).toContain('High risk');
    expect(confirmButton().disabled).toBe(true);

    click(radios[1]);
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(confirmButton().disabled).toBe(true);
    respond('/industry-catalog/classes/211112', industryClass());

    expect(text('.selection-path')).toBe(
      'Secondary › 21 Minería › 211 Extracción de petróleo y gas › 211112 Extracción de gas natural no asociado'
    );
    click(confirmButton());
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ id: 211112, code: '211112' }));
  });

  it('groups the classes of a rama under each subrama heading', () => {
    create();
    loadCatalog();
    click(option(0, '21'));
    respond(children('21'), childrenOf('21'));
    click(option(1, '212'));
    respond(children('212'), childrenOf('212'));
    click(option(2, '2122'));
    respond(children('2122'), childrenOf('2122'));

    const groups = Array.from(element.querySelectorAll('.class-options[role="radiogroup"]'));
    expect(groups.map((group) => group.getAttribute('aria-labelledby'))).toEqual([
      'industry-subrama-21221',
      'industry-subrama-21222'
    ]);
    expect(groups[1].querySelectorAll('[role="radio"]')).toHaveLength(2);
    expect(groups[0].querySelector('mifosx-risk-badge')?.textContent).toContain('Medium risk');
  });

  it('clears every lower selection and cancels outstanding requests when a parent changes', () => {
    create();
    loadCatalog();
    click(option(0, '21'));
    respond(children('21'), childrenOf('21'));
    click(option(1, '211'));
    const pendingRamas = http.expectOne(children('211'));

    click(option(0, '31–33'));

    expect(pendingRamas.cancelled).toBe(true);
    respond(children('31'), childrenOf('31'));
    expect(component.subsector()).toBeNull();
    expect(component.rama()).toBeNull();
    expect(component.chosen()).toBeNull();
    expect(text('#industry-column-subsector')).toBe('Subsector · 31–33');
    expect(options(1).map((entry) => entry.querySelector('.node-code')?.textContent?.trim())).toEqual([
      '311',
      '336'
    ]);
    expect(options(2)).toHaveLength(0);
  });

  it('refuses class details that no longer match the listed class', () => {
    create();
    loadCatalog();
    click(option(0, '21'));
    respond(children('21'), childrenOf('21'));
    click(option(1, '211'));
    respond(children('211'), childrenOf('211'));
    click(option(2, '2111'));
    respond(children('2111'), childrenOf('2111'));

    click(element.querySelectorAll<HTMLElement>('.class-option')[1]);
    respond('/industry-catalog/classes/211112', industryClass({ id: 999 }));

    expect(confirmButton().disabled).toBe(true);
    expect(text('.selection-path.error')).toContain('no longer available in the active catalog');
  });

  it('opens Browse at a saved class and preselects it', () => {
    create({ selected: industryClass() });
    loadCatalog();

    respond(children('21'), childrenOf('21'));
    expect(component.subsectors().state).toBe('loading');
    http.expectOne(children('211')).flush(childrenOf('211'));
    http.expectOne(children('2111')).flush(childrenOf('2111'));
    fixture.detectChanges();

    expect(option(0, '21').getAttribute('aria-selected')).toBe('true');
    expect(option(1, '211').getAttribute('aria-selected')).toBe('true');
    expect(option(2, '2111').getAttribute('aria-selected')).toBe('true');
    expect(element.querySelector('.class-option[aria-checked="true"]')?.textContent).toContain('211112');
    expect(confirmButton().disabled).toBe(false);
  });

  it('restores a saved class under a grouped sector with its sector code, not its range', () => {
    create({ selected: manufacturingClass() });
    loadCatalog();

    const requests = [
      '31',
      '336',
      '3361'
    ].map((code) => http.expectOne(children(code)));
    requests.forEach((request: TestRequest) =>
      request.flush({ catalog: null, parent: null, childLevel: 'RAMA', nodes: [], subramas: [] })
    );
    fixture.detectChanges();
    expect(option(0, '31–33').getAttribute('aria-selected')).toBe('true');
  });

  it('shows a saved class of an older version or an inactive one without replacing it', () => {
    create({ selected: industryClass({ catalog: SCIAN_2018 }) });
    loadCatalog();

    http.expectNone((request) => request.url.includes('/children'));
    expect(text('.picker-notice')).toContain(
      '211112 · Extracción de gas natural no asociado (SCIAN 2018) can no longer be chosen'
    );
    expect(component.chosen()).toBeNull();
    expect(confirmButton().disabled).toBe(true);
  });

  it('debounces search, cancels a superseded request and keeps the server order', fakeAsync(() => {
    create();
    loadCatalog();
    const input = element.querySelector<HTMLInputElement>('#industry-class-search')!;
    const type = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    type('gas');
    tick(100);
    type('gas nat');
    tick(250);
    const first = http.expectOne((request) => request.url === '/industry-catalog/classes/search');
    expect(first.request.params.get('q')).toBe('gas nat');
    expect(first.request.params.get('limit')).toBe('25');
    expect(component.mode()).toBe('search');

    type('gas natural');
    tick(250);
    expect(first.cancelled).toBe(true);
    const results = [
      industryClass({ id: 2, code: '211112', name: 'Extracción de gas natural no asociado' }),
      industryClass({ id: 1, code: '211111', name: 'Extracción de petróleo y gas natural asociado', riskLevel: 'LOW' })
    ];
    http
      .expectOne((request) => request.params.get('q') === 'gas natural')
      .flush({ catalog: { code: 'SCIAN_MX', version: '2023' }, matchedBy: 'NAME', items: results, truncated: true });
    fixture.detectChanges();
    flush();
    fixture.detectChanges();

    const rows = Array.from(element.querySelectorAll<HTMLElement>('.result'));
    expect(rows.map((row) => row.querySelector('.node-code')?.textContent?.trim())).toEqual([
      '211112',
      '211111'
    ]);
    expect(Array.from(rows[1].querySelectorAll('.result-name mark')).map((mark) => mark.textContent)).toEqual([
      'gas',
      'natural'
    ]);
    expect(rows[0].querySelector('.result-path')?.textContent).toBe(
      '21 Minería › 211 Extracción de petróleo y gas › 2111 Extracción de petróleo y gas'
    );
    expect(text('.truncated')).toContain('Only the best matches are shown');
    expect(input.getAttribute('aria-activedescendant')).toBe('industry-class-result-0');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(component.chosen()?.code).toBe('211111');
    expect(confirmButton().disabled).toBe(false);
    flush();
  }));

  it('marks the code prefix of an exact code search and explains queries the server would reject', fakeAsync(() => {
    create();
    loadCatalog();
    component.query.setValue('211112');
    tick(250);
    http
      .expectOne((request) => request.params.get('q') === '211112')
      .flush({
        catalog: { code: 'SCIAN_MX', version: '2023' },
        matchedBy: 'CODE',
        items: [industryClass()],
        truncated: false
      });
    fixture.detectChanges();
    flush();
    fixture.detectChanges();
    expect(element.querySelector('.result .node-code mark')?.textContent).toBe('211112');

    component.query.setValue('2111121');
    tick(250);
    fixture.detectChanges();
    http.expectNone((request) => request.url === '/industry-catalog/classes/search');
    expect(text('.search-results [role="alert"]')).toBe('This code has too many digits.');

    component.query.setValue('zzz');
    tick(250);
    http
      .expectOne((request) => request.params.get('q') === 'zzz')
      .flush(
        { userMessageGlobalisationCode: 'error.msg.classification.catalog.storage.unavailable' },
        { status: 500, statusText: 'Error' }
      );
    fixture.detectChanges();
    expect(text('.search-results [role="alert"]')).toBe('The catalog could not be loaded. Try again.');
  }));

  it('shows up to three selectable shortcuts and opens Browse at the one chosen', () => {
    create();
    loadCatalog({
      officeId: 1,
      institutionFallback: true,
      items: [
        industryClass(),
        industryClass({ id: 5, code: '461110', name: 'Comercio al por menor en tiendas de abarrotes', active: false }),
        industryClass({ id: 6, code: '722511', name: 'Restaurantes', catalog: SCIAN_2018 }),
        manufacturingClass()
      ]
    });

    const chips = Array.from(element.querySelectorAll<HTMLButtonElement>('.popular-chip'));
    expect(chips.map((chip) => chip.textContent?.trim())).toEqual([
      '211112 · Extracción de gas natural no asociado',
      '336110 · Fabricación de automóviles y camionetas'
    ]);

    click(chips[0]);
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    expect(confirmButton().disabled).toBe(false);
    [
      '21',
      '211',
      '2111'
    ].forEach((code) => http.expectOne(children(code)).flush(childrenOf(code)));
    fixture.detectChanges();
    expect(element.querySelector('.class-option[aria-checked="true"]')?.textContent).toContain('211112');
  });

  it('hides the shortcuts without blocking the catalog when the popular endpoint is unavailable', () => {
    create();
    loadCatalog('error');

    expect(element.querySelector('.popular')).toBeNull();
    expect(options(0)).toHaveLength(5);
  });

  it.each([
    [
      404,
      catalogUnavailableBody,
      'not available yet'
    ],
    [
      403,
      { userMessageGlobalisationCode: 'error.msg.permission.denied' },
      'do not have permission'
    ],
    [
      503,
      {},
      'could not be loaded'
    ]
  ])('explains a catalog that answers %s', (status, body, message) => {
    create();
    http.expectOne('/industry-catalog/metadata').flush(body, { status, statusText: 'Error' });
    fixture.detectChanges();

    expect(text('.picker-state[role="alert"]')).toContain(message);
    expect(element.querySelector('.picker-state button') !== null).toBe(status === 503);
  });

  it('treats a catalog without an active version as unavailable', () => {
    create();
    http.expectOne('/industry-catalog/metadata').flush(industryMetadata({ activeVersion: null, activeEntries: 0 }));
    fixture.detectChanges();

    expect(text('.picker-state[role="alert"]')).toContain('not available yet');
  });

  it('moves through and between columns with the keyboard', () => {
    create();
    loadCatalog();
    const keydown = (target: HTMLElement, key: string) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };

    expect(options(0).filter((entry) => entry.tabIndex === 0)).toHaveLength(1);
    option(0, '11').focus();
    keydown(option(0, '11'), 'ArrowDown');
    expect(document.activeElement).toBe(option(0, '21'));
    keydown(option(0, '21'), 'Enter');
    respond(children('21'), childrenOf('21'));
    keydown(option(0, '21'), 'ArrowRight');
    expect(document.activeElement).toBe(option(1, '211'));
    keydown(option(1, '211'), 'ArrowLeft');
    expect(document.activeElement).toBe(option(0, '21'));
    keydown(option(0, '21'), '/');
    expect(document.activeElement?.id).toBe('industry-class-search');
  });

  it('opens about 1200 × 760 on desktop and full screen on small screens', () => {
    create();
    loadCatalog();
    const dialog = { open: jest.fn() } as unknown as MatDialog;
    const breakpoints = (small: boolean) => ({ isMatched: () => small }) as unknown as BreakpointObserver;
    const selected: IndustryClass = industryClass();

    IndustryClassPickerDialogComponent.open(dialog, breakpoints(false), { selected });
    IndustryClassPickerDialogComponent.open(dialog, breakpoints(true));

    const [
      desktop,
      mobile
    ] = (dialog.open as jest.Mock).mock.calls.map((call) => call[1]);
    expect(desktop).toEqual(
      expect.objectContaining({
        width: 'min(1200px, calc(100vw - 32px))',
        height: 'min(760px, calc(100dvh - 32px))',
        data: { selected },
        restoreFocus: true
      })
    );
    expect(mobile).toEqual(expect.objectContaining({ width: '100vw', height: '100dvh' }));
    expect(mobile.panelClass).toContain('industry-class-picker-fullscreen');
  });
});
