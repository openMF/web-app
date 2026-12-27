/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  Observable,
  Subject,
  Subscription,
  catchError,
  finalize,
  forkJoin,
  map,
  of,
  switchMap,
  takeUntil,
  tap,
  throwError
} from 'rxjs';
import { InvestmentAccessService } from '../investment-access.service';
import {
  errorBlockers,
  investmentError,
  requiresInvestmentReload,
  validationDetails
} from '../investment-product.service';
import {
  ApplicationInput,
  ApplicationReadiness,
  ApplicationTemplate,
  ApprovalRequest,
  BeneficiaryAllocation,
  BeneficiaryInput,
  ContractReadiness,
  ContractTemplate,
  Investment,
  InvestmentApplication
} from './investment-contracting.models';
import { InvestmentContractingService } from './investment-contracting.service';
import { allocationComplete, beneficiaryShare, MAX_BENEFICIARIES } from './investment-contracting-validation';
import { isSimulationId } from '../investment-simulator/investment-simulator-validation';

type Section =
  'application' | 'beneficiary' | 'contract' | 'validate' | 'document' | 'submission' | 'authorization' | 'return';

const INSUFFICIENT_BALANCE = 'error.msg.savingsaccount.transaction.insufficient.account.balance';

/** Native Fineract errors carry the specific code in `errors`; the top level is generic. */
function nativeErrorCodes(error: HttpErrorResponse): string[] {
  try {
    const body = typeof error.error === 'string' ? JSON.parse(error.error) : error.error;
    return [
      body?.userMessageGlobalisationCode,
      ...(body?.errors ?? []).map(
        (entry: { userMessageGlobalisationCode?: string }) => entry.userMessageGlobalisationCode
      )
    ].filter(Boolean);
  } catch {
    return [];
  }
}

@Injectable()
export class InvestmentContractingState {
  private readonly access = inject(InvestmentAccessService);
  private readonly api = inject(InvestmentContractingService);
  private readonly scopeEnded = new Subject<void>();
  private reads?: Subscription;

  readonly canRead = this.has('READ_INVESTMENT_APPLICATION');
  readonly canCreate = this.has('CREATE_INVESTMENT_APPLICATION');
  readonly canUpdate = this.has('UPDATE_INVESTMENT_APPLICATION');
  readonly canReadBeneficiaries = this.has('READ_INVESTMENT_BENEFICIARY');
  readonly canManageBeneficiaries = this.canReadBeneficiaries && this.has('MANAGE_INVESTMENT_BENEFICIARY');
  readonly canReadContract = this.has('READ_INVESTMENT_CONTRACT');
  readonly canPrepare = this.canReadContract && this.canReadBeneficiaries && this.has('PREPARE_INVESTMENT_CONTRACT');

  readonly canSubmit = this.has('SUBMIT_INVESTMENT_APPLICATION');
  readonly canApprove = this.has('APPROVE_INVESTMENT_APPLICATION');

  readonly application = signal<InvestmentApplication | null>(null);
  /** The backend's view of the investment, including the opened native account. */
  readonly investment = signal<Investment | null>(null);
  /** Only drafts can change; a submitted or opened application is read-only everywhere. */
  readonly editable = computed(() => (this.application()?.applicationStatus ?? 'DRAFT') === 'DRAFT');
  readonly template = signal<ApplicationTemplate | null>(null);
  readonly readiness = signal<ApplicationReadiness | null>(null);
  readonly allocation = signal<BeneficiaryAllocation | null>(null);
  readonly contract = signal<ContractReadiness | null>(null);
  readonly contractTemplate = signal<ContractTemplate | null>(null);
  readonly appError = signal('');
  readonly templateError = signal('');
  readonly readinessError = signal('');
  readonly investmentError = signal('');
  readonly allocationError = signal('');
  readonly contractError = signal('');
  readonly loading = signal(false);
  readonly refreshing = signal(false);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  /** Prerequisites named by the backend when it refused a submission or an authorization. */
  readonly refusal = signal<string[]>([]);
  readonly fields = signal<Record<string, string>>({});
  readonly issue = signal<Section | 'create' | null>(null);
  readonly latestApplication = signal<InvestmentApplication | null>(null);
  readonly historyEpoch = signal(0);
  readonly complete = computed(() => allocationComplete(this.allocation()));
  private pendingCreate?: { input: ApplicationInput; key: string };
  private clientId = 0;

