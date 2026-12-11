/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { MonoTypeOperatorFunction, Subscription, catchError, finalize, forkJoin, of } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CreditProductPolicyFormComponent } from './credit-product-policy-form.component';
import { CreditProductPolicyReadinessComponent, translatedCode } from './credit-product-policy-readiness.component';
import {
  CreditPolicyAudit,
  CreditPolicyFailure,
  CreditPolicyForm,
  CreditPolicyTemplate,
  CreditPolicyVersion,
  VersionSummary,
  changedPolicyFields,
  classifyFailure,
  createCreditPolicyForm,
  patchCreditPolicyForm
} from './credit-product-policy.model';
import { CreditPolicyReferences, CreditProductPolicyService } from './credit-product-policy.service';

/** Published versions, effective-date lookup and the append-only audit trail; everything here is read-only. */
@Component({
  selector: 'mifosx-credit-product-policy-history',
  templateUrl: './credit-product-policy-history.component.html',
  styleUrls: ['./credit-product-policy.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTableModule,
    CreditProductPolicyFormComponent,
    CreditProductPolicyReadinessComponent
  ]
})
export class CreditProductPolicyHistoryComponent implements OnChanges {
  @Input({ required: true }) loanProductId: number;
  @Input({ required: true }) template: CreditPolicyTemplate;
  @Input() references: CreditPolicyReferences | null = null;
  /** Incremented by the editor after a save or publication so the history is read again. */
  @Input() refresh = 0;
  private api = inject(CreditProductPolicyService);
  private builder = inject(FormBuilder);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);
  private changeDetector = inject(ChangeDetectorRef);
  readonly pageSize = 20;
  readonly versionColumns = [
    'version',
    'draftRevision',
    'effectiveRange',
    'status',
    'publishedAt',
    'policyHash',
    'actions'
  ];
  loading = false;
  /** The last history load succeeded, so empty lists really mean "nothing yet" rather than "not read". */
  loaded = false;
  failure: CreditPolicyFailure | null = null;
  versions: VersionSummary[] = [];
  audit: CreditPolicyAudit[] = [];
  auditComplete = false;
  selected: CreditPolicyVersion | null = null;
  /** Changed top-level policy fields against the previous version; null for the first version. */
  changedFromPrevious: string[] | null = null;
  /** The previous version could not be read, so the selected version is shown without a comparison. */
  comparisonUnavailable = false;
  versionForm: CreditPolicyForm | null = null;
  lookupForm = this.builder.nonNullable.group({ asOf: '' });
  lookup: { asOf: string; version: CreditPolicyVersion | null } | null = null;
  /** Reads that depend on the loaded history; a new load cancels them so a stale page or lookup never lands. */
  private reads = new Subscription();

  ngOnChanges(changes: SimpleChanges) {
    if (changes['loanProductId'] || changes['refresh']) this.load();
  }
  get scheduled(): VersionSummary[] {
    return this.versions.filter((version) => version.status === 'SCHEDULED');
  }

  load() {
    this.reads.unsubscribe();
    this.reads = new Subscription();
    this.loading = true;
    this.loaded = false;
    this.failure = null;
    // A refresh may follow a publication, which can change the version in force on the looked-up date.
    this.lookup = null;
    const load = forkJoin({
      versions: this.api.versions(this.loanProductId),
      audit: this.api.history(this.loanProductId, 0, this.pageSize)
    })
      .pipe(
        finalize(() => (this.loading = false)),
        this.rendered()
      )
      .subscribe({
        next: ({ versions, audit }) => {
          this.versions = versions || [];
          this.audit = audit || [];
          this.auditComplete = this.audit.length < this.pageSize;
          this.loaded = true;
          if (this.selected && !this.versions.some((version) => version.version === this.selected.version))
            this.closeVersion();
        },
        error: (error) => (this.failure = classifyFailure(error))
      });
    this.reads.add(load);
  }
  loadMore() {
    if (this.loading || this.auditComplete) return;
    this.loading = true;
    this.failure = null;
    const page = this.api
      .history(this.loanProductId, this.audit.length, this.pageSize)
      .pipe(
        finalize(() => (this.loading = false)),
        this.rendered()
      )
      .subscribe({
        next: (entries) => {
          this.audit = [
            ...this.audit,
            ...(entries || [])
          ];
          this.auditComplete = (entries || []).length < this.pageSize;
        },
        error: (error) => (this.failure = classifyFailure(error))
      });
    this.reads.add(page);
  }
  view(summary: VersionSummary) {
    this.loading = true;
    this.failure = null;
    const detail = forkJoin({
      version: this.api.version(this.loanProductId, summary.version),
      // Only version 1 has no predecessor; a predecessor that cannot be read leaves the comparison unavailable.
      previous:
        summary.version > 1
          ? this.api.version(this.loanProductId, summary.version - 1).pipe(catchError(() => of('unavailable' as const)))
          : of(null)
    })
      .pipe(
        finalize(() => (this.loading = false)),
        this.rendered()
      )
      .subscribe({
        next: ({ version, previous }) => {
          const form = createCreditPolicyForm(this.builder);
          patchCreditPolicyForm(form, this.builder, version.policy, null);
          form.disable({ emitEvent: false });
          this.selected = version;
          this.versionForm = form;
          this.comparisonUnavailable = previous === 'unavailable';
          this.changedFromPrevious =
            previous && previous !== 'unavailable' ? changedPolicyFields(previous.policy, version.policy) : null;
        },
        error: (error) => (this.failure = classifyFailure(error))
      });
    this.reads.add(detail);
  }
  closeVersion() {
    this.selected = null;
    this.versionForm = null;
    this.changedFromPrevious = null;
    this.comparisonUnavailable = false;
  }
  checkEffective() {
    const asOf = this.lookupForm.controls.asOf.value;
    this.loading = true;
    this.failure = null;
    const lookup = this.api
      .effective(this.loanProductId, asOf || undefined)
      .pipe(
        finalize(() => (this.loading = false)),
        this.rendered()
      )
      .subscribe({
        next: (version) => (this.lookup = { asOf, version }),
        error: (error) => {
          const failure = classifyFailure(error);
          if (failure.kind === 'notFound') this.lookup = { asOf, version: null };
          else this.failure = failure;
        }
      });
    this.reads.add(lookup);
  }
  field(name: string): string {
    return translatedCode(this.translate, 'creditProductPolicy.fields.' + name, name);
  }
  operation(name: string): string {
    return translatedCode(this.translate, 'creditProductPolicy.operations.' + name, name);
  }
  shortHash(hash: string): string {
    return (hash || '').slice(0, 12);
  }
  /** Routed pages render with OnPush (application shell): ask for a render once each request settles. */
  private rendered<T>(): MonoTypeOperatorFunction<T> {
    return (source) =>
      source.pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.changeDetector.markForCheck())
      );
  }
}
