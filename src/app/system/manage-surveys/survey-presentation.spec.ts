/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { QuestionData } from './survey.model';
import {
  PreviewQuestion,
  isActiveSurvey,
  positionInRange,
  questionRange,
  surveyRange,
  toPreviewQuestions
} from './survey-presentation';

function question(...values: (number | null)[]): PreviewQuestion {
  return {
    id: 1,
    text: 'Question',
    description: '',
    options: values.map((value, index) => ({ id: index, text: 'Answer', value }))
  };
}

describe('survey presentation', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('puts questions and answers in the order they are asked', () => {
    const saved = [
      { id: 2, key: 'b', text: 'Second', sequenceNo: 2, responseDatas: [] },
      {
        id: 1,
        key: 'a',
        text: 'First',
        description: 'Hint',
        sequenceNo: 1,
        responseDatas: [
          { id: 12, text: 'No', value: 0, sequenceNo: 2 },
          { id: 11, text: 'Yes', value: 5, sequenceNo: 1 }
        ]
      }
    ] as QuestionData[];

    expect(toPreviewQuestions(saved)).toEqual([
      {
        id: 1,
        text: 'First',
        description: 'Hint',
        options: [
          { id: 11, text: 'Yes', value: 5 },
          { id: 12, text: 'No', value: 0 }
        ]
      },
      { id: 2, text: 'Second', description: '', options: [] }
    ]);
    expect(saved[0].id).toBe(2);
  });

  it('has no questions for a survey without any', () => {
    expect(toPreviewQuestions(undefined)).toEqual([]);
    expect(surveyRange([])).toEqual({ min: 0, max: 0 });
  });

  it('takes the lowest and the highest points of a question', () => {
    expect(questionRange(question(3, -2, 7))).toEqual({ min: -2, max: 7 });
  });

  it('counts answers without points as zero in the range', () => {
    expect(questionRange(question(null, 4, null))).toEqual({ min: 0, max: 4 });
    expect(questionRange(question(-3, null))).toEqual({ min: -3, max: 0 });
    expect(questionRange(question(null))).toEqual({ min: 0, max: 0 });
  });

  it('adds up the ranges of all questions', () => {
    expect(
      surveyRange([
        question(0, 5),
        question(-3, 10)
      ])
    ).toEqual({ min: -3, max: 15 });
  });

  it('places a score within its range', () => {
    expect(positionInRange(5, { min: 0, max: 20 })).toBe(25);
    expect(positionInRange(0, { min: -10, max: 10 })).toBe(50);
    expect(positionInRange(30, { min: 0, max: 20 })).toBe(100);
    expect(positionInRange(-5, { min: 0, max: 20 })).toBe(0);
    expect(positionInRange(0, { min: 0, max: 0 })).toBe(100);
  });

  it('is active from the first to the last day', () => {
    const survey = { validFrom: '2026-05-01', validTo: '2026-05-31' };

    expect(isActiveSurvey(survey, '2026-04-30')).toBe(false);
    expect(isActiveSurvey(survey, '2026-05-01')).toBe(true);
    expect(isActiveSurvey(survey, '2026-05-31')).toBe(true);
    expect(isActiveSurvey(survey, '2026-06-01')).toBe(false);
  });

  it.each([
    [
      'just after midnight',
      0,
      30
    ],
    [
      'just before midnight',
      23,
      30
    ]
  ])('uses the local date %s', (_, hours, minutes) => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 4, 1, hours, minutes));

    expect(isActiveSurvey({ validFrom: '2026-05-01', validTo: '2126-05-01' })).toBe(true);
    expect(isActiveSurvey({ validFrom: '2020-01-01', validTo: '2026-04-30' })).toBe(false);
    expect(isActiveSurvey({ validFrom: '2026-05-02', validTo: '2126-05-01' })).toBe(false);
  });
});
