/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ViewChild, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import {
  MatTableDataSource,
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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

/** Custom Services */
import { AccountTransfersService } from '../account-transfers.service';

/** Dialog Components */
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { SettingsService } from 'app/settings/settings.service';
import { MatTooltip } from '@angular/material/tooltip';
import { DateFormatPipe } from '../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Lists all the standing intructions of particular ID
 */
@Component({
  selector: 'mifosx-list-standing-instructions',
  templateUrl: './list-standing-instructions.component.html',
  styleUrls: ['./list-standing-instructions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatTooltip,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatPaginator,
    DateFormatPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ListStandingInstructionsComponent {
  private route = inject(ActivatedRoute);
  private accountTransfersService = inject(AccountTransfersService);
  private settingsService = inject(SettingsService);
  private dialog = inject(MatDialog);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Recurring Deposits Data */
  standingIntructionsTemplateData: any;
  /** Instructions Data */
  instructionsData: any[];
  /** Name form control. */
  transferType = new FormControl();
  /** ExternalId form control. */
  fromAccountId = new FormControl();
  /** Name form control. */
  clientNameControl = new FormControl();
  /** ExternalId form control. */
  fromClientId = new FormControl();
  /** Client Name */
  clientName: any;
  /** Transfer Type Options Data */
  transferTypeDatas: any;
  /** Account Type */
  accountType: any;
  /** Account Type ID */
  accountTypeId: string;
  /** Id */
  id: any;
  /** Is from Client? */
  isFromClient: Boolean;
  /** Data source for instructions table. */
  dataSource = new MatTableDataSource();
  /** Number of instructions Fineract has for the search, across all pages. */
  totalRecords = 0;
  /** Page shown in the paginator. */
  pageIndex = 0;
  /** Rows per page shown in the paginator. */
  pageSize = 10;
  /** Request for the page being loaded. Dropped when the user asks for another page first. */
  private instructionsRequest?: Subscription;
  /** Filters applied by the last Filter click. Every page uses them, also if the form was edited since. */
  private filters: { clientId?: any; clientName?: any; fromAccountId?: any; transferType?: any } = {};
  /** Page and filters of the rows on screen. A failed request goes back to them. */
  private loaded = { pageIndex: 0, pageSize: 10, filters: this.filters };
  /** Columns to be displayed in instructions table. */
  displayedColumns: string[] = [
    'client',
    'fromAccount',
    'beneficiary',
    'toAccount',
    'amount',
    'validity',
    'actions'
  ];

  /** Instruction Table Reference */
  @ViewChild('instructionsTable', { static: true }) instructionTableRef: MatTable<Element>;
  /** Paginator for centers table. */
  @ViewChild(MatPaginator, { static: true }) paginator: MatPaginator;

  /**
   * Retrieves Standing Instructions Data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   * @param {MatDialog} route Mat Dialog
   * @param {SettingsService} settingsService Settings Service
   * @param {AccountTransfersService} accountTransfersService Account Transfers Service
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { standingIntructionsTemplate: any }) => {
        this.standingIntructionsTemplateData = data.standingIntructionsTemplate;
        this.setParams();
        if (data.standingIntructionsTemplate.fromClient) {
          this.clientName = this.standingIntructionsTemplateData.fromClient.displayName;
          this.getStandingInstructions();
        }
        this.transferTypeDatas = this.standingIntructionsTemplateData.transferTypeOptions;
      });
  }

  setParams() {
    this.accountType = this.route.snapshot.queryParams['accountType'];
    switch (this.accountType) {
      case 'fromloans':
        this.accountTypeId = '1';
        break;
      case 'fromsavings':
        this.accountTypeId = '2';
        break;
      default:
        this.accountTypeId = '0';
    }
    this.isFromClient = this.route.parent.parent.snapshot.params['clientId'] ? true : false;
  }

  filterStandingInstructions() {
    this.filters = {
      clientId: this.fromClientId.value,
      clientName: this.clientNameControl.value,
      fromAccountId: this.fromAccountId.value,
      transferType: this.transferType.value
    };
    this.pageIndex = 0;
    this.getStandingInstructions();
  }

  /** Loads the page the user moved to in the paginator. */
  changePage(event: PageEvent) {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.getStandingInstructions();
  }

  /**
   * Retrieves standing instructions and initializes instructions table.
   */
  getStandingInstructions() {
    const dateFormat = this.settingsService.dateFormat;
    const locale = this.settingsService.language.code;
    const searchData = {
      clientId: this.standingIntructionsTemplateData.fromClient.id || this.filters.clientId,
      clientName: this.standingIntructionsTemplateData.fromClient.displayName || this.filters.clientName,
      locale,
      dateFormat,
      limit: this.pageSize,
      offset: this.pageIndex * this.pageSize,
      fromAccountType: this.accountTypeId,
      fromAccountId: this.filters.fromAccountId,
      transferType: this.filters.transferType
    };
    this.instructionsRequest?.unsubscribe();
    this.instructionsRequest = this.accountTransfersService.getStandingInstructions(searchData).subscribe({
      next: (response: any) => {
        this.instructionsData = response.pageItems;
        this.dataSource.data = this.instructionsData;
        this.totalRecords = response.totalFilteredRecords;
        this.loaded = { pageIndex: this.pageIndex, pageSize: this.pageSize, filters: this.filters };
        this.changeDetectorRef.markForCheck();
        this.instructionTableRef.renderRows();
      },
      // The table still shows the last page that loaded, so the paginator goes back to it.
      error: () => {
        this.pageIndex = this.loaded.pageIndex;
        this.pageSize = this.loaded.pageSize;
        this.filters = this.loaded.filters;
        this.changeDetectorRef.markForCheck();
      }
    });
  }

  /** Deletes selected Standing Instruction */
  deleteStandingInstruction(instructionId: any) {
    const deleteStandingInstructionDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `standing instruction id: ${instructionId}` }
    });
    deleteStandingInstructionDialogRef.afterClosed().subscribe((response: any) => {
      if (response.delete) {
        this.accountTransfersService
          .deleteStandingInstrucions(instructionId)
          .subscribe(() => this.getStandingInstructions());
      }
    });
  }
}
