/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthorizationDecision, AuthorizationRequest } from '../treasury.models';
import { canUseTreasury } from '../treasury-access';

/** What a checker can decide here. Decisions of an executive are not among them. */
export const CHECKER_DECISIONS = [
  'APPROVE',
  'REFER',
  'REJECT'
] as const;
export type CheckerDecision = (typeof CHECKER_DECISIONS)[number];

/** One decision of the user. It keeps its key when it is sent again, so it cannot count twice. */
export interface DecisionAttempt {
  action: CheckerDecision;
  body: AuthorizationDecision;
}

export interface TreasuryActor {
  userId: number;
  permissions: readonly string[];
}

/**
 * The backend decides what is permitted and checks it again on every decision. The other conditions
 * only keep the app from offering what it would refuse, such as signing one's own request.
 */
export function checkerDecisions(request: AuthorizationRequest, actor: TreasuryActor): CheckerDecision[] {
  if (
    request.status !== 'PENDING_CHECKER' ||
    request.maker.id === actor.userId ||
    !canUseTreasury(actor.permissions, 'APPROVE_TREASURY_BATCH')
  ) {
    return [];
  }
  return CHECKER_DECISIONS.filter((action) => request.permittedActions.includes(action));
}

/** The backend asks for a reason to reject and for everything but a standard approval. */
export function needsReason(action: CheckerDecision, request: AuthorizationRequest): boolean {
  return action !== 'APPROVE' || request.requirement !== 'STANDARD' || request.risk !== 'GREEN';
}

/** A new key for a new decision. */
export function decisionKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