  has(permission: string): boolean {
    return this.access.has(permission, false);
  }

  reset(clientId = 0): void {
    this.scopeEnded.next();
    this.reads?.unsubscribe();
    this.clientId = clientId;
    this.pendingCreate = undefined;
    this.application.set(null);
    this.template.set(null);
    this.appError.set('');
    this.templateError.set('');
    this.latestApplication.set(null);
    this.clearFeedback();
    this.issue.set(null);
    this.loading.set(false);
    this.refreshing.set(false);
    this.saving.set(false);
    this.clearDetails();
    this.historyEpoch.update((epoch) => epoch + 1);
  }

  inScope<T>(source: Observable<T>): Observable<T> {
    return source.pipe(takeUntil(this.scopeEnded));
  }

  open(id: string | null, apply: (application: InvestmentApplication) => void): void {
    if (!this.canRead || !this.clientId) return;
    if (!this.template()) {
      this.inScope(this.api.getTemplate()).subscribe({
        next: (template) => {
          const valid = Array.isArray(template?.investmentTypes) && Array.isArray(template.interestPayoutModes);
          this.template.set(valid ? template : null);
          this.templateError.set(valid ? '' : 'Investment.invalidResponse');
        },
        error: (error) => this.templateError.set(investmentError(error))
      });
    }
    if (!id) return;
    this.appError.set('');
    this.loading.set(true);
    this.inScope(this.api.get(id, this.clientId))
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (application) => {
          this.application.set(application);
          apply(application);
          this.refreshDetails();
        },
        error: (error) => this.appError.set(this.errorKey(error))
      });
  }

  refreshDetails(): void {
    const application = this.application();
    if (!application || this.saving() || this.issue()) return;
    this.reads?.unsubscribe();
    this.reads = this.inScope(this.details(application)).subscribe();
  }

  save(input: ApplicationInput, accept: (application: InvestmentApplication) => void): void {
    const current = this.application();
    if (
      input.clientId !== this.clientId ||
      !this.template() ||
      this.issue() ||
      !this.editable() ||
      (current ? !this.canUpdate : !this.canCreate) ||
      this.saving()
    )
      return;
    if (!current) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const key = 'fe03-' + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      this.pendingCreate = { input, key };
      this.sendCreate(accept);
      return;
    }
    const write = this.api
      .update(current.applicationId, current.revision, input)
      .pipe(map((saved) => this.verifySaved(saved, current.applicationId, current.revision + 1)));
    this.mutate('application', write, 'draftSaved', (saved) => {
      this.application.set(saved);
      accept(saved);
    });
  }

  reconcileCreate(accept: (application: InvestmentApplication) => void): void {
    if (this.issue() === 'create') this.sendCreate(accept);
  }

  private sendCreate(accept: (application: InvestmentApplication) => void): void {
    if (!this.pendingCreate || !this.canCreate || this.saving()) return;
    const { input, key } = this.pendingCreate;
    this.mutate(
      'create',
      this.api.create(input, key).pipe(map((saved) => this.verifySaved(saved))),
      'draftSaved',
      (saved) => {
        this.pendingCreate = undefined;
        accept(saved);
      }
    );
  }

  saveBeneficiary(input: BeneficiaryInput, beneficiaryId: string | undefined, accepted: () => void): void {
    const application = this.application();
    const allocation = this.allocation();
    if (!application || !allocation || !this.canManageBeneficiaries || !this.editable() || this.issue()) return;
    const previous = allocation.beneficiaries.find((entry) => entry.beneficiaryId === beneficiaryId);
    if (
      (beneficiaryId && !previous) ||
      (!beneficiaryId && allocation.beneficiaries.length >= MAX_BENEFICIARIES) ||
      !beneficiaryShare(input.participationPercentage, allocation, previous?.participationPercentage)
    )
      return;
    const write = this.api.saveBeneficiary(application.applicationId, allocation.revision, input, beneficiaryId);
    this.mutate('beneficiary', write, 'beneficiarySaved', accepted, (row) => row?.revision === allocation.revision + 1);
  }

  retireBeneficiary(beneficiaryId: string, revision: number): void {
    const application = this.application();
    const allocation = this.allocation();
    if (
      !application ||
      !this.canManageBeneficiaries ||
      !this.editable() ||
      this.issue() ||
      allocation?.revision !== revision ||
      !allocation.beneficiaries.some((entry) => entry.beneficiaryId === beneficiaryId)
    )
      return;
    const write = this.api.retireBeneficiary(application.applicationId, revision, beneficiaryId);
    this.mutate(
      'beneficiary',
      write,
      'beneficiaryRetired',
      () => {},
      (row) => row?.revision === revision + 1
    );
  }

  prepareContract(): void {
    const application = this.application();
    const allocation = this.allocation();
    const contract = this.contract();
    if (
      !this.canPrepare ||
      !this.editable() ||
      !application ||
      !allocation ||
      !contract ||
      !this.complete() ||
      this.issue() ||
      !this.contractTemplate() ||
      contract.contractStatus === 'PREPARATION_DRAFT' ||
      contract.applicationRevision !== application.revision ||
      contract.beneficiaryRevision !== allocation.revision
    )
      return;
    const id = application.applicationId;
    const reviewedVersion = contract.contractVersion ?? 0;
    let writing = false;
    const write = forkJoin({
      application: this.api.get(id, this.clientId),
      allocation: this.api.getBeneficiaries(id),
      contract: this.api.getContractReadiness(id)
    }).pipe(
      switchMap((latest) => {
        if (
          latest.application.revision !== application.revision ||
          latest.allocation.applicationId !== id ||
          latest.allocation.revision !== allocation.revision ||
          !allocationComplete(latest.allocation) ||
          latest.contract.applicationId !== id ||
          latest.contract.applicationRevision !== application.revision ||
          latest.contract.beneficiaryRevision !== allocation.revision ||
          (latest.contract.contractVersion ?? 0) !== reviewedVersion
        ) {
          return throwError(() => new HttpErrorResponse({ status: 409 }));
        }
        writing = true;
        return this.api.prepareContract(id, {
          expectedApplicationRevision: application.revision,
          expectedBeneficiaryRevision: allocation.revision,
          expectedContractVersion: reviewedVersion
        });
      })
    );
    this.mutate(
      'contract',
      write,
      'contractPrepared',
      () => {},
      (version) =>
        version?.contractVersion === reviewedVersion + 1 &&
        version.status === 'PREPARATION_DRAFT' &&
        version.applicationRevision === application.revision &&
        version.beneficiaryRevision === allocation.revision,
      () => writing
    );
  }

  /** Links a signed document from the customer's native documents to the prepared contract version. */
  linkDocument(documentId: number): void {
    const application = this.application();
    const version = this.contract()?.contractVersion;
    if (!application || !version || !this.canPrepare || !this.editable() || this.issue()) return;
    this.mutate(
      'document',
      this.api.linkSignedDocument(application.applicationId, version, documentId),
      'documentLinked',
      () => {},
      (contract) => contract?.contractVersion === version && contract.signedDocument?.documentId === documentId
    );
  }

  submit(): void {
    const application = this.application();
    if (!application || !this.canSubmit || !this.readiness()?.readyForSubmission) return;
    this.transition('submission', 'submitted', this.api.submit(application.applicationId, application.revision), [
      'PENDING_AUTHORIZATION'
    ]);
  }

  approve(approval: ApprovalRequest): void {
    const application = this.application();
    if (!application || !this.canApprove || !this.readiness()?.readyForApproval) return;
    this.transition(
      'authorization',
      'opened',
      this.api.approve(application.applicationId, application.revision, approval),
      ['ACTIVE']
    );
  }

  /** The preparer recalls a submitted application; an authorizer returns it for correction. */
  sendBack(reason: string): void {
    const application = this.application();
    if (application?.applicationStatus !== 'PENDING_AUTHORIZATION' || !(this.canSubmit || this.canApprove)) return;
    this.transition('return', 'returned', this.api.sendBack(application.applicationId, application.revision, reason), [
      'DRAFT'
    ]);
  }

  /**
   * The new status counts only after the application was read back from the backend. Once the write was answered, a
   * failed read leaves its outcome unconfirmed: it is reconciled and never reported as a refusal.
   */
  private transition(
    section: Section,
    message: string,
    write: Observable<Investment>,
    expected: InvestmentApplication['applicationStatus'][]
  ): void {
    const application = this.application();
    if (!application || this.issue()) return;
    this.mutate(
      section,
      write.pipe(
        switchMap(() =>
          this.api
            .get(application.applicationId, this.clientId)
            .pipe(catchError(() => throwError(() => new Error('Investment.contracting.uncertain'))))
        )
      ),
      message,
      (updated) => this.application.set(updated),
      (updated) => expected.includes(updated.applicationStatus)
    );
  }

  validate(): void {
    const application = this.application();
    if (!application || !this.canUpdate || !this.editable() || this.issue()) return;
    this.mutate(
      'validate',
      this.api.validate(application.applicationId),
      'checked',
      (readiness) => this.readiness.set(readiness),
      (readiness) => readiness?.applicationId === application.applicationId
    );
  }

  reconcile(): void {
    if (this.issue() && this.issue() !== 'create') this.loadLatest(true);
  }

  checkLatest(): void {
    if (!this.issue()) this.loadLatest(false);
  }

  private loadLatest(reconciling: boolean): void {
    const application = this.application();
    if (!application || this.saving()) return;
    this.reads?.unsubscribe();
    this.saving.set(true);
    this.inScope(
      this.api.get(application.applicationId, this.clientId).pipe(
        switchMap((latest) => this.details(latest).pipe(map((confirmed) => ({ latest, confirmed })))),
        finalize(() => this.saving.set(false))
      )
    ).subscribe({
      next: ({ latest, confirmed }) => {
        if (latest.revision !== application.revision) this.latestApplication.set(latest);
        // Submission and authorization keep the revision: there are no terms to review again.
        else this.application.set(latest);
        if (!confirmed) return;
        this.historyEpoch.update((epoch) => epoch + 1);
        this.issue.set(null);
        this.error.set('');
        this.refusal.set([]);
        if (reconciling) this.message.set('Investment.contracting.reconciled');
      },
      error: (error) => this.error.set(this.errorKey(error))
    });
  }

  acceptLatest(): InvestmentApplication | null {
    const latest = this.latestApplication();
    if (latest) this.application.set(latest);
    this.latestApplication.set(null);
    return latest;
  }

  clearFeedback(): void {
    this.message.set('');
    this.error.set('');
    this.refusal.set([]);
    this.fields.set({});
  }

  private verifySaved(saved: InvestmentApplication, id?: string, revision?: number): InvestmentApplication {
    if (
      !isSimulationId(saved?.applicationId) ||
      saved.request?.clientId !== this.clientId ||
      saved.applicationStatus !== 'DRAFT' ||
      !Number.isSafeInteger(saved.revision) ||
      saved.revision < 1 ||
      (id && (saved.applicationId !== id || saved.revision !== revision))
    )
      throw new Error('Investment.invalidResponse');
    return saved;
  }

  private mutate<T>(
    section: Section | 'create',
    write: Observable<T>,
    message: string,
    accept: (value: T) => void,
    valid: (value: T) => boolean = () => true,
    writeStarted: () => boolean = () => true
  ): void {
    if (this.saving() || this.latestApplication() || (this.issue() && this.issue() !== section)) return;
    const interruptedDetails = this.refreshing();
    this.reads?.unsubscribe();
    this.clearFeedback();
    this.saving.set(true);
    this.inScope(
      write.pipe(
        map((value) => {
          if (!valid(value)) throw new Error('Investment.invalidResponse');
          return value;
        }),
        finalize(() => this.saving.set(false))
      )
    ).subscribe({
      next: (value) => {
        this.saving.set(false);
        this.issue.set(null);
        this.message.set('Investment.contracting.' + message);
        accept(value);
        this.historyEpoch.update((epoch) => epoch + 1);
        this.refreshDetails();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        const refusal = error instanceof HttpErrorResponse && error.status === 409 ? errorBlockers(error) : [];
        if (refusal.length) {
          // The backend checked the prerequisites and changed nothing, so the current state is known.
          this.refusal.set(refusal);
          this.error.set('Investment.contracting.refused.' + section);
          this.refreshDetails();
          return;
        }
        if (requiresInvestmentReload(error, writeStarted())) {
          this.issue.set(section);
          this.error.set(
            error instanceof HttpErrorResponse && error.status === 409
              ? 'Investment.contracting.conflict.' + section
              : 'Investment.contracting.uncertain'
          );
          return;
        }
        if (section === 'create' && this.issue() === 'create') {
          // A failed replay (for example, an expired session) cannot establish what happened to the original POST.
          this.error.set(this.errorKey(error));
          return;
        }
        this.pendingCreate = undefined;
        this.error.set(this.lifecycleError(section, error));
        if (error instanceof HttpErrorResponse && (error.status === 400 || error.status === 422)) {
          this.fields.set(
            Object.fromEntries(
              validationDetails(error).map(({ field, message: detail }) => [
                field,
                this.fieldError(field, detail)
              ])
            )
          );
        }
        if (interruptedDetails) this.refreshDetails();
      }
    });
  }

  /** A refused opening leaves nothing behind; say what the authorizer can do about it. */
  private lifecycleError(section: Section | 'create', error: unknown): string {
    if (section === 'authorization' && error instanceof HttpErrorResponse && error.status === 403)
      return nativeErrorCodes(error).includes(INSUFFICIENT_BALANCE)
        ? 'Investment.contracting.blockers.INSUFFICIENT_AVAILABLE_FUNDS'
        : 'Investment.contracting.openingForbidden';
    return this.errorKey(error);
  }

  private fieldError(field: string, detail: string): string {
    if (field === 'fundingAccountId' && [
        'MAIN_ACCOUNT_UNAVAILABLE',
        'MAIN_ACCOUNT_DEBIT_RESTRICTED',
        'MAIN_ACCOUNT_CURRENCY_MISMATCH'
      ].includes(detail)) return 'Investment.contracting.blockers.' + detail;
    if (field === 'identityNumber' && detail === 'The identity already appears in this allocation.')
      return 'Investment.contracting.duplicateIdentity';
    return 'Investment.contracting.invalidField';
  }

  private clearDetails(): void {
    this.readiness.set(null);
    this.readinessError.set('');
    this.investment.set(null);
    this.investmentError.set('');
    this.allocation.set(null);
    this.allocationError.set('');
    this.contract.set(null);
    this.contractTemplate.set(null);
    this.contractError.set('');
  }

  private details(application: InvestmentApplication): Observable<boolean> {
    this.clearDetails();
    this.refreshing.set(true);
    const id = application.applicationId;
    const read = <T>(
      source: Observable<T>,
      confirm: (value: T) => boolean,
      set: (value: T) => void,
      fail: (key: string) => void
    ) =>
      source.pipe(
        tap((value) => {
          if (!value || !confirm(value)) throw new Error('Investment.invalidResponse');
          set(value);
        }),
        map(() => true),
        catchError((error) => {
          fail(this.errorKey(error));
          return of(false);
        })
      );
    const contract = this.canReadContract
      ? forkJoin({
          current: this.api.getContractReadiness(id),
          template: this.api.getContractTemplate(id)
        })
      : null;
    return forkJoin({
      investment: read(
        this.api.getInvestment(id),
        (value) => value.clientId === this.clientId && value.revision === application.revision,
        (value) => this.investment.set(value),
        (key) => this.investmentError.set(key)
      ),
      readiness: read(
        this.api.getReadiness(id),
        (value) => value.applicationId === id && value.applicationRevision === application.revision,
        (value) => this.readiness.set(value),
        (key) => this.readinessError.set(key)
      ),
      allocation: this.canReadBeneficiaries
        ? read(
            this.api.getBeneficiaries(id),
            (value) => value.applicationId === id,
            (value) => this.allocation.set(value),
            (key) => this.allocationError.set(key)
          )
        : of(true),
      contract: contract
        ? read(
            contract,
            ({ current, template }) =>
              current?.applicationId === id && current.applicationRevision === application.revision && !!template,
            ({ current, template }) => {
              this.contract.set(current);
              this.contractTemplate.set(template);
            },
            (key) => this.contractError.set(key)
          )
        : of(true)
    }).pipe(
      map((result) => result.investment && result.readiness && result.allocation && result.contract),
      finalize(() => this.refreshing.set(false))
    );
  }

  private errorKey(error: unknown): string {
    if (error instanceof Error && error.message === 'Investment.contracting.wrongApplication') return error.message;
    return investmentError(error);
  }
}
