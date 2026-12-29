/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatRadioModule } from '@angular/material/radio';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, filter } from 'rxjs';

import { HasUnsavedChanges, warnBeforeUnload } from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryLabelPipe } from '../../shared/treasury-label.pipe';
import { TreasurySection } from '../../shared/treasury-section';
import { TreasurySignIn } from '../../shared/treasury-sign-in';
import { TreasuryNotice, isOutcomeUnknown } from '../../treasury-errors';
import { TreasuryService } from '../../treasury.service';
import { RefusedValue, configurationRefusal, isOutdated, refusedValues } from '../configuration-errors';
import { PolicyFieldComponent } from '../policy-field/policy-field.component';
import { PolicyForm, dailyLimitForm, policyForm, readPolicy } from '../policy-form';
import {
  PolicyReviewDialogComponent,
  PolicyReviewDialogData
} from '../policy-review-dialog/policy-review-dialog.component';
import {
  POLICY_REFERENCE,
  activeVersion,
  currenciesWithoutDailyLimit,
  dailyLimitErrors,
  hasDuplicateDailyLimit,
  isComplete,
  isSameConfiguration,
  pendingVersion,
  serviceCurrency,
  serviceLimitErrors,
  withPolicy
} from '../treasury-policy';
import {
  ConfigurationVersion,
  LIMITED_CLASSIFICATIONS,
  LIMIT_EXCEEDED_RULES,
  PolicyEdit,
  TreasuryConfiguration,
  isCount
} from '../treasury-policy.models';

/** From the first warning to the limit that nobody can override. */
const SERVICE_TIERS = [
  { tier: 'warning', fields: ['warningBatchAmount'] },
  {
    tier: 'maximum',
    fields: [
      'maximumBatchAmount',
      'maximumTransactionAmount',
      'maximumBatchItems'
    ]
  },
  {
    tier: 'ceiling',
    fields: [
      'ceilingBatchAmount',
      'ceilingTransactionAmount',
      'ceilingBatchItems'
    ]
  }
];
const DAILY_TIERS = [
  { tier: 'warning', fields: ['warningAmount'] },
  {
    tier: 'maximum',
    fields: [
      'maximumAmount',
      'maximumOperations'
    ]
  },
  {
    tier: 'ceiling',
    fields: [
      'ceilingAmount',
      'ceilingOperations'
    ]
  }
];

/**
 * Proposes other limits and authorization rules. The proposal is the whole configuration in force
 * with only these values replaced, and it takes effect when another user approves it (WEB-1704).
 */
