/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { outcomeUncertain } from '../investment-simulator/investment-simulator.service';
import { ServicingObservation } from './investment-management.models';
import { servicingRequestKey } from './investment-management.service';

/** Holds the Idempotency-Key of one servicing record (application and action) while its outcome is unresolved. */
export interface RequestKeySlot {
  get(): string | null;
  set(key: string): void;
  clear(): void;
}

/**
 * Records one servicing observation (renewal assessment or reconciliation evidence) through an idempotent POST.
 * When the outcome is uncertain the same Idempotency-Key is kept, so a retry replays the stored observation
 * instead of recording a second one. Recording never executes a financial operation.
 */
export class EvidenceRecorder {
  readonly busy = signal(false);
  readonly error = signal('');
  readonly uncertain = signal(false);
  readonly result = signal<ServicingObservation | null>(null);
  private request?: Subscription;

  constructor(
    private readonly send: (key: string) => Observable<ServicingObservation>,
    private readonly recorded: () => void,
    /** Resolves, per attempt, where the key lives: outside the recorder, so it survives tab switches and refreshes. */
    private readonly keySlot: () => RequestKeySlot
  ) {}

  record(): void {
    if (this.busy()) return;
    const slot = this.keySlot();
    const key = slot.get() ?? servicingRequestKey();
    // Kept before sending: leaving the page mid-request must not lose a key whose record may already exist.
    slot.set(key);
    this.busy.set(true);
    this.error.set('');
    this.request = this.send(key).subscribe({
      next: (observation) => {
        this.busy.set(false);
        slot.clear();
        this.uncertain.set(false);
        this.result.set(observation);
        this.recorded();
      },
      error: (error: unknown) => {
        this.busy.set(false);
        // Network failures, 5xx and unverifiable responses may have recorded the observation: keep the key.
        const uncertain = outcomeUncertain(error);
        this.uncertain.set(uncertain);
        if (!uncertain) slot.clear();
        this.error.set(
          uncertain
            ? 'Investment.management.recordUncertain'
            : error instanceof HttpErrorResponse && error.status === 409
              ? 'Investment.management.recordConflict'
              : investmentError(error)
        );
      }
    });
  }

  cancel(): void {
    this.request?.unsubscribe();
    this.busy.set(false);
  }
}

export interface ObservationSummary {
  /** Primary decision or mode recorded in the snapshot, as a backend code. */
  outcome: string | null;
  detail: string | null;
  blockers: string[];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
function codes(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
function code(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/** Reads the recorded snapshot defensively; an unrecognized shape yields an empty summary, never a guess. */
export function summarizeObservation(observation: ServicingObservation): ObservationSummary {
  const assessment = record(observation.assessment);
  switch (observation.subject) {
    case 'RENEWAL':
      return {
        outcome: code(assessment['mode']),
        detail: code(assessment['dueStatus']),
        blockers: codes(assessment['blockers'])
      };
    case 'MATURITY': {
      const status = record(assessment['status']);
      return {
        outcome: code(status['proposedPath']),
        detail: code(assessment['settlementEvidenceStatus']),
        blockers: codes(status['blockers'])
      };
    }
    case 'INTEREST':
      return {
        outcome: code(assessment['payoutMode']),
        detail: null,
        blockers: codes(assessment['blockers'])
      };
    default:
      return { outcome: null, detail: null, blockers: [] };
  }
}
