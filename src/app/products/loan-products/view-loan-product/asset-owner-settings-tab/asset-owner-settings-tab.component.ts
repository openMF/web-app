/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { EMPTY, Observable, forkJoin } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import {
  AssetOwnerAttribute,
  AssetOwnerAttributeOption,
  SETTLEMENT_MODEL_ATTRIBUTE
} from 'app/loans/models/external-asset-owner.model';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from '../../../../../environments/environment';

/** Values of a multi value setting are sent and returned as one comma separated text. */
const SEPARATOR = ',';

/** One setting as shown on the page. */
export interface AssetOwnerSetting {
  key: string;
  multiValue: boolean;
  options: { value: string; label: string }[];
  /** The saved setting, or null while the product uses the Fineract default. */
  saved: AssetOwnerAttribute | null;
  control: FormControl<string | string[] | null>;
}

/**
 * Settings that decide how loans of the product are sold to external asset owners.
 *
 * The settings and their values come from Fineract, so a setting that a newer Fineract adds
 * is listed without a change here.
 */
@Component({
  selector: 'mifosx-asset-owner-settings-tab',
  templateUrl: './asset-owner-settings-tab.component.html',
  styleUrls: ['./asset-owner-settings-tab.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AssetOwnerSettingsTabComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private dialog = inject(MatDialog);
  private translateService = inject(TranslateService);
  private authenticationService = inject(AuthenticationService);
  private pendingApproval = inject(PendingApprovalService);
  private externalAssetOwnerService = inject(ExternalAssetOwnerService);

  readonly permissions = {
    create: 'CREATE_EXTERNAL_ASSET_OWNER_LOAN_PRODUCT_ATTRIBUTE',
    update: 'UPDATE_EXTERNAL_ASSET_OWNER_LOAN_PRODUCT_ATTRIBUTE',
    delete: 'DELETE_EXTERNAL_ASSET_OWNER_LOAN_PRODUCT_ATTRIBUTE'
  };

  readonly settings = signal<AssetOwnerSetting[]>([]);
  readonly state = signal<'loading' | 'ready' | 'unavailable'>('loading');
  /** True while a setting is being saved or removed. */
  readonly isSaving = signal(false);

  private productId: string;

  ngOnInit(): void {
    this.productId =
      this.route.snapshot.paramMap.get('productId') ?? this.route.parent.snapshot.paramMap.get('productId');
    forkJoin({
      options: this.externalAssetOwnerService.retrieveLoanProductAttributeOptions(),
      saved: this.externalAssetOwnerService.retrieveLoanProductAttributes(this.productId)
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ options, saved }) => {
          // The settlement model decides how loans are sold, so it comes first.
          const ordered = [...options].sort(
            (a, b) =>
              Number(b.attributeKey === SETTLEMENT_MODEL_ATTRIBUTE) -
              Number(a.attributeKey === SETTLEMENT_MODEL_ATTRIBUTE)
          );
          this.settings.set(ordered.map((option) => this.toSetting(option, saved)));
          this.state.set('ready');
        },
        // Fineract versions without these settings answer with an error.
        error: () => this.state.set('unavailable')
      });
  }

  settingLabel(key: string): string {
    return this.labelOf('assetOwner.settings', key);
  }

  /** Explains the setting, or null for one this version does not know. */
  settingHint(key: string): string | null {
    const translationKey = `assetOwner.settingHints.${key}`;
    const hint = this.translateService.instant(translationKey);
    return hint === translationKey ? null : hint;
  }

  save(setting: AssetOwnerSetting): void {
    if (setting.control.invalid || this.isSaving()) {
      return;
    }
    const { value } = setting.control;
    const attribute: AssetOwnerAttribute = {
      attributeKey: setting.key,
      attributeValue: Array.isArray(value) ? value.join(SEPARATOR) : value
    };
    this.send(
      setting,
      setting.saved
        ? this.externalAssetOwnerService.updateLoanProductAttribute(
            this.productId,
            setting.saved.attributeId,
            attribute
          )
        : this.externalAssetOwnerService.createLoanProductAttribute(this.productId, attribute)
    );
  }

  remove(setting: AssetOwnerSetting): void {
    this.dialog
      .open(DeleteDialogComponent, { data: { deleteContext: this.settingLabel(setting.key) } })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: { delete?: boolean } | undefined) => {
        if (response?.delete) {
          this.send(
            setting,
            this.externalAssetOwnerService.deleteLoanProductAttribute(this.productId, setting.saved.attributeId)
          );
        }
      });
  }

  /**
   * Sends a change and shows what Fineract saved. The setting stays locked until then, so it is
   * not sent twice and a choice made meanwhile is not lost. The other settings can still be edited.
   */
  private send(setting: AssetOwnerSetting, request: Observable<unknown>): void {
    const wasEnabled = setting.control.enabled;
    this.isSaving.set(true);
    setting.control.disable();
    request
      .pipe(
        switchMap((response) => {
          this.pendingApproval.handle(response);
          return this.externalAssetOwnerService.retrieveLoanProductAttributes(this.productId).pipe(
            catchError(() => {
              this.state.set('unavailable');
              return EMPTY;
            })
          );
        }),
        finalize(() => {
          this.isSaving.set(false);
          if (wasEnabled) {
            setting.control.enable();
          }
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((saved) => this.showSaved(setting, saved));
  }

  /** Shows the saved value of one setting and keeps unsaved choices in the others. */
  private showSaved(setting: AssetOwnerSetting, saved: AssetOwnerAttribute[]): void {
    this.settings.update((settings) =>
      settings.map((item) =>
        item.key === setting.key
          ? this.toSetting(
              {
                attributeKey: item.key,
                attributeValues: item.options.map((option) => option.value),
                multiValue: item.multiValue
              },
              saved
            )
          : item
      )
    );
  }

  private toSetting(option: AssetOwnerAttributeOption, attributes: AssetOwnerAttribute[]): AssetOwnerSetting {
    const saved = attributes.find((attribute) => attribute.attributeKey === option.attributeKey) ?? null;
    const multiValue = option.multiValue === true;
    const value = multiValue
      ? (saved?.attributeValue.split(SEPARATOR).map((item) => item.trim()) ?? [])
      : (saved?.attributeValue ?? null);
    const control = new FormControl<string | string[] | null>(value, Validators.required);
    if (!this.isPermitted(saved ? this.permissions.update : this.permissions.create)) {
      control.disable();
    }
    return {
      key: option.attributeKey,
      multiValue,
      options: option.attributeValues.map((item) => ({ value: item, label: this.labelOf('assetOwner.values', item) })),
      saved,
      control
    };
  }

  /** Mirrors the permission directive, which can hide a field but not make it read only. */
  private isPermitted(permission: string): boolean {
    const granted: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return !environment.productionModeEnableRBAC || granted.includes('ALL_FUNCTIONS') || granted.includes(permission);
  }

  /** Translated name of a Fineract code, or the code in plain words when there is no translation. */
  private labelOf(prefix: string, code: string): string {
    const words = code
      .toLowerCase()
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
    const key = [
      `${prefix}.${code}`,
      `labels.catalogs.${words}`
    ].find((candidate) => this.translateService.instant(candidate) !== candidate);
    return key ? this.translateService.instant(key) : words;
  }
}
