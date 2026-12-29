/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { FormArray } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { finalize } from 'rxjs/operators';

/** Custom Imports */
import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { SystemService } from '../../system.service';
import { Survey } from '../survey.model';
import {
  KEY_MAX_LENGTH,
  OptionForm,
  QuestionForm,
  SurveyForm,
  TEXT_MAX_LENGTH,
  controlId,
  copyQuestion,
  createOptionForm,
  createQuestionForm,
  createSurveyForm,
  freeQuestionKey,
  moveControl,
  toFormPreview,
  toSurveyPayload
} from '../survey-form';
import { PreviewQuestion, questionRange } from '../survey-presentation';
import { SurveyPreviewComponent } from '../survey-preview/survey-preview.component';

/**
 * Creates a survey, or edits the one that the route resolves.
 *
 * The outline lists the questions, the middle edits the selected one, and the preview shows the
 * survey as the client will see it.
 */
@Component({
  selector: 'mifosx-survey-builder',
  templateUrl: './survey-builder.component.html',
  styleUrls: ['./survey-builder.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    CdkTextareaAutosize,
    FaIconComponent,
    MatIconButton,
    MatTooltip,
    SurveyPreviewComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SurveyBuilderComponent implements HasUnsavedChanges {
  private readonly systemService = inject(SystemService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly keyMaxLength = KEY_MAX_LENGTH;
  readonly textMaxLength = TEXT_MAX_LENGTH;
  readonly controlId = controlId;

  /** The survey to edit, or undefined on the create page. */
  readonly survey: Survey | undefined = this.route.snapshot.data['survey'];
  readonly form: SurveyForm = createSurveyForm(this.survey);
  /** The form when the page opened or was last saved, to tell whether something changed. */
  private savedValue = JSON.stringify(this.form.getRawValue());

  /** Questions as the client would see them. */
  readonly preview = signal<PreviewQuestion[]>(toFormPreview(this.questions));
  /** The question in the middle, or null for the details of the survey. */
  readonly selected = signal<QuestionForm | null>(null);
  readonly selectedId = computed(() => (this.selected() ? controlId(this.selected()) : null));
  /** True after a try to save, when the outline marks everything that is incomplete. */
  readonly showErrors = signal(false);
  /** True while the request is running, so nothing can be edited or sent again. */
  readonly isSaving = signal(false);

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.preview.set(toFormPreview(this.questions)));
    warnBeforeUnload(this);
  }

  get questions(): FormArray<QuestionForm> {
    return this.form.controls.questionDatas;
  }

  /** True when a field outside the questions is invalid. */
  get detailsInvalid(): boolean {
    const { key, name, countryCode } = this.form.controls;
    return key.invalid || name.invalid || countryCode.invalid;
  }

  hasUnsavedChanges(): boolean {
    return JSON.stringify(this.form.getRawValue()) !== this.savedValue;
  }

  /** @returns The points of a question as text, such as "0 – 5". */
  pointsOf(index: number): string {
    const { min, max } = questionRange(this.preview()[index]);
    return min === max ? `${min}` : `${min} – ${max}`;
  }

  /** Shows a question in the middle, or the details of the survey. */
  select(question: QuestionForm | null): void {
    this.selected.set(question);
  }

  addQuestion(): void {
    this.insertQuestion(this.questions.length, createQuestionForm({ key: this.freeKey() }));
  }

  /** Adds a copy of a question below it. */
  duplicateQuestion(question: QuestionForm): void {
    this.insertQuestion(this.questions.controls.indexOf(question) + 1, copyQuestion(question, this.freeKey()));
  }

  /** Removes a question and selects the one that takes its place. */
  removeQuestion(question: QuestionForm): void {
    const index = this.questions.controls.indexOf(question);
    this.questions.removeAt(index);
    this.select(this.questions.at(Math.min(index, this.questions.length - 1)));
  }

  moveQuestion(question: QuestionForm, step: number): void {
    const index = this.questions.controls.indexOf(question);
    moveControl(this.questions, index, index + step);
  }

  dropQuestion(event: CdkDragDrop<unknown>): void {
    moveControl(this.questions, event.previousIndex, event.currentIndex);
  }

  addOption(question: QuestionForm): void {
    question.controls.responseDatas.push(createOptionForm());
    this.focusAfterRender('.builder-option:last-of-type input');
  }

  removeOption(question: QuestionForm, index: number): void {
    question.controls.responseDatas.removeAt(index);
  }

  dropOption(event: CdkDragDrop<unknown>, options: FormArray<OptionForm>): void {
    moveControl(options, event.previousIndex, event.currentIndex);
  }

  /** Saves the survey, or shows the first part that is incomplete. */
  submit(): void {
    if (this.isSaving()) {
      return;
    }
    if (this.form.invalid) {
      this.showErrors.set(true);
      this.form.markAllAsTouched();
      this.select(this.detailsInvalid ? null : this.questions.controls.find((question) => question.invalid));
      this.focusAfterRender('.builder-editor input.ng-invalid');
      return;
    }

    this.isSaving.set(true);
    const submittedValue = JSON.stringify(this.form.getRawValue());
    const payload = toSurveyPayload(this.form);
    const request = this.survey
      ? this.systemService.editSurvey(this.survey.id.toString(), payload)
      : this.systemService.createSurvey(payload);
    request.pipe(finalize(() => this.isSaving.set(false))).subscribe(() => {
      this.savedValue = submittedValue;
      this.router.navigate(['../'], { relativeTo: this.route });
    });
  }

  private insertQuestion(index: number, question: QuestionForm): void {
    this.questions.insert(index, question);
    this.select(question);
    this.focusAfterRender('.builder-question-text');
  }

  private freeKey(): string {
    return freeQuestionKey(this.questions.controls.map((question) => question.controls.key.value.trim()));
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector
    });
  }
}
