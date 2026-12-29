/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { FormArray, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';

/** Custom Models */
import { QuestionData, ResponseData, Survey } from './survey.model';
import { PreviewQuestion } from './survey-presentation';

/** Longest key that the server stores. */
export const KEY_MAX_LENGTH = 32;
/** Longest name and question text that the server stores. */
export const TEXT_MAX_LENGTH = 255;

/** Points of an answer, from -9999 to 9999. */
const WHOLE_NUMBER = /^\s*-?\d{1,4}\s*$/;
const TWO_LETTERS = /^\s*[A-Za-z]{2}\s*$/;

export type OptionForm = FormGroup<{
  text: FormControl<string>;
  value: FormControl<string>;
}>;

export type QuestionForm = FormGroup<{
  key: FormControl<string>;
  text: FormControl<string>;
  description: FormControl<string>;
  responseDatas: FormArray<OptionForm>;
}>;

export type SurveyForm = FormGroup<{
  key: FormControl<string>;
  name: FormControl<string>;
  countryCode: FormControl<string>;
  description: FormControl<string>;
  questionDatas: FormArray<QuestionForm>;
}>;

/** Body of the requests that create and update a survey. */
export interface SurveyPayload {
  key: string;
  name: string;
  countryCode: string;
  description: string;
  questionDatas: {
    key: string;
    text: string;
    description: string;
    sequenceNo: number;
    responseDatas: { text: string; value: number; sequenceNo: number }[];
  }[];
}

/** Numbers given to questions and answers, which have no ID until the survey is saved. */
const controlIds = new WeakMap<QuestionForm | OptionForm, number>();
let lastControlId = 0;

/** @returns A number that stays with a question or an answer while it is moved around. */
export function controlId(control: QuestionForm | OptionForm): number {
  if (!controlIds.has(control)) {
    controlIds.set(control, ++lastControlId);
  }
  return controlIds.get(control);
}

/** Refuses a text that has only spaces, which `Validators.required` accepts. */
const notBlank: ValidatorFn = (control) => (String(control.value ?? '').trim() ? null : { required: true });

function textControl(value: string | undefined, ...validators: ValidatorFn[]): FormControl<string> {
  return new FormControl(value ?? '', { nonNullable: true, validators });
}

/** @returns The fields of an answer, empty for a new one. */
export function createOptionForm(option?: Pick<ResponseData, 'text' | 'value'>): OptionForm {
  return new FormGroup({
    text: textControl(option?.text, notBlank),
    value: textControl(option?.value?.toString(), notBlank, Validators.pattern(WHOLE_NUMBER))
  });
}

/** @returns The fields of a question with its answers. A new question starts with two empty answers. */
export function createQuestionForm(question?: Partial<QuestionData>): QuestionForm {
  const options = [...(question?.responseDatas ?? [])].sort((first, second) => first.sequenceNo - second.sequenceNo);
  return new FormGroup({
    key: textControl(question?.key, notBlank, Validators.maxLength(KEY_MAX_LENGTH)),
    text: textControl(question?.text, notBlank, Validators.maxLength(TEXT_MAX_LENGTH)),
    description: textControl(question?.description),
    responseDatas: new FormArray(
      options.length ? options.map((option) => createOptionForm(option)) : [
            createOptionForm(),
            createOptionForm()
          ]
    )
  });
}

/** @returns The fields of a survey. A new survey starts with one empty question. */
export function createSurveyForm(survey?: Survey): SurveyForm {
  const questions = [...(survey?.questionDatas ?? [])].sort((first, second) => first.sequenceNo - second.sequenceNo);
  return new FormGroup({
    key: textControl(survey?.key, notBlank, Validators.maxLength(KEY_MAX_LENGTH)),
    name: textControl(survey?.name, notBlank, Validators.maxLength(TEXT_MAX_LENGTH)),
    countryCode: textControl(survey?.countryCode, notBlank, Validators.pattern(TWO_LETTERS)),
    description: textControl(survey?.description),
    questionDatas: new FormArray(
      questions.length
        ? questions.map((question) => createQuestionForm(question))
        : [createQuestionForm({ key: freeQuestionKey([]) })]
    )
  });
}

/** @returns The first of q1, q2, q3 and so on that no question uses, starting after the last question. */
export function freeQuestionKey(usedKeys: string[]): string {
  let number = usedKeys.length + 1;
  while (usedKeys.includes(`q${number}`)) {
    number++;
  }
  return `q${number}`;
}

/** @returns A copy of a question under a key of its own. */
export function copyQuestion(question: QuestionForm, key: string): QuestionForm {
  const { text, description, responseDatas } = question.getRawValue();
  const copy = createQuestionForm({ key, text, description });
  copy.setControl(
    'responseDatas',
    new FormArray(
      responseDatas.map((option) => {
        const optionCopy = createOptionForm();
        optionCopy.setValue(option);
        return optionCopy;
      })
    )
  );
  return copy;
}

/** Moves a question or an answer to another place in its list. */
export function moveControl(list: FormArray, from: number, to: number): void {
  if (from === to || to < 0 || to >= list.length) {
    return;
  }
  const control = list.at(from);
  list.removeAt(from, { emitEvent: false });
  list.insert(to, control);
}

/** @returns The questions of the form as the client would see them. */
export function toFormPreview(questions: FormArray<QuestionForm>): PreviewQuestion[] {
  return questions.controls.map((question) => ({
    id: controlId(question),
    text: question.controls.text.value.trim(),
    description: question.controls.description.value.trim(),
    options: question.controls.responseDatas.controls.map((option) => ({
      id: controlId(option),
      text: option.controls.text.value.trim(),
      value: option.controls.value.valid ? Number(option.controls.value.value) : null
    }))
  }));
}

/** @returns The request body for a valid form. The order on the page becomes the order of the survey. */
export function toSurveyPayload(form: SurveyForm): SurveyPayload {
  const { key, name, countryCode, description, questionDatas } = form.getRawValue();
  return {
    key: key.trim(),
    name: name.trim(),
    countryCode: countryCode.trim().toUpperCase(),
    description: description.trim(),
    questionDatas: questionDatas.map((question, questionIndex) => ({
      key: question.key.trim(),
      text: question.text.trim(),
      description: question.description.trim(),
      sequenceNo: questionIndex + 1,
      responseDatas: question.responseDatas.map((option, optionIndex) => ({
        text: option.text.trim(),
        value: Number(option.value),
        sequenceNo: optionIndex + 1
      }))
    }))
  };
}
