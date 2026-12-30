/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AuthorizationDecision, AuthorizationRequest } from '../treasury.models';
import { canUseTreasury } from '../treasury-access';

/** What a checker can decide here. */
export const CHECKER_DECISIONS = [
  'APPROVE',
  'REFER',
  'REJECT'
] as const;
export type CheckerDecision = (typeof CHECKER_DECISIONS)[number];

/** What an executive can decide about a batch that a checker referred. */
export const EXECUTIVE_DECISIONS = [
  'APPROVE_EXCEPTION',
  'REJECT_EXCEPTION'
] as const;
export type ExecutiveDecision = (typeof EXECUTIVE_DECISIONS)[number];

export type TreasuryDecision = CheckerDecision | ExecutiveDecision;

/** One decision of the user. It keeps its key when it is sent again, so it cannot count twice. */
export interface DecisionAttempt {
  action: TreasuryDecision;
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

/** The third signature belongs to somebody who gave none of the other two. */
export function executiveDecisions(
  request: AuthorizationRequest,
  actor: TreasuryActor,
  checkerId?: number
): ExecutiveDecision[] {
  if (
    request.status !== 'PENDING_EXCEPTION' ||
    request.maker.id === actor.userId ||
    checkerId === actor.userId ||
    !canUseTreasury(actor.permissions, 'APPROVE_TREASURY_EXCEPTION')
  ) {
    return [];
  }
  return EXECUTIVE_DECISIONS.filter((action) => request.permittedActions.includes(action));
}

/** Everything this user can decide about a request in its current status. */
export function treasuryDecisions(
  request: AuthorizationRequest,
  actor: TreasuryActor,
  checkerId?: number
): TreasuryDecision[] {
  return [
    ...checkerDecisions(request, actor),
    ...executiveDecisions(request, actor, checkerId)
  ];
}

export function isExecutive(action: TreasuryDecision): action is ExecutiveDecision {
  return (EXECUTIVE_DECISIONS as readonly string[]).includes(action);
}

export function isRejection(action: TreasuryDecision): boolean {
  return action === 'REJECT' || action === 'REJECT_EXCEPTION';
}

/** The backend asks for a reason to reject and for everything but a standard approval. */
export function needsReason(action: TreasuryDecision, request: AuthorizationRequest): boolean {
  return action !== 'APPROVE' || request.requirement !== 'STANDARD' || request.risk !== 'GREEN';
}

/** A new key for a new decision. */
export function decisionKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `web-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
