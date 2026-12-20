/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import {
  CREDIT_ORIGINATION_STAGE_CODES,
  CreditOriginationBoard,
  CreditOriginationStage,
  CreditOriginationStageStatus
} from '../../models/credit-origination-board.model';
import { originationSequence, stageGuidance } from './credit-origination-guidance';

/** A board whose stages carry the given statuses in backend order. */
function boardWith(currentStage: string | null, statuses: CreditOriginationStageStatus[]): CreditOriginationBoard {
  return {
    creditApplicationId: 1,
    clientId: 2,
    loanId: 1,
    currentStage,
    stages: CREDIT_ORIGINATION_STAGE_CODES.map((code, index): CreditOriginationStage => ({
      code,
      displayName: code,
      status: statuses[index],
      completedOn: null
    }))
  };
}

const C = 'COMPLETED';
const N = 'CURRENT';
const P = 'PENDING';

describe('stageGuidance', () => {
  it('describes every v1.3 stage with a department, guidance and where progress is recorded', () => {
    for (const code of CREDIT_ORIGINATION_STAGE_CODES) {
      const guide = stageGuidance(code);
      expect(guide?.department).toBe(`creditOrigination.guidance.departments.${code}`);
      expect(guide?.guidance).toBe(`creditOrigination.guidance.steps.${code}`);
      expect(guide?.recordedBy).toMatch(/^creditOrigination\.guidance\.recordedBy\./);
    }
  });

  it('offers a screen only for stages a Mifos X workflow records', () => {
    expect(CREDIT_ORIGINATION_STAGE_CODES.map((code) => stageGuidance(code)?.workflow)).toEqual([
      'client',
      'client',
      null,
      'documents',
      null,
      'account',
      null,
      'account',
      'transactions'
    ]);
  });

  it.each([
    'FUTURE_STAGE',
    '__proto__',
    'toString',
    '',
    null,
    undefined
  ])('returns no guidance for the unknown stage %p', (code) => {
    expect(stageGuidance(code)).toBeNull();
  });
});

describe('originationSequence', () => {
  it('has no current stage or warnings without a board', () => {
    expect(originationSequence(null)).toEqual({
      currentIndex: null,
      terminal: null,
      next: null,
      outOfSequence: [],
      missingPrerequisites: [],
      waitingFor: {}
    });
  });

  it('reports no out-of-sequence completion for a board that progresses in order', () => {
    const sequence = originationSequence(
      boardWith('PARAMETRIC_SCORE', [
        C,
        C,
        N,
        P,
        P,
        P,
        P,
        P,
        P
      ])
    );

    expect(sequence.currentIndex).toBe(2);
    expect(sequence.next).toBe('FILE_INTEGRATION');
    expect(sequence.outOfSequence).toEqual([]);
    expect(sequence.missingPrerequisites).toEqual([]);
    expect(sequence.waitingFor['PARAMETRIC_SCORE']).toEqual([]);
    expect(sequence.waitingFor['FILE_INTEGRATION']).toEqual(['PARAMETRIC_SCORE']);
    expect(sequence.waitingFor['ONBOARDING']).toBeUndefined();
  });

  it('keeps every completion recorded ahead of unverified stages with the stages it skipped', () => {
    const sequence = originationSequence(
      boardWith('COMPLIANCE', [
        C,
        N,
        P,
        C,
        P,
        C,
        P,
        P,
        P
      ])
    );

    expect(sequence.outOfSequence).toEqual([
      { stage: 'FILE_INTEGRATION', unverified: [
          'COMPLIANCE',
          'PARAMETRIC_SCORE'
        ] },
      { stage: 'APPROVAL', unverified: [
          'COMPLIANCE',
          'PARAMETRIC_SCORE',
          'CREDIT_ANALYSIS'
        ] }
    ]);
    expect(sequence.missingPrerequisites).toEqual([
      'COMPLIANCE',
      'PARAMETRIC_SCORE',
      'CREDIT_ANALYSIS'
    ]);
    expect(sequence.waitingFor['DISBURSEMENT']).toEqual([
      'COMPLIANCE',
      'PARAMETRIC_SCORE',
      'CREDIT_ANALYSIS',
      'LEGAL_INSTRUMENTATION'
    ]);
  });

  it('never changes the statuses it reads', () => {
    const board = boardWith('COMPLIANCE', [
      C,
      N,
      P,
      P,
      P,
      C,
      P,
      P,
      P
    ]);
    const before = JSON.stringify(board);

    originationSequence(board);

    expect(JSON.stringify(board)).toBe(before);
  });

  it('finds the first terminal outcome and has no next stage after the last one', () => {
    expect(
      originationSequence(
        boardWith(null, [
          C,
          C,
          C,
          'LOST',
          P,
          P,
          P,
          P,
          P
        ])
      ).terminal?.code
    ).toBe('FILE_INTEGRATION');
    expect(
      originationSequence(
        boardWith('RECOVERY', [
          C,
          C,
          C,
          C,
          C,
          C,
          C,
          C,
          N
        ])
      ).next
    ).toBeNull();
  });

  it('has no current position for a current stage the board does not list', () => {
    const sequence = originationSequence(
      boardWith('FUTURE_STAGE', [
        C,
        C,
        N,
        P,
        P,
        P,
        P,
        P,
        P
      ])
    );

    expect(sequence.currentIndex).toBeNull();
    expect(sequence.next).toBeNull();
  });
});
