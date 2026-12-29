/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Survey } from '../survey.model';
import {
  isActiveSurvey,
  positionInRange,
  questionRange,
  surveyRange,
  toPreviewQuestions
} from '../survey-presentation';
import { SurveyPreviewComponent } from '../survey-preview/survey-preview.component';

/**
 * View Survey Component.
 */
@Component({
  selector: 'mifosx-view-survey',
  templateUrl: './view-survey.component.html',
  styleUrls: ['./view-survey.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    SurveyPreviewComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewSurveyComponent {
  readonly survey: Survey = inject(ActivatedRoute).snapshot.data['survey'];

  readonly active = isActiveSurvey(this.survey);
  readonly previewQuestions = toPreviewQuestions(this.survey.questionDatas);
  readonly range = surveyRange(this.previewQuestions);

  /** Questions whose answers have a bar, as long as their points are high within the question. */
  readonly questions = this.previewQuestions.map((question) => {
    const range = questionRange(question);
    const source = this.survey.questionDatas.find(({ id }) => id === question.id);
    return {
      ...question,
      key: source.key,
      options: question.options.map((option) => ({ ...option, bar: positionInRange(option.value, range) }))
    };
  });
}
