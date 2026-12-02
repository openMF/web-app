/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, WritableSignal, computed, inject, signal } from '@angular/core';
import { Observable, Subject, Subscription, takeUntil } from 'rxjs';
import { investmentError } from '../investment-product.service';
import { InvestmentApplication } from '../investment-contracting/investment-contracting.models';
import {
  Evidence,
  InterestReadiness,
  MaturityStatus,
  RenewalAssessment,
  evidence
} from './investment-management.models';
import { InvestmentManagementService, ServicingPermission } from './investment-management.service';
import { InvestmentReferenceStore } from './investment-reference.store';

/**
 * State of one investment account page. The application is verified to belong to the routed customer before
 * any servicing evidence is read, and every read is cancelled when the customer, application or refresh changes.
 */
@Injectable()
export class InvestmentAccountState {
  readonly api = inject(InvestmentManagementService);
  private readonly references = inject(InvestmentReferenceStore);
  private readonly scopeEnded = new Subject<void>();
  private reads: Subscription[] = [];

  readonly clientId = signal(0);
  readonly applicationId = signal<string | null>(null);
  readonly application = signal<Evidence<InvestmentApplication>>(evidence());
  readonly interest = signal<Evidence<InterestReadiness>>(evidence());
  readonly renewal = signal<Evidence<RenewalAssessment>>(evidence());
  readonly maturity = signal<Evidence<MaturityStatus>>(evidence());
  /** Incremented on every verified open or refresh; tabs reload their own lists when it changes. */
  readonly epoch = signal(0);

  /** Verified application ID, set only after the ownership check succeeds. */
  readonly verifiedId = computed(() => this.application().value?.applicationId ?? null);
  readonly nativeAccount = computed(() => this.interest().value?.nativeAccount ?? null);
  readonly businessDate = computed(
    () => this.interest().value?.businessDate ?? this.maturity().value?.businessDate ?? null
  );
  /** Native maturity date as verified by BE-06 or BE-08; never derived from the requested term. */
  readonly maturityDate = computed(
    () => this.nativeAccount()?.maturityDate ?? this.maturity().value?.nativeMaturityDate ?? null
  );
  readonly blockers = computed(() => [
    ...new Set([
      ...(this.interest().value?.blockers ?? []),
      ...(this.renewal().value?.blockers ?? []),
      ...(this.maturity().value?.blockers ?? [])
    ])
  ]);

  can(permission: ServicingPermission): boolean {
    return this.api.can(permission);
  }

  inScope<T>(source: Observable<T>): Observable<T> {
    return source.pipe(takeUntil(this.scopeEnded));
  }

  reset(): void {
    this.scopeEnded.next();
    this.reads.forEach((read) => read.unsubscribe());
    this.reads = [];
    this.clientId.set(0);
    this.applicationId.set(null);
    this.application.set(evidence());
    this.clearEvidence();
  }

  open(clientId: number, applicationId: string): void {
    this.reset();
    this.clientId.set(clientId);
    this.applicationId.set(applicationId);
    if (!this.can('application')) {
      this.application.set(evidence({ denied: true }));
      return;
    }
    this.application.set(evidence({ loading: true }));
    this.track(
      this.inScope(this.api.application(applicationId, clientId)).subscribe({
        next: (application) => {
          this.application.set(evidence({ value: application }));
          this.references.remember(clientId, application.applicationId);
          this.loadEvidence(application.applicationId);
        },
        error: (error) => this.application.set(evidence({ error: errorKey(error) }))
      })
    );
  }

  /** Re-reads the application and all evidence; never repeats a recorded action. */
  refresh(): void {
    const clientId = this.clientId();
    const id = this.applicationId();
    if (clientId && id && !this.application().loading) this.open(clientId, id);
  }

  private loadEvidence(id: string): void {
    this.clearEvidence();
    this.epoch.update((value) => value + 1);
    this.read(this.interest, 'interest', () => this.api.interestReadiness(id));
    this.read(this.renewal, 'renewal', () => this.api.renewal(id));
    this.read(this.maturity, 'maturity', () => this.api.maturityStatus(id));
  }

  private read<T>(
    target: WritableSignal<Evidence<T>>,
    permission: ServicingPermission,
    source: () => Observable<T>
  ): void {
    if (!this.can(permission)) {
      target.set(evidence({ denied: true }));
      return;
    }
    target.set(evidence({ loading: true }));
    this.track(
      this.inScope(source()).subscribe({
        next: (value) => target.set(evidence({ value })),
        error: (error) => target.set(evidence({ error: investmentError(error) }))
      })
    );
  }

  private clearEvidence(): void {
    this.interest.set(evidence());
    this.renewal.set(evidence());
    this.maturity.set(evidence());
  }

  private track(read: Subscription): void {
    this.reads.push(read);
  }
}

export function errorKey(error: unknown): string {
  return error instanceof Error && error.message === 'Investment.contracting.wrongApplication'
    ? 'Investment.management.wrongCustomer'
    : investmentError(error);
}
