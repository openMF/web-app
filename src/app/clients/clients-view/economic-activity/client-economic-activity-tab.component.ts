/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute } from '@angular/router';
import { _ as extract, TranslatePipe } from '@ngx-translate/core';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { IndustryClass, Occupation } from 'app/shared/economic-classification/economic-classification.models';
import { IndustryClassFieldComponent } from 'app/shared/economic-classification/industry-class-field/industry-class-field.component';
import { OccupationAutocompleteComponent } from 'app/shared/economic-classification/occupation-autocomplete/occupation-autocomplete.component';
import {
  HasUnsavedChanges,
  confirmDiscardChanges,
  warnBeforeUnload
} from 'app/shared/unsaved-changes/unsaved-changes.guard';
import { EMPTY, Observable, catchError, forkJoin, map, of, startWith, switchMap, timeout, timer } from 'rxjs';
import { ClientEconomicActivityService, ClientRiskService } from './client-economic-activity.service';
import { ClientFileCompleteness } from './client-file-completeness.scope';
import { CongruenceAlertComponent } from './congruence-alert.component';
import { EconomicActivityDraftStore } from './economic-activity-draft.store';
import {
  EconomicActivityValue,
  createEconomicActivityForm,
  formValueOf,
  normalized,
  requireSelections,
  sameValue,
  toUpdate
} from './economic-activity-form';
import { ACKNOWLEDGE_FAILURE_MESSAGES, WRITE_FAILURE_MESSAGES } from './economic-activity-labels';
import { EconomicActivitySummaryComponent } from './economic-activity-summary.component';
import {
  WRITE_DEADLINE_MS,
  WriteFailure,
  fieldErrors,
  newIdempotencyKey,
  writeFailure,
  writeOutcome
} from './economic-activity-write';
import {
  CommandResult,
  Congruence,
  EconomicActivity,
  EconomicActivityTemplate,
  LegacyReconciliation,
  RiskProfile,
  RiskResult
} from './economic-activity.models';
import { LegacyActivityPanelComponent } from './legacy-activity-panel.component';
import { RiskEffectCardComponent, RiskSource } from './risk-effect-card.component';
import { WorkInformationFieldsComponent } from './work-information-fields.component';

/** The occupation and class on screen, the pair the backend rates. */
interface Pair {
  occupationId: number;
  industryClassCode: string;
}

interface RiskState {
  source: RiskSource;
  /** The pair this state belongs to, as `pairKey` gives it. */
  pair: string | null;
  loading: boolean;
  risk: RiskProfile | null;
  congruence: Congruence | null;
  failure: string | null;
}

export type NoticeKind = 'success' | 'info' | 'warning' | 'error';

export interface Notice {
  kind: NoticeKind;
  key: string;
  /** A second message, such as the reason a save failed. */
  detail?: string;
}

/** A write whose outcome is unknown; retrying the identical body reuses its Idempotency-Key. */
interface Attempt {
  body: string;
  key: string;
}

type LoadState = 'loading' | 'ready' | 'failed';

const PREVIEW_DEBOUNCE_MS = 250;
const NO_RISK: RiskState = { source: 'none', pair: null, loading: false, risk: null, congruence: null, failure: null };

export function pairKey(pair: Pair | null): string | null {
  return pair ? `${pair.occupationId}|${pair.industryClassCode}` : null;
}

function pairOf(value: EconomicActivityValue): Pair | null {
  const clean = normalized(value);
  return clean.occupationId !== null && clean.industryClassCode
    ? { occupationId: clean.occupationId, industryClassCode: clean.industryClassCode }
    : null;
}

/**
 * The client's economic activity: occupation, SCIAN activity and work information, with the
 * backend's live risk preview, the congruence review and the client file completeness. Every
 * calculation is the backend's; drafts stay in memory and are never written without Save.
 */
