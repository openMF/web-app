/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Survey } from './survey.model';
import {
  controlId,
  copyQuestion,
  createOptionForm,
  createSurveyForm,
  freeQuestionKey,
  moveControl,
  toFormPreview,
  toSurveyPayload
} from './survey-form';

function savedSurvey(): Survey {
  return {
    id: 7,
    key: 'ppi',
    name: 'Poverty index',
    countryCode: 'KE',
    description: undefined,
    questionDatas: [
      {
        id: 2,
        key: 'roof',
        text: 'Roof?',
        description: '',
        sequenceNo: 2,
        responseDatas: [{ id: 21, text: 'Iron', value: 4, sequenceNo: 1 }]
      },
      {
        id: 1,
        key: 'size',
        text: 'Household size?',
        description: 'Count everybody',
        sequenceNo: 1,
        responseDatas: [
          { id: 12, text: 'More', value: 0, sequenceNo: 2 },
          { id: 11, text: 'Up to three', value: 10, sequenceNo: 1 }
        ]
      }
    ]
  };
}

describe('survey form', () => {
  it('starts a new survey with one question that has two answers', () => {
    const form = createSurveyForm();

    expect(form.controls.questionDatas).toHaveLength(1);
    expect(form.controls.questionDatas.at(0).controls.key.value).toBe('q1');
    expect(form.controls.questionDatas.at(0).controls.responseDatas).toHaveLength(2);
    expect(form.valid).toBe(false);
  });

  it('sends a saved survey back in its order', () => {
    const form = createSurveyForm(savedSurvey());

    expect(form.valid).toBe(true);
    expect(toSurveyPayload(form)).toEqual({
      key: 'ppi',
      name: 'Poverty index',
      countryCode: 'KE',
      description: '',
      questionDatas: [
        {
          key: 'size',
          text: 'Household size?',
          description: 'Count everybody',
          sequenceNo: 1,
          responseDatas: [
            { text: 'Up to three', value: 10, sequenceNo: 1 },
            { text: 'More', value: 0, sequenceNo: 2 }
          ]
        },
        {
          key: 'roof',
          text: 'Roof?',
          description: '',
          sequenceNo: 2,
          responseDatas: [{ text: 'Iron', value: 4, sequenceNo: 1 }]
        }
      ]
    });
  });

  it('trims the texts and sends the country in capitals', () => {
    const form = createSurveyForm(savedSurvey());
    form.patchValue({ key: ' ppi ', name: ' Index ', countryCode: 'ke', description: ' For new clients ' });
    form.controls.questionDatas.at(0).controls.responseDatas.at(0).setValue({ text: ' Yes ', value: ' -3 ' });

    const payload = toSurveyPayload(form);

    expect(payload).toMatchObject({
      key: 'ppi',
      name: 'Index',
      countryCode: 'KE',
      description: 'For new clients'
    });
    expect(payload.questionDatas[0].responseDatas[0]).toEqual({ text: 'Yes', value: -3, sequenceNo: 1 });
  });

  it.each([
    '0',
    '-9999',
    '9999',
    ' 12 '
  ])('accepts %p as points', (value) => {
    expect(createOptionForm().controls.value.valid).toBe(false);
    const { value: control } = createOptionForm().controls;
    control.setValue(value);
    expect(control.valid).toBe(true);
  });

  it.each([
    '',
    '   ',
    '-',
    '1.5',
    '10000',
    'abc'
  ])('refuses %p as points', (value) => {
    const { value: control } = createOptionForm().controls;
    control.setValue(value);
    expect(control.valid).toBe(false);
  });

  it('refuses texts that have only spaces and countries that are not two letters', () => {
    const { name, countryCode } = createSurveyForm(savedSurvey()).controls;

    name.setValue('   ');
    expect(name.hasError('required')).toBe(true);
    countryCode.setValue('K1');
    expect(countryCode.hasError('pattern')).toBe(true);
    countryCode.setValue('ke');
    expect(countryCode.valid).toBe(true);
  });

  it('finds a question key that is not used', () => {
    expect(freeQuestionKey([])).toBe('q1');
    expect(freeQuestionKey(['a'])).toBe('q2');
    expect(
      freeQuestionKey([
        'q2',
        'q3'
      ])
    ).toBe('q4');
  });

  it('copies a question without tying the copy to it', () => {
    const question = createSurveyForm(savedSurvey()).controls.questionDatas.at(0);
    const copy = copyQuestion(question, 'q3');

    expect(copy.getRawValue()).toEqual({ ...question.getRawValue(), key: 'q3' });
    copy.controls.responseDatas.at(0).controls.text.setValue('Changed');
    expect(question.controls.responseDatas.at(0).controls.text.value).toBe('Up to three');
    expect(controlId(copy)).not.toBe(controlId(question));
  });

  it('moves a question and reports the new order', () => {
    const { questionDatas } = createSurveyForm(savedSurvey()).controls;
    const first = questionDatas.at(0);
    const id = controlId(first);
    const changes = jest.fn();
    questionDatas.valueChanges.subscribe(changes);

    moveControl(questionDatas, 0, 1);

    expect(questionDatas.at(1)).toBe(first);
    expect(controlId(first)).toBe(id);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0].map(({ key }: { key: string }) => key)).toEqual([
      'roof',
      'size'
    ]);
  });

  it('does not move a question past the ends of the list', () => {
    const { questionDatas } = createSurveyForm(savedSurvey()).controls;
    const keys = () => questionDatas.controls.map(({ controls }) => controls.key.value);

    moveControl(questionDatas, 0, -1);
    moveControl(questionDatas, 1, 2);
    moveControl(questionDatas, 1, 1);

    expect(keys()).toEqual([
      'size',
      'roof'
    ]);
  });

  it('previews answers whose points are not a number yet', () => {
    const { questionDatas } = createSurveyForm(savedSurvey()).controls;
    questionDatas.at(0).controls.responseDatas.at(0).controls.value.setValue('1x');

    const [question] = toFormPreview(questionDatas);

    expect(question.text).toBe('Household size?');
    expect(question.options.map(({ value }) => value)).toEqual([
      null,
      0
    ]);
  });
});
