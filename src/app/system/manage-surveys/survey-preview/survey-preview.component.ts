/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PreviewQuestion, pointsOf, positionInRange, surveyRange } from '../survey-presentation';

/**
 * Survey as the client sees it. The questions can be answered to try the score, and nothing is sent.
 */
@Component({
  selector: 'mifosx-survey-preview',
  templateUrl: './survey-preview.component.html',
  styleUrls: ['./survey-preview.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatRadioButton,
    MatRadioGroup
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SurveyPreviewComponent {
  /** Name of the survey. */
  readonly name = input('');
  /** Description of the survey. */
  readonly description = input('');
  /** Questions in the order they are asked. */
  readonly questions = input.required<PreviewQuestion[]>();
  /** ID of the question to highlight. */
  readonly activeId = input<number | null>(null);

  /** ID of the picked answer of each question, by the ID of the question. */
  private readonly answers = signal<ReadonlyMap<number, number>>(new Map());

  /** Picked answers that are still in the survey, by the ID of their question. */
  readonly picked = computed(() => {
    const picked = new Map<number, { id: number; value: number }>();
    for (const question of this.questions()) {
      const option = question.options.find(({ id }) => id === this.answers().get(question.id));
      if (option) {
        picked.set(question.id, { id: option.id, value: pointsOf(option) });
      }
    }
    return picked;
  });

  /** Lowest and highest score of the survey. */
  readonly range = computed(() => surveyRange(this.questions()));
  /** Sum of the points of the picked answers. */
  readonly score = computed(() => [...this.picked().values()].reduce((total, { value }) => total + value, 0));
  /** Width of the score bar in percent. It stays empty until an answer is picked. */
  readonly scorePosition = computed(() => (this.picked().size ? positionInRange(this.score(), this.range()) : 0));

  /** Picks an answer. */
  pick(questionId: number, optionId: number): void {
    this.answers.update((answers) => new Map(answers).set(questionId, optionId));
  }

  /** Clears all answers. */
  reset(): void {
    this.answers.set(new Map());
  }
}