@Component({
  selector: 'mifosx-client-economic-activity-tab',
  imports: [
    ReactiveFormsModule,
    TranslatePipe,
    DateFormatPipe,
    MatButton,
    MatProgressBar,
    OccupationAutocompleteComponent,
    IndustryClassFieldComponent,
    WorkInformationFieldsComponent,
    EconomicActivitySummaryComponent,
    RiskEffectCardComponent,
    CongruenceAlertComponent,
    LegacyActivityPanelComponent
  ],
  templateUrl: './client-economic-activity-tab.component.html',
  styleUrls: ['./client-economic-activity-tab.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientEconomicActivityTabComponent implements HasUnsavedChanges {
  private readonly api = inject(ClientEconomicActivityService);
  private readonly riskApi = inject(ClientRiskService);
  private readonly drafts = inject(EconomicActivityDraftStore);
  private readonly pendingApproval = inject(PendingApprovalService);
  private readonly completeness = inject(ClientFileCompleteness, { optional: true });
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly occupationField = viewChild(OccupationAutocompleteComponent);
  private readonly classField = viewChild(IndustryClassFieldComponent);
  private readonly noticeRegion = viewChild<ElementRef<HTMLElement>>('noticeRegion');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);

  readonly clientId = Number(this.route.parent?.snapshot.paramMap.get('clientId'));
  readonly form = createEconomicActivityForm();

  readonly loadState = signal<LoadState>('loading');
  readonly template = signal<EconomicActivityTemplate | null>(null);
  /** The committed activity, as last read. */
  readonly activity = signal<EconomicActivity | null>(null);
  readonly legacy = signal<LegacyReconciliation | null>(null);
  /**
   * The committed occupation and class handed to the pickers, so they show them without reading them
   * again. Changed only together with a reset of the form to the committed values.
   */
  readonly occupationSeed = signal<Occupation | null>(null);
  readonly classSeed = signal<IndustryClass | null>(null);
  /** What the pickers show for the values in the form, as they resolved or the user chose them. */
  readonly selectedOccupation = computed(() => this.occupationField()?.selected() ?? null);
  readonly selectedClass = computed(() => this.classField()?.selected() ?? null);
  readonly value = signal<EconomicActivityValue>(this.form.getRawValue());
  /** Bumped by every status change of the form, so validity is read inside computeds. */
  private readonly formStatus = signal(this.form.status);
  readonly saving = signal(false);
  readonly acknowledging = signal(false);
  /** A committed write whose follow-up read failed: the page shows stale data until it is retried. */
  readonly refreshFailed = signal(false);
  readonly notice = signal<Notice | null>(null);
  /** Pairs whose acknowledgement waits for a checker. */
  readonly pendingAcknowledgements = signal<ReadonlySet<string>>(new Set());
  /** A change of the activity waits for a checker. */
  readonly updatePending = signal(false);
  private readonly previewGeneration = signal(0);
  private saveAttempt: Attempt | null = null;
  private acknowledgeAttempt: Attempt | null = null;

  readonly committedValue = computed(() => formValueOf(this.activity()));
  readonly committedPair = computed(() => pairOf(this.committedValue()));
  readonly pair = computed(() => pairOf(this.value()));
  readonly dirty = computed(() => this.loadState() === 'ready' && !sameValue(this.value(), this.committedValue()));
  readonly permissions = computed(() => this.template()?.permissions ?? null);
  readonly capabilities = computed(() => this.template()?.capabilities ?? null);
  /** Why the activity cannot be changed here, or null when it can. */
  readonly readOnlyReason = computed<string | null>(() => {
    const template = this.template();
    if (!template) return null;
    if (!template.permissions.update) return extract('labels.economicActivity.readOnly.permission');
    if (!template.capabilities.catalogAvailable) return extract('labels.economicActivity.readOnly.catalog');
    if (!template.capabilities.writeEligible) return extract('labels.economicActivity.readOnly.ineligible');
    return null;
  });
  readonly editable = computed(() => !!this.template() && this.readOnlyReason() === null);
  readonly canSave = computed(
    () =>
      this.editable() &&
      this.dirty() &&
      this.formStatus() === 'VALID' &&
      !this.saving() &&
      !this.acknowledging() &&
      !this.refreshFailed() &&
      !this.blockedByCongruence()
  );

  readonly riskState = signal<RiskState>(NO_RISK);
  /** The congruence of the pair on screen; null while it is being calculated. */
  readonly congruence = computed(() => {
    const state = this.riskState();
    return state.pair === pairKey(this.pair()) && !state.loading ? state.congruence : null;
  });
  readonly acknowledgementPending = computed(() => {
    const key = pairKey(this.pair());
    return !!key && this.pendingAcknowledgements().has(key);
  });
  readonly canAcknowledge = computed(
    () =>
      !!this.permissions()?.acknowledge &&
      !!this.capabilities()?.writeEligible &&
      !this.saving() &&
      !this.refreshFailed()
  );
  /** Whether saving is refused until the incompatible pair on screen is confirmed. */
  readonly blockedByCongruence = computed(() => {
    const congruence = this.congruence();
    return !!this.template()?.congruenceBlocking && congruence?.status === 'INCOMPATIBLE' && !congruence.acknowledged;
  });
  readonly showLegacy = computed(() => !this.value().industryClassCode && !!this.legacy());
  readonly legacyApplicable = computed(() => {
    const legacy = this.legacy();
    if (!this.editable() || legacy?.status !== 'MAPPED') return false;
    const value = normalized(this.value());
    return value.occupationId !== legacy.occupationId || value.industryClassCode !== legacy.industryClassCode;
  });
  readonly employerName = computed(() => normalized(this.value()).employerName || null);

  constructor() {
    warnBeforeUnload(this);
    this.form.valueChanges
      .pipe(startWith(null), takeUntilDestroyed())
      .subscribe(() => this.value.set(this.form.getRawValue()));
    this.form.statusChanges.pipe(takeUntilDestroyed()).subscribe((status) => this.formStatus.set(status));
    this.watchRisk();
    this.load();
  }

  hasUnsavedChanges(): boolean {
    return this.dirty();
  }

  /** Reads the template and the committed activity, then the legacy values when no class is set. */
  load(): void {
    this.loadState.set('loading');
    this.notice.set(null);
    forkJoin([
      this.api.template(this.clientId),
      this.api.get(this.clientId)
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([
          template,
          activity
        ]) => {
          this.template.set(template);
          requireSelections(
            this.form,
            template.capabilities.requiresOccupation,
            template.capabilities.requiresIndustryClass
          );
          this.hydrate(activity, false);
          this.loadState.set('ready');
          this.applyAccess();
          this.loadLegacy(activity);
          this.takeCreationDraft();
        },
        error: (error) => {
          this.loadState.set('failed');
          const status = error?.status;
          this.notice.set({
            kind: 'error',
            key:
              status === 403
                ? extract('errors.economicActivity.load.forbidden')
                : status === 404
                  ? extract('errors.economicActivity.load.notFound')
                  : extract('errors.economicActivity.load.failed')
          });
        }
      });
  }

  /** Discards the draft after confirmation and shows the committed values again. */
  cancel(): void {
    if (!this.dirty()) return;
    confirmDiscardChanges(this.dialog)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((discard) => {
        if (!discard) return;
        this.restoreCommitted();
        this.notice.set(null);
      });
  }

  /** Opens the activity picker, from the congruence review. */
  changeActivity(): void {
    this.classField()?.open();
  }

  retryPreview(): void {
    this.previewGeneration.update((generation) => generation + 1);
  }

  /**
   * Copies the pair the backend mapped from the earlier datatable into the form at once; nothing is
   * saved. The pickers read the details of the new values themselves.
   */
  applyLegacy(): void {
    const legacy = this.legacy();
    if (!this.legacyApplicable() || legacy?.occupationId == null || !legacy.industryClassCode) return;
    this.form.patchValue({ occupationId: legacy.occupationId, industryClassCode: legacy.industryClassCode });
    this.form.markAsDirty();
    this.notice.set({ kind: 'info', key: extract('labels.economicActivity.legacy.applied') });
  }

  /** Confirms that the incompatible pair on screen is correct. */
  acknowledge(): void {
    const activity = this.activity();
    const pair = this.pair();
    if (!activity || !pair || !this.canAcknowledge() || this.acknowledging()) return;
    const body = { expectedVersion: activity.version, ...pair };
    const key = this.attemptKey('acknowledge', body);
    this.acknowledging.set(true);
    this.notice.set(null);
    this.api
      .acknowledgeCongruence(this.clientId, body, key)
      .pipe(timeout(WRITE_DEADLINE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.acknowledging.set(false);
          this.afterAcknowledge(result, pair, activity.version);
        },
        error: (error) => {
          this.acknowledging.set(false);
          this.afterWriteError('acknowledge', error);
        }
      });
  }

  /** Saves the draft once; a retry after an unknown outcome repeats the identical request. */
  save(): void {
    const activity = this.activity();
    if (!activity || !this.canSave()) return;
    if (this.blockedByCongruence()) {
      this.notice.set({ kind: 'warning', key: WRITE_FAILURE_MESSAGES.blocked });
      this.focusNotice();
      return;
    }
    const body = toUpdate(this.form.getRawValue(), activity.version);
    const key = this.attemptKey('save', body);
    this.saving.set(true);
    this.notice.set(null);
    this.form.disable({ emitEvent: false });
    this.api
      .update(this.clientId, body, key)
      .pipe(timeout(WRITE_DEADLINE_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // A committed save keeps the form locked until the follow-up read has shown the result.
        next: (result) => this.afterSave(result),
        error: (error) => {
          this.endSaving();
          this.afterWriteError('save', error);
        }
      });
  }

  /** Reads the committed activity again after a write whose follow-up read failed. */
  retryRefresh(): void {
    this.reloadCommitted(true);
  }

  private afterSave(result: CommandResult): void {
    const outcome = writeOutcome(result, this.clientId);
    if (outcome === 'uncertain') {
      this.endSaving();
      this.notice.set({ kind: 'warning', key: WRITE_FAILURE_MESSAGES.uncertain });
      this.focusNotice();
      return;
    }
    this.saveAttempt = null;
    if (outcome === 'pending') {
      this.endSaving();
      this.pendingApproval.notify(result);
      this.updatePending.set(true);
      this.restoreCommitted();
      this.notice.set({ kind: 'info', key: extract('labels.economicActivity.save.pending') });
      return;
    }
    this.updatePending.set(false);
    this.reloadCommitted(false, { kind: 'success', key: extract('labels.economicActivity.save.saved') }, () =>
      this.endSaving()
    );
  }

  private afterAcknowledge(result: CommandResult, pair: Pair, readVersion: number): void {
    const outcome = writeOutcome(result, this.clientId);
    if (outcome === 'uncertain') {
      this.notice.set({ kind: 'warning', key: ACKNOWLEDGE_FAILURE_MESSAGES.uncertain });
      this.focusNotice();
      return;
    }
    this.acknowledgeAttempt = null;
    const key = pairKey(pair) as string;
    if (outcome === 'pending') {
      this.pendingApproval.notify(result);
      this.pendingAcknowledgements.update((keys) => new Set(keys).add(key));
      this.notice.set({ kind: 'info', key: extract('labels.economicActivity.congruence.pendingNotice') });
      return;
    }
    const changes = result.changes ?? {};
    if (changes.proposed === true || changes.version === readVersion) {
      // A proposal for the draft pair: the save at the same version applies it.
      if (changes.congruence) {
        this.riskState.update((state) =>
          state.pair === key ? { ...state, congruence: changes.congruence as Congruence } : state
        );
      }
      this.retryPreview();
      this.notice.set({ kind: 'success', key: extract('labels.economicActivity.congruence.proposed') });
      return;
    }
    this.reloadCommitted(true, { kind: 'success', key: extract('labels.economicActivity.congruence.confirmed') });
  }

  private afterWriteError(kind: 'save' | 'acknowledge', error: unknown): void {
    const failure = writeFailure(error);
    const messages = kind === 'save' ? WRITE_FAILURE_MESSAGES : ACKNOWLEDGE_FAILURE_MESSAGES;
    if (failure !== 'uncertain') this.clearAttempt(kind);
    if (failure === 'invalid' && kind === 'save') {
      const fields = fieldErrors(error);
      const names = Object.keys(fields) as (keyof typeof this.form.controls)[];
      for (const name of names) {
        const control = this.form.controls[name];
        control.setErrors({ ...control.errors, server: fields[name] });
        control.markAsTouched();
      }
      this.formStatus.set(this.form.status);
      this.notice.set({ kind: 'error', key: messages.invalid });
      if (names.length) {
        this.focusFirstInvalid();
        return;
      }
    } else {
      this.notice.set({ kind: failure === 'uncertain' ? 'warning' : 'error', key: messages[failure] });
    }
    if (failure === 'stale') {
      // Someone else changed the activity: read it again but keep this draft; the user saves again.
      this.reloadCommitted(true);
    } else if (failure === 'blocked') {
      this.retryPreview();
    } else if (failure === 'ineligible') {
      this.reloadTemplate();
    }
    this.focusNotice();
  }

  /**
   * Reads the committed activity after a write. With `keepDraft`, the values on screen stay; else
   * the form shows the new committed values. `settled` runs once the read succeeded or failed, before
   * the notice is shown.
   */
  private reloadCommitted(keepDraft: boolean, success?: Notice, settled?: () => void): void {
    this.api
      .get(this.clientId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (activity) => {
          this.refreshFailed.set(false);
          this.hydrate(activity, keepDraft);
          settled?.();
          this.retryPreview();
          this.completeness?.refresh();
          if (success) this.notice.set(success);
        },
        error: () => {
          this.refreshFailed.set(true);
          settled?.();
          this.completeness?.refresh();
          this.notice.set({
            kind: 'warning',
            key: success
              ? extract('errors.economicActivity.refresh.afterWrite')
              : extract('errors.economicActivity.refresh.failed')
          });
          this.focusNotice();
        }
      });
  }

  private reloadTemplate(): void {
    this.api
      .template(this.clientId)
      .pipe(
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((template) => {
        this.template.set(template);
        this.applyAccess();
      });
  }

  /** Takes a read activity as committed; the form follows unless the draft is kept. */
  private hydrate(activity: EconomicActivity, keepDraft: boolean): void {
    this.activity.set(activity);
    if (keepDraft && this.dirty()) return;
    this.restoreCommitted();
  }

  private restoreCommitted(): void {
    const activity = this.activity();
    this.seedPickers(activity?.occupation ?? null, activity?.industryClass ?? null);
    this.form.reset(formValueOf(activity));
    this.formStatus.set(this.form.status);
    this.saveAttempt = null;
  }

  /**
   * Hands the pickers the occupation and class already read before their values change, so they
   * show them without reading them again.
   */
  private seedPickers(occupation: Occupation | null, industryClass: IndustryClass | null): void {
    this.occupationSeed.set(occupation);
    this.classSeed.set(industryClass);
    if (this.loadState() === 'ready') this.changeDetector.detectChanges();
  }

  private applyAccess(): void {
    if (this.editable() && !this.saving()) this.form.enable({ emitEvent: false });
    else this.form.disable({ emitEvent: false });
    this.formStatus.set(this.form.status);
  }

  private endSaving(): void {
    this.saving.set(false);
    this.applyAccess();
  }

  private loadLegacy(activity: EconomicActivity): void {
    if (activity.industryClass) {
      this.legacy.set(null);
      return;
    }
    this.api
      .legacy(this.clientId)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((legacy) => this.legacy.set(legacy));
  }

  /**
   * Restores the values a failed save after creating this client left behind, at once, so the
   * unsaved-changes guard protects them from the start. The draft stays stored while the tab is read
   * only.
   */
  private takeCreationDraft(): void {
    if (!this.editable()) return;
    const draft = this.drafts.take(this.clientId);
    if (!draft) return;
    this.form.patchValue(draft.value);
    if (!this.dirty()) {
      // The save after creating the client went through after all.
      this.notice.set({ kind: 'success', key: extract('labels.economicActivity.creation.alreadySaved') });
      return;
    }
    this.form.markAsDirty();
    if (draft.failure === 'uncertain') {
      // Only the request sent with this key may repeat it; a save of other values or another version gets a new key.
      this.saveAttempt = { body: JSON.stringify(draft.request), key: draft.idempotencyKey };
    }
    this.notice.set({
      kind: 'warning',
      key: extract('labels.economicActivity.creation.draftRestored'),
      detail: WRITE_FAILURE_MESSAGES[draft.failure as WriteFailure]
    });
  }

  /** The key of a write: the stored one when retrying the identical body, otherwise a new one. */
  private attemptKey(kind: 'save' | 'acknowledge', body: object): string {
    const text = JSON.stringify(body);
    const previous = kind === 'save' ? this.saveAttempt : this.acknowledgeAttempt;
    const attempt = previous?.body === text ? previous : { body: text, key: newIdempotencyKey() };
    if (kind === 'save') this.saveAttempt = attempt;
    else this.acknowledgeAttempt = attempt;
    return attempt.key;
  }

  private clearAttempt(kind: 'save' | 'acknowledge'): void {
    if (kind === 'save') this.saveAttempt = null;
    else this.acknowledgeAttempt = null;
  }

  /**
   * Shows the committed risk for the committed pair and otherwise asks the backend for a preview of
   * the pair on screen, debounced; a newer pair cancels the request of an older one.
   */
  private watchRisk(): void {
    const request = computed(
      () => ({
        ready: this.loadState() === 'ready',
        pair: this.pair(),
        committed: this.committedPair(),
        activity: this.activity(),
        generation: this.previewGeneration()
      }),
      {
        equal: (a, b) =>
          a.ready === b.ready &&
          pairKey(a.pair) === pairKey(b.pair) &&
          pairKey(a.committed) === pairKey(b.committed) &&
          a.activity === b.activity &&
          a.generation === b.generation
      }
    );
    toObservable(request)
      .pipe(
        switchMap((current) => {
          const key = pairKey(current.pair);
          if (!current.ready || !current.pair || !key) return of(NO_RISK);
          if (key === pairKey(current.committed) && current.activity) {
            // The committed record carries the risk and congruence the backend stored for it.
            return of<RiskState>({
              source: 'committed',
              pair: key,
              loading: false,
              risk: current.activity.risk,
              congruence: current.activity.congruence,
              failure: null
            });
          }
          return this.previewOf(current.pair, key);
        }),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.riskState.set(state));
  }

  private previewOf(pair: Pair, key: string): Observable<RiskState> {
    const source: RiskSource = 'preview';
    const loading: RiskState = { source, pair: key, loading: true, risk: null, congruence: null, failure: null };
    return timer(PREVIEW_DEBOUNCE_MS).pipe(
      switchMap(() => this.riskApi.preview(this.clientId, pair.occupationId, pair.industryClassCode)),
      map((result: RiskResult): RiskState => ({
        source,
        pair: key,
        loading: false,
        risk: result.risk,
        congruence: result.congruence,
        failure: null
      })),
      catchError((error) =>
        of<RiskState>({
          source,
          pair: key,
          loading: false,
          risk: null,
          congruence: null,
          failure:
            writeFailure(error) === 'policyUnavailable'
              ? extract('errors.economicActivity.risk.policyUnavailable')
              : extract('errors.economicActivity.risk.previewFailed')
        })
      ),
      startWith(loading)
    );
  }

  private focusNotice(): void {
    setTimeout(() => this.noticeRegion()?.nativeElement.focus());
  }

  private focusFirstInvalid(): void {
    setTimeout(() => {
      const target = this.host.nativeElement.querySelector<HTMLElement>(
        '.ng-invalid input:not([disabled]), input.ng-invalid:not([disabled]), mat-select.ng-invalid'
      );
      target?.focus();
    });
  }
}
