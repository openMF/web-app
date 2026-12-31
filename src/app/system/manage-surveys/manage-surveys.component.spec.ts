/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { SystemService } from '../system.service';
import { ManageSurveysComponent } from './manage-surveys.component';
import { Survey } from './survey.model';

describe('ManageSurveysComponent', () => {
  let fixture: ComponentFixture<ManageSurveysComponent>;
  let component: ManageSurveysComponent;
  let systemService: { getSurveys: jest.Mock; activateSurvey: jest.Mock; deactivateSurvey: jest.Mock };

  function survey(id: number, name: string, active: boolean, questionCount = 1): Survey {
    return {
      id,
      name,
      key: `key-${id}`,
      countryCode: 'KE',
      description: '',
      validFrom: '2020-01-01',
      validTo: active ? '2999-01-01' : '2020-01-02',
      questionDatas: Array.from({ length: questionCount }, (_, index) => ({
        id: id * 100 + index,
        key: `q${index + 1}`,
        text: `Question ${index + 1}`,
        description: '',
        sequenceNo: index + 1,
        responseDatas: [
          { id: 1, text: 'Yes', value: 5, sequenceNo: 1 },
          { id: 2, text: 'No', value: -1, sequenceNo: 2 }
        ]
      }))
    };
  }

  const water = survey(1, 'Water', true, 5);
  const housing = survey(2, 'Housing', false);

  function open(surveys: Survey[] = [
      water,
      housing
    ], permissions = ['ALL_FUNCTIONS']) {
    systemService = {
      getSurveys: jest.fn(() => of([])),
      activateSurvey: jest.fn(() => of({})),
      deactivateSurvey: jest.fn(() => of({}))
    };
    TestBed.configureTestingModule({
      imports: [
        ManageSurveysComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { surveys } } } },
        { provide: SystemService, useValue: systemService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ManageSurveysComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const rbacEnabled = environment.productionModeEnableRBAC;

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  const all = (selector: string): HTMLElement[] => [...fixture.nativeElement.querySelectorAll(selector)];
  const names = () => all('.survey-card-link').map((link) => link.textContent.trim());

  it('shows a card for each survey by name', () => {
    open();

    expect(names()).toEqual([
      'Housing',
      'Water'
    ]);
    expect(all('.survey-card-status').map((status) => status.textContent.trim())).toEqual([
      'labels.inputs.Inactive',
      'labels.inputs.Active'
    ]);
  });

  it('shows the first questions, how many more there are and the range of the score', () => {
    open();
    const card = all('.survey-card')[1];

    expect(card.querySelectorAll('.survey-card-questions li')).toHaveLength(3);
    expect(card.querySelector('.survey-card-more').textContent).toBe('+2');
    expect(card.querySelector('.survey-card-figures').textContent).toContain('-5 – 25');
  });

  it('finds surveys by name and key and counts them by status', () => {
    open();
    component.searchControl.setValue(' WAT ');
    fixture.detectChanges();

    expect(names()).toEqual(['Water']);
    expect(component.counts()).toEqual({ ALL: 1, ACTIVE: 1, INACTIVE: 0 });

    component.searchControl.setValue('key-2');
    fixture.detectChanges();
    expect(names()).toEqual(['Housing']);
  });

  it('filters by status', () => {
    open();
    component.statusControl.setValue('INACTIVE');
    fixture.detectChanges();

    expect(names()).toEqual(['Housing']);
  });

  it('goes back to all surveys when the selected status is clicked again', () => {
    open();
    const chips = all('mat-chip-option');
    const selected = () => chips.map((chip) => chip.classList.contains('mat-mdc-chip-selected'));
    const active = chips[1].querySelector('button');

    active.click();
    fixture.detectChanges();
    expect(names()).toEqual(['Water']);
    expect(selected()).toEqual([
      false,
      true,
      false
    ]);

    active.click();
    fixture.detectChanges();
    expect(names()).toEqual([
      'Housing',
      'Water'
    ]);
    expect(component.statusControl.value).toBe('ALL');
    expect(selected()).toEqual([
      true,
      false,
      false
    ]);
  });

  it('clears filters that match nothing', () => {
    open();
    component.searchControl.setValue('nothing');
    component.statusControl.setValue('ACTIVE');
    fixture.detectChanges();
    expect(names()).toEqual([]);

    all('.surveys-message button')[0].click();
    fixture.detectChanges();

    expect(names()).toHaveLength(2);
  });

  it('has a message without a filter button when there are no surveys', () => {
    open([]);

    expect(all('.surveys-message')[0].textContent).toContain('labels.text.No data found');
    expect(all('.surveys-message button')).toHaveLength(0);
  });

  it('activates a survey and loads its new dates', () => {
    open();
    systemService.getSurveys.mockReturnValue(
      of([
        water,
        survey(2, 'Housing', true)
      ])
    );

    all('.survey-card-actions button')[0].click();
    fixture.detectChanges();

    expect(systemService.activateSurvey).toHaveBeenCalledWith(2);
    expect(component.counts().ACTIVE).toBe(2);
    expect(component.changingId()).toBeNull();
  });

  it('deactivates an active survey, one request at a time', () => {
    open();
    const response = new Subject();
    systemService.deactivateSurvey.mockReturnValue(response);
    const button = all('.survey-card')[1].querySelector('button');

    button.click();
    fixture.detectChanges();
    button.click();

    expect(systemService.deactivateSurvey).toHaveBeenCalledTimes(1);
    expect(systemService.deactivateSurvey).toHaveBeenCalledWith(1);
    expect(systemService.activateSurvey).not.toHaveBeenCalled();
  });

  it('loads the surveys again without repeating a change when the reload fails', () => {
    open();
    systemService.getSurveys.mockReturnValue(throwError(() => new Error('Offline')));
    const toggle = () => all('.survey-card-actions button')[0] as HTMLButtonElement;

    toggle().click();
    fixture.detectChanges();
    expect(all('.surveys-stale')).toHaveLength(1);
    expect(toggle().disabled).toBe(true);

    systemService.getSurveys.mockReturnValue(
      of([
        water,
        survey(2, 'Housing', true)
      ])
    );
    all('.surveys-stale button')[0].click();
    fixture.detectChanges();

    expect(systemService.activateSurvey).toHaveBeenCalledTimes(1);
    expect(all('.surveys-stale')).toHaveLength(0);
    expect(toggle().disabled).toBe(false);
    expect(component.counts().ACTIVE).toBe(2);
  });

  it('updates the status when a new day starts', () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 4, 1, 23, 59, 30));
    open([{ ...water, validTo: '2026-05-01' }]);
    expect(component.counts().ACTIVE).toBe(1);

    jest.advanceTimersByTime(60_000);
    fixture.detectChanges();

    expect(component.counts()).toEqual({ ALL: 1, ACTIVE: 0, INACTIVE: 1 });
    expect(all('.survey-card-active')).toHaveLength(0);
  });

  it('moves the paginator back when the last page becomes empty', () => {
    const surveys = Array.from({ length: 13 }, (_, index) => survey(index + 1, `Survey ${index + 1}`, true));
    open(surveys);
    component.statusControl.setValue('ACTIVE');
    component.changePage({ pageIndex: 1, pageSize: 12, length: 13 });
    fixture.detectChanges();
    expect(names()).toEqual(['Survey 13']);

    systemService.getSurveys.mockReturnValue(
      of([
        ...surveys.slice(0, 12),
        survey(13, 'Survey 13', false)
      ])
    );
    all('.survey-card-actions button')[0].click();
    fixture.detectChanges();

    expect(names()).toHaveLength(12);
    expect(all('.mat-mdc-paginator-range-label')[0].textContent).toContain('1 – 12 of 12');
  });

  it('shows the surveys in pages and starts at the first page after a search', () => {
    open(Array.from({ length: 14 }, (_, index) => survey(index + 1, `Survey ${index + 1}`, true)));
    expect(names()).toHaveLength(12);

    component.changePage({ pageIndex: 1, pageSize: 12, length: 14 });
    fixture.detectChanges();
    expect(names()).toEqual([
      'Survey 13',
      'Survey 14'
    ]);

    component.searchControl.setValue('survey');
    fixture.detectChanges();
    expect(names()[0]).toBe('Survey 1');
  });

  it.each([
    { permission: 'UPDATE_SURVEY', buttons: 2 },
    { permission: 'UPDATE_REPORT', buttons: 0 }
  ])('offers $buttons edit buttons with $permission', ({ permission, buttons }) => {
    environment.productionModeEnableRBAC = true;
    open(undefined, [permission]);

    expect(all('[aria-label^="labels.buttons.Edit"]')).toHaveLength(buttons);
    expect(names()).toHaveLength(2);
  });
});
