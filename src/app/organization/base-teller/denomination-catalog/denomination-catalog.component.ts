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
  LOCALE_ID,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { catchError, filter, finalize, forkJoin, of, switchMap } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { BaseTellerService, DenominationCatalogEntry, ServicePaymentCurrencyOption } from '../base-teller.service';
import {
  ACTIVATE_DENOMINATION_CATALOG,
  CREATE_DENOMINATION_CATALOG,
  canChangeDenominationCatalog
} from './denomination-catalog.guard';
import {
  DENOMINATION_VALIDATION_PREFIX,
  DenominationRegistrationDialogComponent,
  DenominationRegistrationDialogData,
  DenominationRegistrationDialogResult
} from './denomination-registration-dialog.component';

export type DenominationStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

interface Notice {
  key: string;
  params?: Record<string, unknown>;
  /** Translation key or backend text appended to the notice. */
  detail?: string;
  tone: 'success' | 'error';
}

export interface DenominationCurrencyGroup {
  code: string;
  name?: string;
  /** `null` when the organization currencies could not be read. */
  enabled: boolean | null;
  /** Fraction digits always shown: the currency's decimal places, capped at the catalog's six. */
  fractionDigits: number;
  total: number;
  activeCount: number;
  /** Rows of this currency that match the status filter, in backend order (descending value). */
  entries: DenominationCatalogEntry[];
}

/** Backend activation codes (after the validation prefix) with a dedicated localized explanation. */
const ACTIVATION_MESSAGES: Record<string, string> = {
  'denominationType.invalid': 'denominationCatalog.errors.activationType',
  'identifier.invalid': 'denominationCatalog.errors.activationIdentifier',
  'identifier.duplicate': 'denominationCatalog.errors.activationDuplicate',
  'value.positive': 'denominationCatalog.errors.activationValue',
  'value.precision.invalid': 'denominationCatalog.errors.activationValue',
  'currencyCode.not.enabled': 'denominationCatalog.errors.currencyNotEnabled'
};
const MAX_FRACTION_DIGITS = 6;

/**
 * WEB-1511 Denomination Catalog. Lists the tenant catalog that every Base Teller cash workflow counts, registers new
 * denominations and activates inactive ones. Rows are never edited, deactivated or deleted: closings count only the
 * active catalog, so removing a denomination could strand cash already held in it.
 */
