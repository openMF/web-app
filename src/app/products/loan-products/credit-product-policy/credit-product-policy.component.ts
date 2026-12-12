/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroupDirective } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslateService } from '@ngx-translate/core';
import {
  EMPTY,
  MonoTypeOperatorFunction,
  Subject,
  catchError,
  finalize,
  forkJoin,
  switchMap,
  takeUntil,
  tap
} from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CreditProductPolicyFormComponent } from './credit-product-policy-form.component';
import { CreditProductPolicyHistoryComponent } from './credit-product-policy-history.component';
import { CreditProductPolicyReadinessComponent, translatedCode } from './credit-product-policy-readiness.component';
import {
  CREDIT_POLICY_PERMISSIONS,
  CreditPolicyConfiguration,
  CreditPolicyFailure,
  CreditPolicyReadiness,
  CreditPolicyTemplate,
  CreditPolicyValidation,
  PolicyIssue,
  classifyFailure,
  createCreditPolicyForm,
  creditPolicyPermission,
  creditPolicyValidator,
  patchCreditPolicyForm,
  sectionOf,
  toCreditPolicy
} from './credit-product-policy.model';
import { CreditPolicyReferences, CreditProductPolicyService } from './credit-product-policy.service';

type ScreenState = 'loading' | 'ready' | 'denied' | 'notFound' | 'unavailable' | 'failed';
type PublicationRefresh = { edits: number; effectiveFrom: string };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Unified CSAF / C.Simple / Auto credit configuration of one native loan product. The native loanProductId stays
 * authoritative: the policy is saved as a draft with optimistic revisions and published as immutable versions, and
 * nothing here creates loans, schedules, charges or journal entries.
 */
