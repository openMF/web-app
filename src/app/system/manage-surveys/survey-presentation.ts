/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { formatDate } from '@angular/common';

/** Custom Imports */
import { QuestionData, Survey } from './survey.model';

/** An answer the client can pick. */
export interface PreviewOption {
  id: number;
  text: string;
  /** Points of the answer, or null while they are not a whole number. */
  value: number | null;
}

/** A question as the client sees it. */
export interface PreviewQuestion {
  id: number;
  text: string;
  description: string;
  options: PreviewOption[];
}

/** The lowest and the highest score that a set of answers can reach. */
export interface ScoreRange {
  min: number;
  max: number;
}

/** Orders questions and answers in the way the survey asks them. */
function inSequence<T extends { sequenceNo: number }>(items: T[] | undefined): T[] {
  return [...(items ?? [])].sort((first, second) => first.sequenceNo - second.sequenceNo);
}

/** @returns The questions of a saved survey, in the order they are asked. */
export function toPreviewQuestions(questions: QuestionData[] | undefined): PreviewQuestion[] {
  return inSequence(questions).map((question) => ({
    id: question.id,
    text: question.text,
    description: question.description ?? '',
    options: inSequence(question.responseDatas).map(({ id, text, value }) => ({ id, text, value }))
  }));
}

/** @returns The points an answer adds to the score. It adds none while its points are not a whole number. */
export function pointsOf(option: PreviewOption): number {
  return option.value ?? 0;
}

/** @returns The lowest and the highest points of one question. */
export function questionRange(question: PreviewQuestion): ScoreRange {
  const values = question.options.map(pointsOf);
  return values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 };
}

/** @returns The lowest and the highest total score, when every question gets one answer. */
export function surveyRange(questions: PreviewQuestion[]): ScoreRange {
  return questions
    .map(questionRange)
    .reduce((total, range) => ({ min: total.min + range.min, max: total.max + range.max }), { min: 0, max: 0 });
}

/**
 * @returns Where a value lies between the ends of a range, from 0 to 100.
 * A range without a width has only one possible score, which is also the highest.
 */
export function positionInRange(value: number, range: ScoreRange): number {
  if (range.max === range.min) {
    return 100;
  }
  const position = ((value - range.min) / (range.max - range.min)) * 100;
  return Math.min(100, Math.max(0, position));
}

/** @returns The local date (yyyy-MM-dd), as the server sets the dates of a survey in local time. */
export function localToday(): string {
  return formatDate(new Date(), 'yyyy-MM-dd', 'en-US');
}

/**
 * Tells whether a survey can be taken on a day.
 * @param survey Survey to check.
 * @param today Day to check (yyyy-MM-dd). The local date by default.
 */
export function isActiveSurvey(survey: Pick<Survey, 'validFrom' | 'validTo'>, today = localToday()): boolean {
  return today >= survey.validFrom && today <= survey.validTo;
}
