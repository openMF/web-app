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
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import { Survey } from '../survey.model';
import { ViewSurveyComponent } from './view-survey.component';

describe('ViewSurveyComponent', () => {
  let fixture: ComponentFixture<ViewSurveyComponent>;

  const survey: Survey = {
    id: 7,
    key: 'ppi',
    name: 'Poverty index',
    countryCode: 'KE',
    description: 'For new clients',
    validFrom: '2020-01-01',
    validTo: '2999-01-01',
    questionDatas: [
      {
        id: 2,
        key: 'roof',
        text: 'Roof?',
        description: '',
        sequenceNo: 2,
        responseDatas: [{ id: 21, text: 'Iron', value: 5, sequenceNo: 1 }]
      },
      {
        id: 1,
        key: 'water',
        text: 'Water?',
        description: 'Main source',
        sequenceNo: 1,
        responseDatas: [
          { id: 12, text: 'Well', value: 5, sequenceNo: 2 },
          { id: 11, text: 'Tap', value: 20, sequenceNo: 1 },
          { id: 13, text: 'River', value: 0, sequenceNo: 3 }
        ]
      }
    ]
  };

  function open(data: Survey = survey, permissions = ['ALL_FUNCTIONS']) {
    TestBed.configureTestingModule({
      imports: [
        ViewSurveyComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { survey: data } } } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(ViewSurveyComponent);
    fixture.detectChanges();
  }

  const rbacEnabled = environment.productionModeEnableRBAC;

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  const all = (selector: string): HTMLElement[] => [...fixture.nativeElement.querySelectorAll(selector)];

  it('shows the details of the survey', () => {
    open();
    const summary = all('.view-summary')[0].textContent;

    for (const text of [
      'Poverty index',
      'For new clients',
      'ppi',
      'KE',
      '5 – 25',
      'labels.inputs.Active'
    ]) {
      expect(summary).toContain(text);
    }
  });

  it('shows the questions in order with their keys', () => {
    open();
    const questions = all('.view-question').map((question) => question.textContent);

    expect(questions).toHaveLength(2);
    expect(questions[0]).toContain('Water?');
    expect(questions[0]).toContain('water');
    expect(questions[0]).toContain('Main source');
    expect(questions[1]).toContain('Roof?');
  });

  it('compares the answers of a question by their points', () => {
    open();
    const bars = all('.view-question')[0].querySelectorAll<HTMLElement>('.view-bar > span');

    expect(Array.from(bars).map((bar) => bar.style.width)).toEqual([
      '100%',
      '25%',
      '0%'
    ]);
  });

  it('lets the survey be tried', () => {
    open();
    all('.preview input[type="radio"]')[0].click();
    fixture.detectChanges();

    expect(all('.preview-score-value')[0].textContent).toBe('20');
  });

  it('has a message for a survey without questions', () => {
    open({ ...survey, questionDatas: [], validTo: '2020-01-02' });

    expect(all('.view-questions')[0].textContent).toContain('labels.text.No data found');
    expect(all('.view-status-active')).toHaveLength(0);
  });

  it.each([
    { permission: 'UPDATE_SURVEY', buttons: 1 },
    { permission: 'UPDATE_REPORT', buttons: 0 }
  ])('offers $buttons edit buttons with $permission', ({ permission, buttons }) => {
    environment.productionModeEnableRBAC = true;
    open(survey, [permission]);
    expect(all('.view-summary button')).toHaveLength(buttons);
  });
});
