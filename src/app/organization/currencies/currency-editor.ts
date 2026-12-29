/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { Subscription } from 'rxjs';
import { finalize, take } from 'rxjs/operators';

/** Custom Services */
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from '../../../environments/environment';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../organization.service';
import { CurrencyUsageService, CurrencyUsageSnapshot } from './currency-usage.service';

/** Custom Imports */
import {
  CurrencyUsage,
  FormattedAmount,
  OrganizationCurrency,
  applySelection,
  codesWithAdded,
  codesWithRemoved,
  currencySymbol,
  formatAmount,
  localizedCurrencyName,
  usageOf
} from './currency-presentation';
import {
  RemoveCurrencyDialogComponent,
  RemoveCurrencyDialogData
} from './remove-currency-dialog/remove-currency-dialog.component';

/** The currencies the route resolver gives: the organization's own, and every one it may add. */
export interface CurrenciesData {
  selectedCurrencyOptions: OrganizationCurrency[];
  currencyOptions: OrganizationCurrency[];
}

/**
 * Every currency the organization may use. The server leaves the organization's own currencies out of
 * `currencyOptions`, so they are added back, once each.
 */
export function catalogOf(data: CurrenciesData): OrganizationCurrency[] {
  const byCode = new Map<string, OrganizationCurrency>();
  for (const currency of [
    ...data.currencyOptions,
    ...data.selectedCurrencyOptions
  ]) {
    if (!byCode.has(currency.code)) {
      byCode.set(currency.code, currency);
    }
  }
  return [...byCode.values()];
}

/** The last change saved, which the page offers to undo. */
export interface CurrencyChange {
  type: 'ADDED' | 'REMOVED';
  currency: OrganizationCurrency;
  /** The codes the organization had before the change. */
  previousCodes: string[];
}

/**
 * Adds and removes the organization's currencies for one page, and knows what uses each of them.
 *
 * Each change is saved at once and can be undone right after. The list is changed in place, because the
 * overview and the catalog share the one array that the route resolver gave.
 */
@Injectable()
export class CurrencyEditor {
  private organizationService = inject(OrganizationService);
  private usageService = inject(CurrencyUsageService);
  private pendingApproval = inject(PendingApprovalService);
  private alertService = inject(AlertService);
  private translateService = inject(TranslateService);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private authenticationService = inject(AuthenticationService);

  private data: CurrenciesData = { selectedCurrencyOptions: [], currencyOptions: [] };
  private usageSubscription?: Subscription;
  /** Read by `locale()`, so names and amounts follow a change of language. */
  private readonly language = toSignal(this.translateService.onLangChange);

  /** The organization's currencies, in the order the server keeps them. */
  readonly selected = signal<OrganizationCurrency[]>([]);
  /** Every currency the organization may use. */
  readonly catalog = signal<OrganizationCurrency[]>([]);
  /** Whether a change is being saved. */
  readonly submitting = signal(false);
  /** The last change saved, until it is undone, dismissed, or another one replaces it. */
  readonly lastChange = signal<CurrencyChange | null>(null);
  /** What uses each currency, once read. */
  readonly usage = signal<CurrencyUsageSnapshot | null>(null);
  readonly usageLoading = signal(false);
  /** Whether every list was read, so a currency that nothing was found for is known to be unused. */
  readonly usageComplete = computed(() => this.usage()?.failedKinds.length === 0);

  /** Whether the user may change the organization's currencies, as the permission directive decides it. */
  readonly canEdit: boolean = this.hasUpdatePermission();

  /** The codes of the organization's currencies, for quick lookups. */
  readonly selectedCodes = computed(() => new Set(this.selected().map((currency) => currency.code)));

  /** Takes the currencies from the route. */
  attach(data: CurrenciesData | null | undefined): void {
    this.data = {
      selectedCurrencyOptions: data?.selectedCurrencyOptions ?? [],
      currencyOptions: data?.currencyOptions ?? []
    };
    // The next page starts from the same route data, so a currency removed here has to stay in its options.
    this.data.currencyOptions = catalogOf(this.data);
    if (data) {
      data.selectedCurrencyOptions = this.data.selectedCurrencyOptions;
      data.currencyOptions = this.data.currencyOptions;
    }
    this.selected.set([...this.data.selectedCurrencyOptions]);
    this.catalog.set(this.data.currencyOptions);
  }

