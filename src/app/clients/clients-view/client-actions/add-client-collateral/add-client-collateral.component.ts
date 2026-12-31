/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { EMPTY, catchError, switchMap, tap } from 'rxjs';

/**
 * Custom Services
 */
import { ClientsService } from 'app/clients/clients.service';
import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { ClientActionNotifierService } from '../client-action-notifier.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-add-client-collateral',
  templateUrl: './add-client-collateral.component.html',
  styleUrls: ['./add-client-collateral.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AddClientCollateralComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly productsService = inject(ProductsService);
  private readonly clientsService = inject(ClientsService);
  private readonly settingsService = inject(SettingsService);
  private readonly notifier = inject(ClientActionNotifierService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Client Collateral Form */
  clientCollateralForm: FormGroup;
  /** Client Collateral Options */
  clientCollateralOptions: any;
  /** Client Id */
  clientId: any;
  /** Collateral Details, not set until the selected collateral is loaded */
  collateralDetails: any;
  /** True from Submit until the request fails, so a second click does not add the collateral again. */
  isSubmitting = false;

  /**
   * Retirives Collateral Form from `resolve`
   * @param {FormBuilder} formBuilder Form bUilder.
   * @param {ActivatedRoute} route Activated Route.
   * @param {ProductsService} productsService Products Service
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { clientActionData: any }) => {
      this.clientCollateralOptions = data.clientActionData;
    });
    this.clientId = this.route.parent.snapshot.params['clientId'];
  }

  ngOnInit(): void {
    this.createClientCollateralForm();
    this.buildDependencies();
  }

  /**
   * Subscribe to Form controls value changes
   */
  buildDependencies() {
    this.clientCollateralForm.controls.collateralId.valueChanges
      .pipe(
        // Hides the details of the previous collateral, and disables Submit until the new ones are loaded.
        tap(() => (this.collateralDetails = null)),
        // A late answer for the previous collateral must not replace the details of this one.
        switchMap((collateralId) => this.productsService.getCollateral(collateralId).pipe(catchError(() => EMPTY))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((data: any) => {
        this.collateralDetails = data;
        this.clientCollateralForm.patchValue({
          name: data.name,
          quality: data.quality,
          unitType: data.unitType,
          basePrice: data.basePrice,
          pctToBase: data.pctToBase
        });
        if (this.clientCollateralForm.controls.quantity.value) {
          this.updateTotals();
        }
        this.cdr.markForCheck();
      });

    this.clientCollateralForm.controls.quantity.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.updateTotals());
  }

  /**
   * Calculates the totals for the selected collateral and the quantity.
   */
  private updateTotals() {
    if (!this.collateralDetails) {
      return;
    }
    const quantity = this.clientCollateralForm.controls.quantity.value;
    this.clientCollateralForm.patchValue({
      totalValue: this.collateralDetails.basePrice * quantity,
      totalCollateralValue: (this.collateralDetails.basePrice * this.collateralDetails.pctToBase * quantity) / 100
    });
  }

  /**
   * Creates the Clients Collaterals Form
   */
  createClientCollateralForm() {
    this.clientCollateralForm = this.formBuilder.group({
      collateralId: [
        '',
        Validators.required
      ],
      quantity: [
        '',
        Validators.required
      ],
      name: [{ value: '', disabled: true }],
      quality: [{ value: '', disabled: true }],
      unitType: [{ value: '', disabled: true }],
      basePrice: [{ value: '', disabled: true }],
      pctToBase: [{ value: '', disabled: true }],
      totalValue: [{ value: '', disabled: true }],
      totalCollateralValue: [{ value: '', disabled: true }]
    });
  }

  /**
   * Submits Client Collateral
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }
    const collateralId = this.clientCollateralForm.value.collateralId;
    const quantity = this.clientCollateralForm.value.quantity;
    const locale = this.settingsService.language.code;
    const clientCollateral = {
      collateralId,
      quantity,
      locale
    };
    this.isSubmitting = true;
    this.clientsService.createClientCollateral(this.clientId, clientCollateral).subscribe({
      next: (response) =>
        this.notifier.notifyAndNavigate('clients.actions.addCollateral.success', this.route, response),
      error: () => {
        this.isSubmitting = false;
        this.cdr.markForCheck();
        this.notifier.notify('clients.actions.addCollateral.failure');
      }
    });
  }
}
