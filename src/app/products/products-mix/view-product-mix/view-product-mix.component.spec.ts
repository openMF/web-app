/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ProductsService } from 'app/products/products.service';
import { ViewProductMixComponent } from './view-product-mix.component';

describe('ViewProductMixComponent', () => {
  let navigate: jest.Mock;
  let handle: jest.Mock;

  function confirmDelete(response: any) {
    navigate = jest.fn();
    handle = jest.fn((body: any) => body.rollbackTransaction === true);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ productMix: { productId: 5, productName: 'Mix' } }) } },
        { provide: Router, useValue: { navigate } },
        { provide: ProductsService, useValue: { deleteProductMix: () => of(response) } },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ delete: true }) }) } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: PendingApprovalService, useValue: { handle } }
      ]
    });
    TestBed.runInInjectionContext(() => new ViewProductMixComponent()).delete();
  }

  it('leaves the page after the product mix is deleted', () => {
    confirmDelete({ resourceId: 5 });

    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toEqual(['../']);
  });

  it('stays on the product mix when the delete waits for approval', () => {
    const held = { commandId: 9, rollbackTransaction: true };
    confirmDelete(held);

    expect(handle).toHaveBeenCalledWith(held);
    expect(navigate).not.toHaveBeenCalled();
  });
});
