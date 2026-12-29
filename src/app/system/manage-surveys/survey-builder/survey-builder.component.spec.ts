/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CdkDragDrop } from '@angular/cdk/drag-drop';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of } from 'rxjs';
import { SystemService } from '../../system.service';
import { Survey } from '../survey.model';
import { SurveyBuilderComponent } from './survey-builder.component';

describe('SurveyBuilderComponent', () => {
  let fixture: ComponentFixture<SurveyBuilderComponent>;
  let component: SurveyBuilderComponent;
  let navigate: jest.SpyInstance;
  let systemService: { createSurvey: jest.Mock; editSurvey: jest.Mock };

  const survey: Survey = {
    id: 7,
    key: 'ppi',
    name: 'Poverty index',
    countryCode: 'KE',
    description: '',
    questionDatas: [
      {
        id: 1,
        key: 'q1',
        text: 'Water?',
        description: '',
        sequenceNo: 1,
        responseDatas: [
          { id: 11, text: 'Tap', value: 10, sequenceNo: 1 },
          { id: 12, text: 'River', value: 0, sequenceNo: 2 }
        ]
      },
      {
        id: 2,
        key: 'q2',
        text: 'Roof?',
        description: '',
        sequenceNo: 2,
        responseDatas: [{ id: 21, text: 'Iron', value: 5, sequenceNo: 1 }]
      }
    ]
  };

  function open(data: { survey?: Survey } = {}, response: Observable<unknown> = of({})) {
    systemService = { createSurvey: jest.fn(() => response), editSurvey: jest.fn(() => response) };
    TestBed.configureTestingModule({
      imports: [
        SurveyBuilderComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
        { provide: SystemService, useValue: systemService }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(SurveyBuilderComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const all = (selector: string): HTMLElement[] => [...fixture.nativeElement.querySelectorAll(selector)];
  const entries = () => all('.builder-entries .builder-entry');
  const texts = () => component.questions.controls.map(({ controls }) => controls.text.value);

  function click(element: HTMLElement) {
    element.click();
    fixture.detectChanges();
  }

  const clickLabel = (label: string) => click(all(`.builder-editor [aria-label="${label}"]`)[0]);
  const save = () => click(all('.builder-bar button[type="submit"]')[0]);

  function type(selector: string, value: string) {
    const field = all(selector)[0] as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('creates a survey from what is typed', () => {
    open();
    type('[formControlName="name"]', 'Poverty index');
    type('[formControlName="key"]', 'ppi');
    type('[formControlName="countryCode"]', 'ke');
    click(entries()[0]);
    type('[formControlName="text"]', 'Water?');
    clickLabel('labels.buttons.Delete labels.inputs.Option 2');
    type('.builder-option [formControlName="text"]', 'Tap');
    type('.builder-option [formControlName="value"]', '10');

    save();

    expect(systemService.createSurvey).toHaveBeenCalledWith({
      key: 'ppi',
      name: 'Poverty index',
      countryCode: 'KE',
      description: '',
      questionDatas: [
        {
          key: 'q1',
          text: 'Water?',
          description: '',
          sequenceNo: 1,
          responseDatas: [{ text: 'Tap', value: 10, sequenceNo: 1 }]
        }
      ]
    });
    expect(navigate).toHaveBeenCalledWith(['../'], { relativeTo: TestBed.inject(ActivatedRoute) });
  });

  it('updates the survey that the route resolves', () => {
    open({ survey });
    type('[formControlName="name"]', 'New name');

    save();

    expect(systemService.createSurvey).not.toHaveBeenCalled();
    expect(systemService.editSurvey).toHaveBeenCalledWith('7', expect.objectContaining({ name: 'New name' }));
  });

  it('lists the questions with the range of their points', () => {
    open({ survey });

    expect(entries()[0].textContent).toContain('Water?');
    expect(entries()[0].textContent).toContain('0 – 10');
    expect(entries()[1].textContent).toMatch(/: 5\s*$/);
  });

  it('shows what is typed in the preview', () => {
    open({ survey });
    click(entries()[1]);
    type('[formControlName="text"]', 'What is the roof made of?');

    const active = all('.preview-question-active');
    expect(active).toHaveLength(1);
    expect(active[0].textContent).toContain('What is the roof made of?');
  });

  it('adds a question with a free key and selects it', () => {
    open({ survey });
    click(all('.builder-add')[0]);

    expect(component.questions).toHaveLength(3);
    expect(component.selected()).toBe(component.questions.at(2));
    expect(component.selected().controls.key.value).toBe('q3');
  });

  it('puts a copy below the question', () => {
    open({ survey });
    click(entries()[0]);
    clickLabel('labels.buttons.Duplicate');

    expect(texts()).toEqual([
      'Water?',
      'Water?',
      'Roof?'
    ]);
    expect(component.questions.at(1).controls.key.value).toBe('q3');
    expect(component.selected()).toBe(component.questions.at(1));
  });

  it('moves a question with the buttons and keeps it selected', () => {
    open({ survey });
    click(entries()[0]);
    clickLabel('labels.buttons.Move Down');

    expect(texts()).toEqual([
      'Roof?',
      'Water?'
    ]);
    expect(component.selected().controls.text.value).toBe('Water?');
    expect((all('[aria-label="labels.buttons.Move Down"]')[0] as HTMLButtonElement).disabled).toBe(true);

    clickLabel('labels.buttons.Move Up');
    expect(texts()).toEqual([
      'Water?',
      'Roof?'
    ]);
  });

  it('saves questions and answers in the order they are dropped', () => {
    open({ survey });
    component.dropOption(
      { previousIndex: 0, currentIndex: 1 } as CdkDragDrop<unknown>,
      component.questions.at(0).controls.responseDatas
    );
    component.dropQuestion({ previousIndex: 0, currentIndex: 1 } as CdkDragDrop<unknown>);

    component.submit();

    const { questionDatas } = systemService.editSurvey.mock.calls[0][1];
    expect(
      questionDatas.map(({ text, sequenceNo }: { text: string; sequenceNo: number }) => [
        text,
        sequenceNo
      ])
    ).toEqual([
      [
        'Roof?',
        1
      ],
      [
        'Water?',
        2
      ]
    ]);
    expect(questionDatas[1].responseDatas.map(({ text }: { text: string }) => text)).toEqual([
      'River',
      'Tap'
    ]);
  });

  it('selects the next question after one is deleted, and keeps the last one', () => {
    open({ survey });
    click(entries()[0]);
    clickLabel('labels.buttons.Delete Question');

    expect(texts()).toEqual(['Roof?']);
    expect(component.selected()).toBe(component.questions.at(0));
    expect((all('[aria-label="labels.buttons.Delete Question"]')[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens the first incomplete part instead of saving', () => {
    open({ survey });
    click(all('.builder-add')[0]);
    click(entries()[0]);

    save();

    expect(systemService.editSurvey).not.toHaveBeenCalled();
    expect(component.selected()).toBe(component.questions.at(2));
    expect(all('.builder-incomplete')).toHaveLength(1);
    expect(all('.builder-editor mat-error').length).toBeGreaterThan(0);
  });

  it('opens the details first when they are incomplete', () => {
    open();
    click(entries()[0]);

    save();

    expect(component.selected()).toBeNull();
    expect(all('.builder-incomplete')).toHaveLength(2);
  });

  it('sends one request when Save is clicked twice', () => {
    const response = new Subject<unknown>();
    open({ survey }, response);

    save();
    component.submit();
    expect(systemService.editSurvey).toHaveBeenCalledTimes(1);
    expect(component.isSaving()).toBe(true);

    response.next({});
    response.complete();
    expect(component.isSaving()).toBe(false);
  });

  it('blocks editing while it saves', () => {
    const response = new Subject<unknown>();
    open({ survey }, response);
    const isBlocked = () => all('.builder-body')[0].hasAttribute('inert');
    expect(isBlocked()).toBe(false);

    save();
    expect(isBlocked()).toBe(true);

    response.error(new Error('Not saved'));
    fixture.detectChanges();
    expect(isBlocked()).toBe(false);
  });

  it('keeps a change made after Save was clicked as unsaved', () => {
    const response = new Subject<unknown>();
    open({ survey }, response);
    component.form.controls.name.setValue('Submitted name');
    save();
    component.form.controls.name.setValue('Later name');

    response.next({});

    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('knows whether there is something to lose', () => {
    open({ survey });
    expect(component.hasUnsavedChanges()).toBe(false);

    type('[formControlName="name"]', 'New name');
    expect(component.hasUnsavedChanges()).toBe(true);
    expect(all('.builder-unsaved')).toHaveLength(1);

    type('[formControlName="name"]', 'Poverty index');
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('has nothing to lose after saving', () => {
    open({ survey });
    type('[formControlName="name"]', 'New name');

    save();

    expect(component.hasUnsavedChanges()).toBe(false);
  });
});
