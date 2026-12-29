/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { PreviewQuestion } from '../survey-presentation';
import { SurveyPreviewComponent } from './survey-preview.component';

describe('SurveyPreviewComponent', () => {
  let fixture: ComponentFixture<SurveyPreviewComponent>;

  const water: PreviewQuestion = {
    id: 1,
    text: 'Where does your water come from?',
    description: 'Main source',
    options: [
      { id: 11, text: 'Tap', value: 10 },
      { id: 12, text: 'River', value: -10 }
    ]
  };
  const roof: PreviewQuestion = {
    id: 2,
    text: '',
    description: '',
    options: [
      { id: 21, text: 'Iron', value: 5 },
      { id: 22, text: '', value: null }
    ]
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        SurveyPreviewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([])
      ]
    });
    fixture = TestBed.createComponent(SurveyPreviewComponent);
    show([
      water,
      roof
    ]);
  });

  function show(questions: PreviewQuestion[]) {
    fixture.componentRef.setInput('questions', questions);
    fixture.detectChanges();
  }

  function pick(index: number) {
    fixture.nativeElement.querySelectorAll('input[type="radio"]')[index].click();
    fixture.detectChanges();
  }

  const score = () => fixture.nativeElement.querySelector('.preview-score-value').textContent.trim();
  const bar = () => fixture.nativeElement.querySelector('.preview-bar-fill').style.width;
  const resetButton = (): HTMLButtonElement => fixture.nativeElement.querySelector('.preview-score button');

  it('shows the questions with their answers', () => {
    const questions = [...fixture.nativeElement.querySelectorAll('.preview-question')].map((item) => item.textContent);

    expect(questions).toHaveLength(2);
    expect(questions[0]).toContain('Where does your water come from?');
    expect(questions[0]).toContain('Main source');
    expect(questions[0]).toContain('River');
  });

  it('names questions and answers that have no text yet', () => {
    const question = fixture.nativeElement.querySelectorAll('.preview-question')[1].textContent;

    expect(question).toContain('labels.heading.Question');
    expect(question).toContain('labels.inputs.Option 2');
  });

  it('adds up the points of the picked answers', () => {
    expect(score()).toBe('0');
    expect(bar()).toBe('0%');

    pick(0);
    expect(score()).toBe('10');
    pick(2);
    expect(score()).toBe('15');
    expect(bar()).toBe('100%');
    pick(1);
    expect(score()).toBe('-5');
  });

  it('counts an answer without points as zero', () => {
    show([roof]);
    pick(1);

    expect(score()).toBe('0');
    expect(bar()).toBe('0%');
    expect(fixture.nativeElement.querySelector('.preview-range').textContent).toMatch(/: 0.*: 5/s);
  });

  it('keeps the answers when the questions are reordered', () => {
    pick(0);
    show([
      roof,
      water
    ]);

    expect(score()).toBe('10');
    expect(fixture.nativeElement.querySelectorAll('input[type="radio"]')[2].checked).toBe(true);
  });

  it('forgets the answer of a question that is removed', () => {
    pick(0);
    pick(2);
    show([roof]);

    expect(score()).toBe('5');
  });

  it('clears the answers', () => {
    expect(resetButton().disabled).toBe(true);
    pick(0);
    resetButton().click();
    fixture.detectChanges();

    expect(score()).toBe('0');
    expect(fixture.nativeElement.querySelector('input:checked')).toBeNull();
  });

  it('highlights the active question', () => {
    fixture.componentRef.setInput('activeId', 2);
    fixture.detectChanges();

    const active = fixture.nativeElement.querySelectorAll('.preview-question-active');
    expect(active).toHaveLength(1);
    expect(active[0].textContent).toContain('Iron');
  });
});
