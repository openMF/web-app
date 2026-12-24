/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { environment } from 'environments/environment';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { SystemService } from '../system.service';
import { Code, CodeValue } from './code-presentation';
import { CodesComponent, SEARCH_DEBOUNCE_MS } from './codes.component';

const CODES: Code[] = [
  { id: 1, name: 'Gender', systemDefined: true },
  { id: 2, name: 'LoanPurpose', systemDefined: true },
  { id: 3, name: 'ADDRESS_TYPE', systemDefined: true },
  { id: 4, name: 'HouseType', systemDefined: false }
];

const VALUES: CodeValue[] = [
  { id: 11, name: 'Female', position: 2, active: false },
  { id: 10, name: 'Male', description: 'A man', position: 1, active: true }
];

describe('CodesComponent', () => {
  let fixture: ComponentFixture<CodesComponent>;
  let component: CodesComponent;
  let systemService: { getCodeValues: jest.Mock };
  let permissions: string[];

  const enableRBAC = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.codes-row'));
  const names = () => rows().map((row) => row.querySelector('.codes-name')!.textContent!.trim());
  const detail = () => element().querySelector<HTMLElement>('.codes-detail');
  const values = () => Array.from(element().querySelectorAll('.codes-values li'));

  beforeEach(async () => {
    permissions = ['ALL_FUNCTIONS'];
    systemService = { getCodeValues: jest.fn().mockReturnValue(of(VALUES)) };
    await TestBed.configureTestingModule({
      imports: [
        CodesComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of({ codes: CODES }) } },
        { provide: SystemService, useValue: systemService },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(CodesComponent);
    component = fixture.componentInstance;
  });

  it('shows readable names, with the name of the code below when it differs', () => {
    fixture.detectChanges();
    expect(names()).toEqual([
      'Gender',
      'Loan Purpose',
      'Address Type',
      'HouseType'
    ]);
    expect(rows()[1].querySelector('.codes-name-cell')!.textContent).toContain('LoanPurpose');
    expect(rows()[0].querySelector('.codes-name-cell .codes-secondary')).toBeNull();
  });

  it('combines the filters and counts what each choice would show', () => {
    fixture.detectChanges();
    expect(component.categories()).toEqual([
      'clients',
      'address',
      'loans',
      'other'
    ]);

    component.typeControl.setValue('CUSTOM');
    fixture.detectChanges();
    expect(names()).toEqual(['HouseType']);
    expect(component.categoryCounts().get('other')).toBe(1);
    expect(component.categoryCounts().get('loans')).toBeUndefined();

    component.categoryControl.setValue('loans');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
    expect(component.typeCounts().get('SYSTEM')).toBe(1);
  });

  it('searches both names and offers to clear filters that match nothing', fakeAsync(() => {
    fixture.detectChanges();
    [
      'loan purpose',
      'loanpurpose'
    ].forEach((search) => {
      component.searchControl.setValue(search);
      tick(SEARCH_DEBOUNCE_MS);
      fixture.detectChanges();
      expect(names()).toEqual(['Loan Purpose']);
    });

    component.categoryControl.setValue('address');
    fixture.detectChanges();
    expect(element().querySelector('.codes-message button')).not.toBeNull();
    component.clearFilters();
    tick(SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
  }));

  it('selects All again when the selected chip is cleared', () => {
    component.categoryControl.setValue('loans');
    component.categoryControl.setValue(null as any);
    expect(component.categoryControl.value).toBe('ALL');
  });

  it('sorts by the readable name without regard to case', () => {
    fixture.detectChanges();
    component.sort.sort({ id: 'name', start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()).toEqual([
      'Address Type',
      'Gender',
      'HouseType',
      'Loan Purpose'
    ]);
  });

  it('opens the values of a code in their order, and closes them', () => {
    fixture.detectChanges();
    rows()[0].click();
    fixture.detectChanges();
    expect(systemService.getCodeValues).toHaveBeenCalledWith('1');
    expect(values().map((value) => value.querySelector('.codes-value-name')!.textContent)).toEqual([
      'Male',
      'Female'
    ]);
    expect(values()[0].textContent).toContain('A man');
    expect(values()[0].textContent).not.toContain('Inactive');
    expect(values()[1].textContent).toContain('Inactive');

    rows()[0].click();
    fixture.detectChanges();
    expect(detail()).toBeNull();
  });

  it('ignores the values of a code that is no longer selected', () => {
    const slow = new Subject<CodeValue[]>();
    systemService.getCodeValues.mockReturnValueOnce(slow).mockReturnValueOnce(of([VALUES[1]]));
    fixture.detectChanges();
    rows()[0].click();
    fixture.detectChanges();
    expect(detail()!.querySelector('mat-progress-bar')).not.toBeNull();

    rows()[1].click();
    slow.next(VALUES);
    fixture.detectChanges();
    expect(values()).toHaveLength(1);
  });

  it('says when a code has no values', () => {
    systemService.getCodeValues.mockReturnValue(of([]));
    fixture.detectChanges();
    rows()[0].click();
    fixture.detectChanges();
    expect(detail()!.textContent).toContain('labels.text.No data found');
  });

  it('offers to load the values again when that fails', () => {
    systemService.getCodeValues.mockReturnValueOnce(throwError(() => new Error('offline')));
    fixture.detectChanges();
    rows()[0].click();
    fixture.detectChanges();
    detail()!.querySelector<HTMLElement>('[role="alert"] button')!.click();
    fixture.detectChanges();
    expect(values()).toHaveLength(2);
    expect(detail()!.querySelector('[role="alert"]')).toBeNull();
  });

  it('offers to edit only the codes someone created', () => {
    fixture.detectChanges();
    expect(rows().map((row) => !!row.querySelector('.codes-actions-cell button'))).toEqual([
      false,
      false,
      false,
      true
    ]);
  });

  it('hides the create and edit buttons without permission', () => {
    permissions = ['READ_CODE'];
    environment.productionModeEnableRBAC = true;
    // The buttons read the permissions when they are created.
    fixture = TestBed.createComponent(CodesComponent);
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
    expect(element().querySelector('.codes-summary button')).toBeNull();
    expect(element().querySelector('.codes-actions-cell button')).toBeNull();
  });

  it('shows translated names of the codes that come with Fineract', () => {
    fixture.detectChanges();
    const translateService = TestBed.inject(TranslateService);
    translateService.setTranslation('es', { labels: { inputs: { Gender: 'Género', HouseType: 'Casa' } } });
    translateService.use('es');
    fixture.detectChanges();
    expect(names()).toContain('Género');
    expect(names()).toContain('HouseType');
  });
});
