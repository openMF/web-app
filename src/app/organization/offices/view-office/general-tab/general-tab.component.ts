/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { reasonLabel } from '../../branch';
import { ChangeDetectionStrategy, Component, inject, DestroyRef, ChangeDetectorRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ExternalIdentifierComponent } from '../../../../shared/external-identifier/external-identifier.component';
import { DateFormatPipe } from '../../../../pipes/date-format.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

import { ViewOfficeComponent } from '../view-office.component';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { BranchDialogComponent } from '../branch-dialog.component';
import { AddressTabComponent } from '../address-tab/address-tab.component';
import { SchedulesTabComponent } from '../schedules-tab/schedules-tab.component';
import { ServicesTabComponent } from '../services-tab/services-tab.component';

/**
 * Office View General Tab
 */
@Component({
  selector: 'mifosx-general-tab',
  templateUrl: './general-tab.component.html',
  styleUrls: ['./general-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatChipsModule,
    ExternalIdentifierComponent,
    DateFormatPipe,
    AddressTabComponent,
    ServicesTabComponent,
    SchedulesTabComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GeneralTabComponent {
  readonly reasonLabel = reasonLabel;
  private changeDetectorRef = inject(ChangeDetectorRef);
  view = inject(ViewOfficeComponent);
  private dialog = inject(MatDialog);
  changeStatus() {
    const data = this.view.profile();
    if (!data || (!this.officeData.parentId && data.status === 'ACTIVE')) return;
    this.dialog
      .open(BranchDialogComponent, { data })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((saved) => {
        if (saved) this.view.refreshProfile();
      });
  }
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);

  /** Office data */
  officeData: any;

  constructor() {
    this.route.parent.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { office: any }) => {
      this.officeData = data.office;
      this.changeDetectorRef.markForCheck();
    });
  }
}
