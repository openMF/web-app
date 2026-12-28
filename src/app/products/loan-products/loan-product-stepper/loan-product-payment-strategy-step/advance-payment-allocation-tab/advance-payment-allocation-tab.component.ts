/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkDragDrop, moveItemInArray, CdkDropList, CdkDrag } from '@angular/cdk/drag-drop';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  ViewChild,
  inject
} from '@angular/core';
import { UntypedFormControl, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow
} from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import {
  AdvancedCreditAllocation,
  AdvancedPaymentAllocation,
  AdvancedPaymentStrategy,
  CreditAllocationOrder,
  FutureInstallmentAllocationRule,
  PaymentAllocationOrder,
  PaymentAllocationTransactionType
} from '../payment-allocation-model';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';

@Component({
  selector: 'mifosx-advance-payment-allocation-tab',
  templateUrl: './advance-payment-allocation-tab.component.html',
  styleUrls: ['./advance-payment-allocation-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatTable,
    CdkDropList,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    CdkDrag
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdvancePaymentAllocationTabComponent implements OnInit {
  private dialog = inject(MatDialog);
  private advancedPaymentStrategy = inject(AdvancedPaymentStrategy);
  private translateService = inject(TranslateService);
  protected loanProductService = inject(LoanProductService);

  @Input() advancedPaymentAllocation: AdvancedPaymentAllocation;
  @Input() advancedCreditAllocation: AdvancedCreditAllocation;

  @Output() allocationChanged = new EventEmitter<boolean>();
  @Output() transactionTypeRemoved = new EventEmitter<PaymentAllocationTransactionType>();

  paymentAllocationsData: PaymentAllocationOrder[] | null = null;
  creditAllocationsData: CreditAllocationOrder[] | null = null;

  /** Columns to be displayed in the table. */
  displayedColumns: string[] = [
    'actions',
    'order',
    'allocationRule'
  ];

  futureInstallmentAllocationRule = new UntypedFormControl('', Validators.required);

  creditAllocationStrategy = new UntypedFormControl('', Validators.required);

  @ViewChild('table') table: MatTable<any>;

  ngOnInit(): void {
    if (this.advancedCreditAllocation) {
      this.creditAllocationsData = this.advancedCreditAllocation?.creditAllocationOrder;
      this.creditAllocationStrategy.patchValue(this.advancedCreditAllocation.creditAllocationStrategy);
    }

    if (this.advancedPaymentAllocation) {
      this.paymentAllocationsData = this.advancedPaymentAllocation?.paymentAllocationOrder;

      if (this.advancedPaymentAllocation.futureInstallmentAllocationRule) {
        this.futureInstallmentAllocationRule.patchValue(
          this.advancedPaymentAllocation.futureInstallmentAllocationRule.code
        );
      }
      this.futureInstallmentAllocationRule.valueChanges.subscribe((value: any) => {
        this.advancedPaymentAllocation.futureInstallmentAllocationRules.forEach(
          (item: FutureInstallmentAllocationRule) => {
            if (value === item.code) {
              this.advancedPaymentAllocation.futureInstallmentAllocationRule = item;
              this.allocationChanged.emit(true);
            }
          }
        );
      });
    }
  }

  dropTable(event: CdkDragDrop<any[]>, credit: boolean) {
    if (!credit) {
      const prevIndex = this.paymentAllocationsData.findIndex((d: any) => d === event.item.data);
      moveItemInArray(this.paymentAllocationsData, prevIndex, event.currentIndex);
      this.paymentAllocationsData = [...this.paymentAllocationsData];
      this.advancedPaymentAllocation.paymentAllocationOrder = this.paymentAllocationsData;
      this.table.renderRows();
      this.allocationChanged.emit(true);
    } else {
      const prevIndex = this.creditAllocationsData.findIndex((d: any) => d === event.item.data);
      moveItemInArray(this.creditAllocationsData, prevIndex, event.currentIndex);
      this.creditAllocationsData = [...this.creditAllocationsData];
      this.advancedCreditAllocation.creditAllocationOrder = this.creditAllocationsData;
      this.table.renderRows();
      this.allocationChanged.emit(true);
    }
  }

  creditAllocationStrategyChanged(value: string): void {
    this.advancedCreditAllocation.creditAllocationStrategy = value;
    this.allocationChanged.emit(true);
  }

  /** The strategy selector is only offered when the backend publishes the strategy options. */
  hasCreditAllocationStrategyOptions(): boolean {
    return this.advancedCreditAllocation?.creditAllocationStrategyOptions?.length > 0;
  }

  isPrincipalOnly(): boolean {
    return this.advancedPaymentStrategy.isPrincipalOnly(this.advancedCreditAllocation);
  }

  isDefault(): boolean {
    if (this.advancedPaymentAllocation && this.advancedPaymentAllocation.transaction) {
      return this.advancedPaymentStrategy.isDefault(this.advancedPaymentAllocation.transaction);
    }
    return false;
  }

  removeTransaction(): void {
    let transaction: PaymentAllocationTransactionType = null;
    if (this.advancedPaymentAllocation && this.advancedPaymentAllocation.transaction) {
      transaction = this.advancedPaymentAllocation.transaction;
    } else if (this.advancedCreditAllocation && this.advancedCreditAllocation.transaction) {
      transaction = this.advancedCreditAllocation.transaction;
      transaction.credit = true;
    }
    const dialogRef = this.dialog.open(DeleteDialogComponent, {
      data: {
        deleteContext:
          this.translateService.instant('labels.dialogContext.the Transaction Type') + ' ' + transaction.value
      }
    });
    dialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.transactionTypeRemoved.emit(transaction);
      }
    });
  }
}
