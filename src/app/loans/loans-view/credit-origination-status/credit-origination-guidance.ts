/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';

import {
  CREDIT_ORIGINATION_TERMINAL_STATUSES,
  CreditOriginationBoard,
  CreditOriginationStage
} from '../../models/credit-origination-board.model';

/** An existing Mifos X screen where the work of a stage can be done, if the user may open it. */
export type CreditOriginationWorkflow = 'client' | 'documents' | 'account' | 'transactions';

export interface CreditOriginationStageGuidance {
  /** Responsible party from the v1.3 specification; never an assignment recorded on the application. */
  department: string;
  /** Shorter form for the stage tracker, when the full one does not fit under a stage. */
  shortDepartment?: string;
  /** General specification guidance; never a verified list of what is missing. */
  guidance: string;
  /** The records or events the backend reads to report this stage. */
  recordedBy: string;
  workflow: CreditOriginationWorkflow | null;
}

/**
 * Presentation only, from the v1.3 specification and the evidence CreditOriginationStageDerivation
 * reads. Stages recorded only by orchestrator events have no Mifos X workflow to link to.
 */
const STAGE_GUIDANCE: Record<string, CreditOriginationStageGuidance> = {
  ONBOARDING: {
    department: extract('creditOrigination.guidance.departments.ONBOARDING'),
    guidance: extract('creditOrigination.guidance.steps.ONBOARDING'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.ONBOARDING'),
    workflow: 'client'
  },
  COMPLIANCE: {
    department: extract('creditOrigination.guidance.departments.COMPLIANCE'),
    guidance: extract('creditOrigination.guidance.steps.COMPLIANCE'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.COMPLIANCE'),
    workflow: 'client'
  },
  PARAMETRIC_SCORE: {
    department: extract('creditOrigination.guidance.departments.PARAMETRIC_SCORE'),
    shortDepartment: extract('creditOrigination.tracker.scoringDepartment'),
    guidance: extract('creditOrigination.guidance.steps.PARAMETRIC_SCORE'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.PARAMETRIC_SCORE'),
    workflow: null
  },
  FILE_INTEGRATION: {
    department: extract('creditOrigination.guidance.departments.FILE_INTEGRATION'),
    guidance: extract('creditOrigination.guidance.steps.FILE_INTEGRATION'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.EVENTS_ONLY'),
    workflow: 'documents'
  },
  CREDIT_ANALYSIS: {
    department: extract('creditOrigination.guidance.departments.CREDIT_ANALYSIS'),
    guidance: extract('creditOrigination.guidance.steps.CREDIT_ANALYSIS'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.EVENTS_ONLY'),
    workflow: null
  },
  APPROVAL: {
    department: extract('creditOrigination.guidance.departments.APPROVAL'),
    guidance: extract('creditOrigination.guidance.steps.APPROVAL'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.APPROVAL'),
    workflow: 'account'
  },
  LEGAL_INSTRUMENTATION: {
    department: extract('creditOrigination.guidance.departments.LEGAL_INSTRUMENTATION'),
    guidance: extract('creditOrigination.guidance.steps.LEGAL_INSTRUMENTATION'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.EVENTS_ONLY'),
    workflow: null
  },
  DISBURSEMENT: {
    department: extract('creditOrigination.guidance.departments.DISBURSEMENT'),
    guidance: extract('creditOrigination.guidance.steps.DISBURSEMENT'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.DISBURSEMENT'),
    workflow: 'account'
  },
  RECOVERY: {
    department: extract('creditOrigination.guidance.departments.RECOVERY'),
    guidance: extract('creditOrigination.guidance.steps.RECOVERY'),
    recordedBy: extract('creditOrigination.guidance.recordedBy.RECOVERY'),
    workflow: 'transactions'
  }
};

export function stageGuidance(code: string | null | undefined): CreditOriginationStageGuidance | null {
  return code && Object.hasOwn(STAGE_GUIDANCE, code) ? STAGE_GUIDANCE[code] : null;
}

export interface CreditOriginationSequence {
  /** Position of the authoritative current stage in the backend order, or null when there is none. */
  currentIndex: number | null;
  /** The first stage the backend reports with a terminal outcome. */
  terminal: CreditOriginationStage | null;
  /** The stage after the authoritative current stage, or null when it is the last or there is none. */
  next: string | null;
  /** Completed stages recorded while an earlier stage has no recorded completion, with those stages. */
  outOfSequence: { stage: string; unverified: string[] }[];
  /** Stages without recorded completion that a later recorded completion skipped over. */
  missingPrerequisites: string[];
  /** Stages without recorded completion, with the earlier stages that have none either. */
  waitingFor: Record<string, string[]>;
}

/**
 * Reads the stage order the backend returns. It never completes, reorders or downgrades a stage:
 * a completion recorded ahead of earlier stages is kept and only reported alongside them.
 */
export function originationSequence(board: CreditOriginationBoard | null): CreditOriginationSequence {
  const stages = board?.stages ?? [];
  const current = stages.findIndex((stage) => stage.code === board?.currentStage);
  const waitingFor: Record<string, string[]> = {};
  const outOfSequence: CreditOriginationSequence['outOfSequence'] = [];
  const unverified: string[] = [];
  for (const stage of stages) {
    if (stage.status === 'COMPLETED') {
      if (unverified.length) outOfSequence.push({ stage: stage.code, unverified: [...unverified] });
    } else {
      waitingFor[stage.code] = [...unverified];
      unverified.push(stage.code);
    }
  }
  return {
    currentIndex: current >= 0 ? current : null,
    terminal: stages.find((stage) => CREDIT_ORIGINATION_TERMINAL_STATUSES.includes(stage.status)) ?? null,
    next: current >= 0 ? (stages[current + 1]?.code ?? null) : null,
    outOfSequence,
    missingPrerequisites: [...new Set(outOfSequence.flatMap((entry) => entry.unverified))],
    waitingFor
  };
}