@Component({
  selector: 'mifosx-denomination-catalog',
  templateUrl: './denomination-catalog.component.html',
  styleUrls: ['./denomination-catalog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatProgressSpinnerModule,
    MatTableModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DenominationCatalogComponent implements OnInit {
  private baseTellerService = inject(BaseTellerService);
  private dialog = inject(MatDialog);
  private route = inject(ActivatedRoute);
  private translate = inject(TranslateService);
  private locale = inject(LOCALE_ID);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private readonly permissions = inject(AuthenticationService).getCredentials()?.permissions ?? [];

  readonly canCreate = canChangeDenominationCatalog(this.permissions, CREATE_DENOMINATION_CATALOG);
  readonly canActivate = canChangeDenominationCatalog(this.permissions, ACTIVATE_DENOMINATION_CATALOG);
  readonly statuses: DenominationStatusFilter[] = [
    'ALL',
    'ACTIVE',
    'INACTIVE'
  ];
  readonly displayedColumns = [
    'identifier',
    'value',
    'type',
    'status',
    ...(this.canActivate ? ['actions'] : [])
  ];
  readonly filters = new FormGroup({
    currencyCode: new FormControl<string | null>(null),
    status: new FormControl<DenominationStatusFilter>('ALL', { nonNullable: true })
  });

  catalog: DenominationCatalogEntry[] = [];
  currencies: ServicePaymentCurrencyOption[] = [];
  currenciesUnavailable = false;
  currencyOptions: Array<{ code: string; name?: string }> = [];
  groups: DenominationCurrencyGroup[] = [];
  hasLoaded = false;
  isLoading = false;
  loadError = '';
  activatingId?: DenominationCatalogEntry['id'];
  notice?: Notice;
  /** Opened from the Cash Drawer Opening empty state, which it can return to. */
  fromCashAllocation = false;
  private openingCurrencyCode: string | null = null;
  /** A reload requested while a read was in flight, and the notice it should show. */
  private queuedReload?: { success?: Notice };

  /** Returns to the opening on the currency being configured, so its context is reloaded for that currency. */
  get returnQueryParams(): { currencyCode: string | null } {
    return { currencyCode: this.filters.controls.currencyCode.value ?? this.openingCurrencyCode };
  }

  ngOnInit(): void {
    const query = this.route.snapshot.queryParamMap;
    const currencyCode = (query.get('currencyCode') ?? '').trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(currencyCode)) {
      this.filters.controls.currencyCode.setValue(currencyCode);
      this.openingCurrencyCode = currencyCode;
    }
    this.fromCashAllocation = query.get('from') === 'cash-allocation';
    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.buildGroups());
    this.load();
  }

  /**
   * Reloads the authoritative catalog; `success` replaces the notice once the refreshed rows are shown. A read already
   * in flight may predate a change the server has just committed, so a reload requested meanwhile runs after it.
   */
  load(success?: Notice): void {
    if (this.isLoading) {
      this.queuedReload = { success: success ?? this.queuedReload?.success };
      return;
    }
    this.isLoading = true;
    this.loadError = '';
    forkJoin({
      catalog: this.baseTellerService.getDenominationCatalog(),
      // Names and precision only: the catalog stays usable when currencies cannot be read.
      currencies: this.baseTellerService.getServicePaymentCurrencies().pipe(catchError(() => of(null)))
    })
      .pipe(
        finalize(() => {
          this.isLoading = false;
          const queued = this.queuedReload;
          this.queuedReload = undefined;
          if (queued && !this.destroyRef.destroyed) {
            this.load(queued.success);
          }
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ catalog, currencies }) => {
          this.catalog = Array.isArray(catalog) ? catalog : [];
          this.currenciesUnavailable = !currencies;
          this.currencies = currencies?.selectedCurrencyOptions ?? [];
          this.hasLoaded = true;
          if (success) {
            this.notice = success;
          }
          this.buildGroups();
        },
        error: (error: unknown) => {
          // Never leave stale rows on screen after a failed refresh.
          this.catalog = [];
          this.groups = [];
          this.hasLoaded = false;
          this.loadError = this.loadErrorKey(error);
          if (success) {
            this.notice = { key: 'denominationCatalog.notices.refreshFailed', tone: 'error' };
          }
        }
      });
  }

  openRegistration(currencyCode?: string): void {
    // Only against a catalog that is on screen: after a failed refresh, cached currencies are not enough.
    if (!this.canCreate || this.isLoading || !this.hasLoaded) {
      return;
    }
    this.notice = undefined;
    this.dialog
      .open<
        DenominationRegistrationDialogComponent,
        DenominationRegistrationDialogData,
        DenominationRegistrationDialogResult
      >(DenominationRegistrationDialogComponent, {
        width: '640px',
        maxWidth: '95vw',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
        data: {
          currencies: this.currencies,
          currencyCode: currencyCode ?? this.filters.controls.currencyCode.value,
          currencyLookupFailed: this.currenciesUnavailable
        }
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        const registration = result?.registration;
        if (registration) {
          // Show the new row: its currency, whatever its status.
          this.filters.setValue({ currencyCode: registration.currencyCode, status: 'ALL' }, { emitEvent: false });
          this.load({
            key: registration.active
              ? 'denominationCatalog.notices.registeredActive'
              : 'denominationCatalog.notices.registeredInactive',
            params: { identifier: registration.identifier, currency: registration.currencyCode },
            tone: 'success'
          });
        } else if (result?.uncertain) {
          this.load();
        }
      });
  }

  activate(entry: DenominationCatalogEntry, group: DenominationCurrencyGroup): void {
    if (!this.canActivate || entry.active || this.activatingId !== undefined || this.isLoading) {
      return;
    }
    this.notice = undefined;
    const params = {
      identifier: entry.identifier,
      value: this.formatValue(entry, group),
      currency: entry.currencyCode
    };
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: this.translate.instant('denominationCatalog.activation.heading'),
          dialogContext: this.translate.instant('denominationCatalog.activation.confirm', params),
          type: 'Basic'
        }
      })
      .afterClosed()
      .pipe(
        filter((result: { confirm?: boolean } | undefined) => !!result?.confirm),
        switchMap(() => {
          this.activatingId = entry.id;
          this.cdr.markForCheck();
          return this.baseTellerService.activateDenomination(entry.id).pipe(
            finalize(() => {
              this.activatingId = undefined;
              this.cdr.markForCheck();
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (activated) => {
          if (activated?.active !== true) {
            this.notice = { key: 'denominationCatalog.errors.activationUncertain', tone: 'error' };
            this.load();
            return;
          }
          this.load({ key: 'denominationCatalog.notices.activated', params, tone: 'success' });
        },
        error: (error: unknown) => this.handleActivationError(error, params)
      });
  }

  /**
   * Face value from its decimal text, never through floating point: the integer digits are grouped for the locale and
   * every stored fraction digit is kept, padded to the currency's decimal places. Anything else is shown verbatim.
   */
  formatValue(entry: DenominationCatalogEntry, group: DenominationCurrencyGroup): string {
    const text = String(entry.value ?? '').trim();
    const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
    if (!match) {
      return text;
    }
    const integer = new Intl.NumberFormat(this.locale).format(BigInt(match[1]));
    const fraction = (match[2] ?? '').replace(/0+$/, '').padEnd(group.fractionDigits, '0');
    return fraction ? `${integer}${this.decimalSeparator()}${fraction}` : integer;
  }

  /** Manual refresh: the backend catalog is the only source of truth. */
  refresh(): void {
    this.notice = undefined;
    this.load();
  }

  /** Cash workflows count legacy BILL and NOTE rows as banknotes; any other stored type is shown verbatim. */
  typeKey(type: string): string {
    const normalized = (type ?? '').toUpperCase();
    if (normalized === 'COIN') {
      return 'denominationCatalog.types.COIN';
    }
    return [
      'BANKNOTE',
      'BILL',
      'NOTE'
    ].includes(normalized) ? 'denominationCatalog.types.BANKNOTE' : type;
  }

  private decimalSeparator(): string {
    return new Intl.NumberFormat(this.locale).formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? '.';
  }

  private buildGroups(): void {
    const { currencyCode, status } = this.filters.getRawValue();
    const codes = new Set<string>([
      ...this.currencies.map((currency) => currency.code),
      ...this.catalog.map((entry) => entry.currencyCode)
    ]);
    if (currencyCode) {
      codes.add(currencyCode);
    }
    const sorted = [...codes].sort();
    this.currencyOptions = sorted.map((code) => ({
      code,
      name: this.currencies.find((currency) => currency.code === code)?.name
    }));
    this.groups = (currencyCode ? [currencyCode] : sorted).map((code) => {
      const currency = this.currencies.find((option) => option.code === code);
      const rows = this.catalog.filter((entry) => entry.currencyCode === code);
      const places = currency?.decimalPlaces;
      const minimum = Number.isInteger(places) ? Math.min(Math.max(places!, 0), MAX_FRACTION_DIGITS) : 0;
      return {
        code,
        name: currency?.name,
        enabled: this.currenciesUnavailable ? null : !!currency,
        fractionDigits: minimum,
        total: rows.length,
        activeCount: rows.filter((entry) => entry.active).length,
        entries: rows.filter((entry) => status === 'ALL' || entry.active === (status === 'ACTIVE'))
      };
    });
    this.cdr.markForCheck();
  }

  private handleActivationError(error: unknown, params: Record<string, unknown>): void {
    const response = error instanceof HttpErrorResponse ? error : undefined;
    const status = response?.status ?? 0;
    if (status === 401 || status === 403) {
      this.notice = { key: 'denominationCatalog.errors.activateForbidden', tone: 'error' };
    } else if (status === 404) {
      this.notice = { key: 'denominationCatalog.errors.notFound', params, tone: 'error' };
      this.load();
    } else if (status === 0 || status >= 500) {
      this.notice = { key: 'denominationCatalog.errors.activationUncertain', tone: 'error' };
      this.load();
    } else {
      const first = (response?.error?.errors ?? [])[0] as
        { userMessageGlobalisationCode?: string; defaultUserMessage?: string } | undefined;
      const code = (first?.userMessageGlobalisationCode ?? '').replace(DENOMINATION_VALIDATION_PREFIX, '');
      this.notice = {
        key: 'denominationCatalog.errors.activationFailed',
        params,
        detail: ACTIVATION_MESSAGES[code] ?? first?.defaultUserMessage ?? 'denominationCatalog.errors.generic',
        tone: 'error'
      };
    }
    this.cdr.markForCheck();
  }

  private loadErrorKey(error: unknown): string {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 401 || status === 403) {
      return 'denominationCatalog.errors.readForbidden';
    }
    if (status === 404 || status === 405 || status === 501) {
      return 'denominationCatalog.errors.unsupported';
    }
    return 'denominationCatalog.errors.load';
  }
}