  /** Reads what uses each currency; the bars and counts fill in when it arrives. */
  loadUsage(): void {
    this.usageSubscription?.unsubscribe();
    this.usageLoading.set(true);
    this.usageSubscription = this.usageService
      .load()
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.usageLoading.set(false))
      )
      .subscribe((snapshot) => this.usage.set(snapshot));
  }

  /** The language the page is shown in, for names and numbers. */
  locale(): string {
    this.language();
    return this.translateService.currentLang || this.translateService.getDefaultLang?.() || 'en-US';
  }

  usageOf(code: string): CurrencyUsage {
    return usageOf(this.usage()?.index, code);
  }

  /** Whether nothing was found for a currency, but some lists are missing, so it may still be used. */
  isUsageUnknown(total: number): boolean {
    return !!this.usage() && !this.usageComplete() && !total;
  }

  /** A count of what uses currencies, marked with a "+" while some lists are missing, as it may be higher. */
  usageCount(total: number): string {
    return this.usageComplete() ? `${total}` : `${total}+`;
  }

  nameOf(currency: OrganizationCurrency): string {
    return localizedCurrencyName(currency, this.locale());
  }

  symbolOf(currency: OrganizationCurrency): string {
    return currencySymbol(currency, this.locale());
  }

  format(amount: number, currency: OrganizationCurrency): FormattedAmount {
    return formatAmount(amount, currency, this.locale());
  }

  isSelected(code: string): boolean {
    return this.selectedCodes().has(code);
  }

  /**
   * Adds a currency to the organization's list.
   * @param onAdded Called once the server has added it, not when the change waits for a checker.
   */
  add(currency: OrganizationCurrency, onAdded?: () => void): void {
    if (this.submitting() || !this.canEdit) {
      return;
    }
    const codes = codesWithAdded(this.data.selectedCurrencyOptions, currency.code);
    if (!codes) {
      this.alertService.alert({
        type: 'error',
        message: this.translateService.instant('labels.text.This currency has already been added')
      });
      return;
    }
    this.save(codes, { type: 'ADDED', currency, previousCodes: this.codes() }, onAdded);
  }

  /**
   * Asks, showing what still uses the currency, and removes it from the organization's list.
   * The dialog follows the usage, which may still be loading when it opens.
   */
  remove(currency: OrganizationCurrency): void {
    if (this.submitting() || !this.canEdit || !this.isSelected(currency.code)) {
      return;
    }
    const data: RemoveCurrencyDialogData = {
      currency,
      name: this.nameOf(currency),
      symbol: this.symbolOf(currency),
      usage: computed(() => this.usageOf(currency.code)),
      failedKinds: computed(() => this.usage()?.failedKinds ?? []),
      loading: computed(() => !this.usage())
    };
    this.dialog
      .open(RemoveCurrencyDialogComponent, { data, autoFocus: 'dialog' })
      .afterClosed()
      .pipe(take(1))
      .subscribe((response?: { remove?: boolean }) => {
        if (!response?.remove || this.submitting()) {
          return;
        }
        const codes = codesWithRemoved(this.data.selectedCurrencyOptions, currency.code);
        if (codes) {
          this.save(codes, { type: 'REMOVED', currency, previousCodes: this.codes() });
        }
      });
  }

  /** Puts back the list the organization had before the last change. */
  undo(): void {
    const change = this.lastChange();
    if (!change || this.submitting()) {
      return;
    }
    this.save(change.previousCodes, null);
  }

  /** Stops offering to undo the last change. */
  dismissChange(): void {
    this.lastChange.set(null);
  }

  private hasUpdatePermission(): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes('UPDATE_CURRENCY');
  }

  private codes(): string[] {
    return this.data.selectedCurrencyOptions.map((currency) => currency.code);
  }

  private save(codes: string[], change: CurrencyChange | null, onSaved?: () => void): void {
    this.submitting.set(true);
    this.organizationService
      .updateCurrencies(codes)
      .pipe(
        take(1),
        finalize(() => this.submitting.set(false))
      )
      .subscribe({
        next: (response: unknown) => {
          if (this.pendingApproval.handle(response)) {
            // Nothing changed yet: a checker has to approve it first, and it cannot be undone from here.
            this.lastChange.set(null);
            return;
          }
          applySelection(this.data.selectedCurrencyOptions, codes, this.catalog());
          this.selected.set([...this.data.selectedCurrencyOptions]);
          this.lastChange.set(change);
          onSaved?.();
        },
        // The error interceptor tells the user; the list stays as the server has it.
        error: () => undefined
      });
  }
}