@Component({
  selector: 'mifosx-credit-product-policy',
  templateUrl: './credit-product-policy.component.html',
  styleUrls: ['./credit-product-policy.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBarModule,
    CreditProductPolicyFormComponent,
    CreditProductPolicyReadinessComponent,
    CreditProductPolicyHistoryComponent
  ]
})
export class CreditProductPolicyComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(CreditProductPolicyService);
  private auth = inject(AuthenticationService);
  private builder = inject(FormBuilder);
  private dialog = inject(MatDialog);
  private translate = inject(TranslateService);
  private settings = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private changeDetector = inject(ChangeDetectorRef);

  loanProductId: number;
  state: ScreenState = 'loading';
  template: CreditPolicyTemplate | null = null;
  configuration: CreditPolicyConfiguration | null = null;
  references: CreditPolicyReferences | null = null;
  /** Publication readiness of the saved draft revision. */
  publication: CreditPolicyReadiness | null = null;
  /** Backend validation of the current, unsaved form; cleared as soon as the form changes. */
  validation: CreditPolicyValidation | null = null;
  form = createCreditPolicyForm(this.builder);
  publishForm = this.builder.nonNullable.group({ effectiveFrom: '' });
  /** Resetting through the directive also clears its submitted state, so a cleared date is not shown as an error. */
  @ViewChild(FormGroupDirective) private publishFormDirective?: FormGroupDirective;
  busy = false;
  checkingReadiness = false;
  /** The last save or validation attempt stopped on client-side issues. */
  invalidAttempt = false;
  /** A 409: the draft changed elsewhere. Saving stays blocked until the latest revision is reloaded. */
  conflict = false;
  failure: CreditPolicyFailure | null = null;
  notice: { key: string; params?: Record<string, unknown> } | null = null;
  historyRefresh = 0;
  businessDate: string | null = null;
  /** Counts user edits, so a response to a request sent before the latest edit never replaces or describes it. */
  private edits = 0;
  /** The failure of the last readiness check, cleared when readiness is checked again. */
  private readinessFailure: CreditPolicyFailure | null = null;
  private readinessChecks = new Subject<void>();
  private publicationRefresh: PublicationRefresh | null = null;
  /** Emits when the screen loads again (another product, a retry or a reload), cancelling requests still in flight. */
  private reloads = new Subject<void>();

  constructor() {
    this.form.setValidators(
      creditPolicyValidator(() => {
        const product = this.configuration?.nativeContext?.product;
        return product ? { currencyCode: product.currencyCode, currencyDigits: product.currencyDigits } : null;
      })
    );
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.edits++;
      this.validation = null;
    });
  }

  ngOnInit() {
    this.businessDate = this.readBusinessDate();
    (this.route.parent ?? this.route).paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.loanProductId = Number(params.get('productId'));
      this.load();
    });
  }

  private get permissions(): string[] {
    return this.auth.getCredentials()?.permissions || [];
  }
  get canUpdate(): boolean {
    return creditPolicyPermission(
      this.permissions,
      this.template?.updatePermission || CREDIT_POLICY_PERMISSIONS.update
    );
  }
  get canPublish(): boolean {
    return creditPolicyPermission(
      this.permissions,
      this.template?.publishPermission || CREDIT_POLICY_PERMISSIONS.publish
    );
  }
  get issues(): PolicyIssue[] {
    return this.form.errors?.['policy'] || [];
  }
  /** Sections that still have client-side issues, in display order. */
  get issueSections(): string[] {
    return [...new Set(this.issues.map((issue) => sectionOf(issue.field)).filter(Boolean))];
  }
  get native() {
    return this.configuration?.nativeContext?.product ?? null;
  }
  get nextVersion(): number {
    return (this.configuration?.latestVersion?.version ?? 0) + 1;
  }
  get publishBlockedReason(): string | null {
    const date = this.publishForm.controls.effectiveFrom.value;
    const latest = this.configuration?.latestVersion;
    if (this.configuration?.status !== 'DRAFT') return 'creditProductPolicy.publish.needsDraft';
    if (this.form.dirty) return 'creditProductPolicy.publish.unsaved';
    if (latest?.draftRevision === this.configuration.revision) return 'creditProductPolicy.publish.alreadyPublished';
    if (!this.publication || this.publication.revision !== this.configuration.revision)
      return 'creditProductPolicy.publish.needsReadiness';
    if (!this.publication.publishable) return 'creditProductPolicy.publish.notPublishable';
    if (!ISO_DATE.test(date)) return 'creditProductPolicy.publish.dateRequired';
    if (this.businessDate && date < this.businessDate) return 'creditProductPolicy.publish.retroactive';
    if (latest && date <= latest.effectiveFrom) return 'creditProductPolicy.publish.afterLatest';
    return null;
  }
  get canPublishNow(): boolean {
    return this.canPublish && !this.busy && !this.conflict && !this.publicationRefresh && !this.publishBlockedReason;
  }
  get needsPublicationRefresh(): boolean {
    return this.publicationRefresh !== null;
  }
  restriction(code: string): string {
    return translatedCode(this.translate, 'creditProductPolicy.restrictions.' + code, code);
  }

  load() {
    this.reloads.next();
    this.state = 'loading';
    this.failure = null;
    this.notice = null;
    this.conflict = false;
    this.validation = null;
    this.publicationRefresh = null;
    forkJoin({
      template: this.api.template(),
      configuration: this.api.configuration(this.loanProductId),
      readiness: this.api.readiness(this.loanProductId)
    })
      .pipe(this.rendered())
      .subscribe({
        next: ({ template, configuration, readiness }) => {
          this.template = template;
          this.publication = readiness;
          this.apply(configuration);
          this.state = 'ready';
        },
        error: (error) => {
          const kind = classifyFailure(error).kind;
          this.state =
            kind === 'denied' || kind === 'notFound' || kind === 'unavailable' ? kind : ('failed' as ScreenState);
        }
      });
    this.api
      .references()
      .pipe(this.rendered())
      .subscribe((references) => (this.references = references));
  }

  /** Reloads the latest saved revision after a conflict, replacing unsaved input on explicit request only. */
  reloadLatest() {
    this.load();
    this.historyRefresh++;
  }

  /**
   * Shows a configuration read from the backend. When it answers a request sent at edit `since` and the user has edited
   * the form after that, the revision advances but the newer edits stay in the form, unsaved; reloadLatest() is the
   * explicit way to replace them.
   */
  private apply(configuration: CreditPolicyConfiguration, since?: number, resetPublishDate = true) {
    this.configuration = configuration;
    if (since === undefined || since === this.edits) {
      const product = configuration.nativeContext?.product;
      patchCreditPolicyForm(
        this.form,
        this.builder,
        configuration.policy,
        product ? { currencyCode: product.currencyCode, name: product.name } : null
      );
      if (this.canUpdate) this.form.enable({ emitEvent: false });
      else this.form.disable({ emitEvent: false });
      this.validation = null;
      this.invalidAttempt = false;
    }
    if (resetPublishDate) {
      const effectiveFrom = { effectiveFrom: this.defaultEffectiveDate() };
      if (this.publishFormDirective) this.publishFormDirective.resetForm(effectiveFrom);
      else this.publishForm.reset(effectiveFrom);
    }
  }
  private defaultEffectiveDate(): string {
    const latest = this.configuration?.latestVersion?.effectiveFrom;
    return this.businessDate && (!latest || this.businessDate > latest) ? this.businessDate : '';
  }
  private readBusinessDate(): string | null {
    try {
      const date = this.settings.businessDate;
      if (!(date instanceof Date) || isNaN(date.getTime())) return null;
      const pad = (value: number) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    } catch {
      return null;
    }
  }

  /** Client-side issues stop a request before it is sent; the backend validates every request again. */
  private ready(): boolean {
    this.form.markAllAsTouched();
    this.form.updateValueAndValidity({ emitEvent: false });
    this.invalidAttempt = this.form.invalid;
    if (this.invalidAttempt) {
      this.failure = null;
      this.notice = null;
    }
    return !this.invalidAttempt;
  }
  private start() {
    this.busy = true;
    this.failure = null;
    this.notice = null;
  }
  /** Unsaved edits of an authorized editor; the route guard asks before they are discarded. */
  get hasUnsavedChanges(): boolean {
    return this.state === 'ready' && this.canUpdate && this.form.dirty;
  }
  private failed(error: unknown) {
    this.failure = classifyFailure(error);
    if (this.failure.kind === 'conflict') this.conflict = true;
  }
  /**
   * The application shell renders routed pages with OnPush change detection, so state set from a response (or a
   * dialog result) is rendered only when the page asks for it once the request settles.
   */
  private rendered<T>(): MonoTypeOperatorFunction<T> {
    return (source) =>
      source.pipe(
        takeUntilDestroyed(this.destroyRef),
        takeUntil(this.reloads),
        finalize(() => this.changeDetector.markForCheck())
      );
  }

  saveDraft() {
    if (!this.canUpdate || this.busy || this.conflict || !this.configuration || !this.ready()) return;
    this.start();
    const since = this.edits;
    this.api
      .save(this.loanProductId, this.configuration.revision, toCreditPolicy(this.form))
      .pipe(
        finalize(() => (this.busy = false)),
        this.rendered()
      )
      .subscribe({
        next: (configuration) => {
          this.apply(configuration, since);
          this.publicationRefresh = null;
          this.notice = { key: 'creditProductPolicy.messages.saved', params: { revision: configuration.revision } };
          this.historyRefresh++;
          this.checkReadiness();
        },
        error: (error) => this.failed(error)
      });
  }

  validateDraft() {
    if (!this.canUpdate || this.busy || this.conflict || !this.configuration || !this.ready()) return;
    this.start();
    const since = this.edits;
    this.api
      .validate(this.loanProductId, this.configuration.revision, toCreditPolicy(this.form))
      .pipe(
        finalize(() => (this.busy = false)),
        this.rendered()
      )
      .subscribe({
        next: (validation) => {
          // The result describes the values that were sent; it is dropped once the form has changed since.
          if (since !== this.edits) return;
          this.validation = validation;
          this.notice = { key: 'creditProductPolicy.messages.validated' };
        },
        error: (error) => this.failed(error)
      });
  }

  reviewReadiness() {
    if (this.busy || this.checkingReadiness) return;
    if (this.publicationRefresh) {
      this.busy = true;
      this.failure = null;
      this.refreshAfterPublication(this.publicationRefresh)
        .pipe(
          finalize(() => (this.busy = false)),
          this.rendered()
        )
        .subscribe();
      return;
    }
    this.checkReadiness();
  }

  private checkReadiness() {
    this.readinessChecks.next();
    this.checkingReadiness = true;
    // A new check replaces the outcome of the previous one; a conflict stays locked until an explicit reload.
    if (this.failure && this.failure === this.readinessFailure) this.failure = null;
    this.readinessFailure = null;
    this.api
      .readiness(this.loanProductId)
      .pipe(
        takeUntil(this.readinessChecks),
        finalize(() => (this.checkingReadiness = false)),
        this.rendered()
      )
      .subscribe({
        next: (readiness) => (this.publication = readiness),
        error: (error) => {
          this.failed(error);
          this.readinessFailure = this.failure;
        }
      });
  }

  publish() {
    if (!this.canPublishNow) return;
    const revision = this.configuration.revision;
    const version = this.nextVersion;
    const effectiveFrom = this.publishForm.controls.effectiveFrom.value;
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: this.translate.instant('creditProductPolicy.publish.confirmHeading'),
          dialogContext: this.translate.instant('creditProductPolicy.publish.confirmContext', {
            revision,
            version,
            date: effectiveFrom
          }),
          type: 'Basic'
        }
      })
      .afterClosed()
      .pipe(this.rendered())
      .subscribe((result: { confirm?: boolean } | undefined) => {
        if (result?.confirm) this.confirmPublish(revision, effectiveFrom);
      });
  }
  private confirmPublish(revision: number, effectiveFrom: string) {
    if (
      !this.canPublishNow ||
      this.configuration.revision !== revision ||
      this.publishForm.controls.effectiveFrom.value !== effectiveFrom
    )
      return;
    this.start();
    const refresh = { edits: this.edits, effectiveFrom };
    this.api
      .publish(this.loanProductId, revision, effectiveFrom)
      .pipe(
        switchMap((published) => {
          this.readinessChecks.next();
          this.publication = null;
          this.configuration = { ...this.configuration, readiness: null, latestVersion: published };
          this.publicationRefresh = refresh;
          this.historyRefresh++;
          this.notice = {
            key: 'creditProductPolicy.messages.published',
            params: {
              version: published.version,
              date: published.effectiveFrom,
              status: this.translate.instant('creditProductPolicy.status.' + published.status)
            }
          };
          this.changeDetector.markForCheck();
          return this.refreshAfterPublication(refresh);
        }),
        finalize(() => (this.busy = false)),
        this.rendered()
      )
      .subscribe({ error: (error) => this.failed(error) });
  }
  private refreshAfterPublication(refresh: PublicationRefresh) {
    return forkJoin({
      configuration: this.api.configuration(this.loanProductId),
      readiness: this.api.readiness(this.loanProductId)
    }).pipe(
      tap(({ configuration, readiness }) => {
        const published = this.configuration.latestVersion;
        if (published && (configuration.latestVersion?.version ?? 0) < published.version) {
          configuration = { ...configuration, latestVersion: published };
        }
        this.publication = readiness;
        this.apply(
          configuration,
          refresh.edits,
          this.publishForm.controls.effectiveFrom.value === refresh.effectiveFrom
        );
        this.publicationRefresh = null;
      }),
      catchError((error) => {
        this.failure = classifyFailure(error);
        return EMPTY;
      })
    );
  }
}