@Component({
  selector: 'mifosx-policy-editor',
  templateUrl: './policy-editor.component.html',
  styleUrls: ['./policy-editor.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatProgressBar,
    MatRadioModule,
    PolicyFieldComponent,
    TreasuryLabelPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PolicyEditorComponent implements HasUnsavedChanges {
  private readonly api = inject(TreasuryService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private formChanges?: Subscription;

  readonly signIn = new TreasurySignIn();
  readonly serviceTiers = SERVICE_TIERS;
  readonly dailyTiers = DAILY_TIERS;
  readonly classifications = LIMITED_CLASSIFICATIONS;
  readonly rules = LIMIT_EXCEEDED_RULES;
  readonly isCount = isCount;

  readonly versions = new TreasurySection<ConfigurationVersion[]>(this.destroyRef);
  /** Decimal places by currency; a currency that this user cannot read is checked by the server only. */
  private readonly digits = toSignal(this.api.getCurrencyDigits(), { initialValue: {} as Record<string, number> });

  /** The approved version that the form was filled from, and that the proposal replaces. */
  readonly base = signal<ConfigurationVersion | null>(null);
  /** Why nothing can be proposed; the form is not shown then. */
  readonly blocker = signal<'none' | 'pending' | 'incomplete' | null>(null);
  readonly form = signal<PolicyForm | null>(null);
  private readonly edit = signal<PolicyEdit | null>(null);
  readonly phase = signal<'editing' | 'sending' | 'checking' | 'unverified' | 'outdated'>('editing');
  readonly reviewed = signal(false);
  readonly notice = signal<TreasuryNotice | null>(null);
  readonly refused = signal<RefusedValue[]>([]);
  private submitted: TreasuryConfiguration | null = null;
  private versionsBeforeSubmission = new Set<number>();
  private saved = false;

  readonly busy = computed(() => this.phase() === 'sending' || this.phase() === 'checking');
  readonly editingLocked = computed(() => this.phase() !== 'editing' || this.signIn.changed());
  readonly proposed = computed(() => {
    const base = this.base();
    const edit = this.edit();
    return base && edit ? withPolicy(base.configuration, edit) : null;
  });
  readonly services = computed(() => {
    const configuration = this.base()?.configuration;
    return (configuration?.services ?? []).map((service) => ({
      code: service.code,
      classification: service.classification,
      currencyCode: serviceCurrency(configuration, service.accountReference) ?? ''
    }));
  });
  readonly exceptionsAllowed = computed(() => this.edit()?.authorization.limitExceeded === 'EXCEPTION_APPROVAL');
  readonly limitErrors = computed(() =>
    (this.edit()?.limits ?? []).map((limits, index) =>
      serviceLimitErrors(limits, this.exceptionsAllowed(), this.digitsOf(this.services()[index].currencyCode))
    )
  );
  readonly dailyErrors = computed(() =>
    (this.edit()?.dailyLimits ?? []).map((limit) =>
      dailyLimitErrors(limit, this.exceptionsAllowed(), this.digitsOf(limit.currencyCode))
    )
  );
  readonly duplicateDailyLimit = computed(() => hasDuplicateDailyLimit(this.edit()?.dailyLimits ?? []));
  readonly missingDailyLimits = computed(() => {
    const base = this.base();
    return base ? currenciesWithoutDailyLimit(base.configuration, this.edit()?.dailyLimits ?? []) : [];
  });
  readonly referenceInvalid = computed(() => !POLICY_REFERENCE.test(this.edit()?.authorization.policyReference ?? ''));
  readonly valid = computed(
    () => ![
        ...this.limitErrors(),
        ...this.dailyErrors()
      ].some(
        (errors) => Object.keys(errors).length
      ) && !this.duplicateDailyLimit() && !this.missingDailyLimits().length && !this.referenceInvalid()
  );

  constructor() {
    warnBeforeUnload(this);
    this.load();
  }

  /** Starts again from the version in force, which drops what was typed. */
  load(): void {
    this.versions.load(this.api.getConfigurationVersions(), (error) => {
      if (!error) {
        this.start(this.versions.value() ?? []);
      }
    });
  }

  hasUnsavedChanges(): boolean {
    const base = this.base();
    const proposed = this.proposed();
    return !this.saved && !!base && !!proposed && (this.busy() || !isSameConfiguration(base.configuration, proposed));
  }

  addDailyLimit(): void {
    this.form().controls.dailyLimits.push(dailyLimitForm());
    this.focus('.daily-limit:last-of-type mat-select');
  }

  removeDailyLimit(index: number): void {
    this.form().controls.dailyLimits.removeAt(index);
    this.focus('.add-daily-limit');
  }

  review(): void {
    if (this.phase() !== 'editing') {
      return;
    }
    this.notice.set(null);
    this.refused.set([]);
    if (!this.signIn.check()) {
      return;
    }
    if (!this.valid()) {
      this.reviewed.set(true);
      this.notice.set({ key: 'treasury.configuration.notices.invalid', tone: 'error' });
      this.focus('[aria-invalid="true"]');
      return;
    }
    const { configuration: previous, version } = this.base();
    const proposed = this.proposed();
    if (isSameConfiguration(previous, proposed)) {
      this.notice.set({ key: 'treasury.configuration.notices.unchanged', tone: 'info' });
      return;
    }
    this.dialog
      .open<PolicyReviewDialogComponent, PolicyReviewDialogData, boolean>(PolicyReviewDialogComponent, {
        data: { previous, proposed, version },
        width: '800px',
        maxWidth: '95vw'
      })
      .afterClosed()
      .pipe(
        filter((confirmed) => confirmed === true),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.submit(version, proposed));
  }

  private submit(baseVersion: number, configuration: TreasuryConfiguration): void {
    if (this.phase() !== 'editing' || !this.signIn.check()) {
      return;
    }
    this.phase.set('sending');
    this.submitted = configuration;
    this.versionsBeforeSubmission = new Set(this.versions.value()?.map(({ version }) => version));
    this.api
      .proposeConfiguration(baseVersion, configuration)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (version) => {
          // The page of the proposal would open for somebody who did not propose it.
          if (this.signIn.check()) {
            this.finish(version);
          } else {
            this.phase.set('unverified');
          }
        },
        error: (error: unknown) => {
          if (isOutcomeUnknown(error)) {
            this.verify();
            return;
          }
          this.phase.set(isOutdated(error) ? 'outdated' : 'editing');
          this.notice.set(configurationRefusal(error));
          this.refused.set(refusedValues(error, configuration));
        }
      });
  }

  /**
   * A proposal has no key that would make sending it twice safe, so after a lost answer the versions
   * tell whether it was recorded.
   */
  verify(): void {
    if (!this.signIn.check()) {
      this.leaveUnverified();
      return;
    }
    this.phase.set('checking');
    this.notice.set({ key: 'treasury.configuration.notices.checking', tone: 'info' });
    this.api
      .getConfigurationVersions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (versions) => {
          if (!this.signIn.check()) {
            this.leaveUnverified();
            return;
          }
          const base = this.base().version;
          this.versions.value.set(versions);
          const recorded = versions.find(
            ({ version, makerId, configuration }) =>
              !this.versionsBeforeSubmission.has(version) &&
              makerId === this.signIn.credentials?.userId &&
              isSameConfiguration(this.submitted, configuration)
          );
          if (recorded) {
            this.finish(recorded);
          } else if (pendingVersion(versions) || activeVersion(versions)?.version !== base) {
            this.phase.set('outdated');
            this.notice.set({ key: 'treasury.configuration.refused.outdated', tone: 'error' });
          } else {
            this.phase.set('editing');
            this.notice.set({ key: 'treasury.configuration.notices.notRecorded', tone: 'error' });
          }
        },
        error: () => this.leaveUnverified()
      });
  }

  private leaveUnverified(): void {
    this.phase.set('unverified');
    this.notice.set({ key: 'treasury.configuration.notices.unverified', tone: 'error' });
  }

  private start(versions: ConfigurationVersion[]): void {
    const active = activeVersion(versions);
    this.formChanges?.unsubscribe();
    this.form.set(null);
    this.edit.set(null);
    this.base.set(active);
    this.phase.set('editing');
    this.reviewed.set(false);
    this.notice.set(null);
    this.refused.set([]);
    this.blocker.set(
      !active ? 'none' : pendingVersion(versions) ? 'pending' : isComplete(active.configuration) ? null : 'incomplete'
    );
    if (this.blocker()) {
      return;
    }
    const form = policyForm(active.configuration);
    this.edit.set(readPolicy(form));
    this.formChanges = form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.edit.set(readPolicy(form)));
    this.form.set(form);
  }

  private finish({ version }: ConfigurationVersion): void {
    this.saved = true;
    this.router.navigate(
      [
        '../versions',
        version
      ],
      { relativeTo: this.route, state: { proposed: true } }
    );
  }

  private digitsOf(currencyCode: string): number | null {
    return this.digits()[currencyCode] ?? null;
  }

  private focus(selector: string): void {
    afterNextRender(() => this.element.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector
    });
  }
}
