/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLinkActive, RouterLink, RouterOutlet } from '@angular/router';
import { MatTabNav, MatTabLink, MatTabNavPanel } from '@angular/material/tabs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProductBaseComponent } from '../common/loan-product-base.component';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import {
  CREDIT_POLICY_PERMISSIONS,
  creditPolicyPermission
} from '../credit-product-policy/credit-product-policy.model';

@Component({
  selector: 'mifosx-view-loan-product',
  templateUrl: './view-loan-product.component.html',
  styleUrls: ['./view-loan-product.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTabNav,
    MatTabLink,
    RouterLinkActive,
    MatTabNavPanel,
    RouterOutlet
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewLoanProductComponent extends LoanProductBaseComponent {
  private route = inject(ActivatedRoute);
  private authenticationService = inject(AuthenticationService);

  loanProductDatatables: any = [];

  /** Unified credit configuration applies to term loan products only; the plugin authorizes every request. */
  get canReadCreditPolicy(): boolean {
    return (
      this.loanProductService.isLoanProduct &&
      creditPolicyPermission(this.authenticationService.getCredentials()?.permissions, CREDIT_POLICY_PERMISSIONS.read)
    );
  }

  constructor() {
    super();
    this.loanProductService.initialize(this.route.snapshot.queryParamMap.get('productType'));

    this.route.data.subscribe((data: { loanProductDatatables: any }) => {
      this.loanProductDatatables = data.loanProductDatatables;
    });
  }
}
