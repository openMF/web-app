/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatProgressBar } from '@angular/material/progress-bar';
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
  MatRow,
  MatNoDataRow
} from '@angular/material/table';
import { ActivatedRoute } from '@angular/router';

/** rxjs Imports */
import { Subject, catchError, merge, of, switchMap, tap } from 'rxjs';

/** Custom Imports */
import { ClientsService } from 'app/clients/clients.service';
import { GuaranteedLoan } from 'app/clients/models/guaranteed-loan.model';
import { maskClientName } from 'app/home/dashboard/onboarding-board/onboarding-pipeline.model';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';

/**
 * Guarantees tab of a client: the loans of other borrowers that the client guarantees with savings.
 */
@Component({
  selector: 'mifosx-guarantees-tab',
  templateUrl: './guarantees-tab.component.html',
  styleUrls: ['./guarantees-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatProgressBar,
    FormatNumberPipe,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatNoDataRow
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GuaranteesTabComponent {
  private route = inject(ActivatedRoute);
  private clientsService = inject(ClientsService);

  readonly displayedColumns = [
    'loan',
    'borrower',
    'status',
    'currency',
    'loanAmount',
    'guaranteeAmount',
    'amountReleased',
    'amountTransferred'
  ];

  readonly loading = signal(true);
  /** Null when the last request failed, so an error is not mistaken for a client without guarantees. */
  readonly guarantees = signal<GuaranteedLoan[] | null>(null);
  readonly loadFailed = computed(() => !this.loading() && !this.guarantees());

  private clientId: string;
  private readonly reload$ = new Subject<void>();

  constructor() {
    // The tab is reused when the user goes to another client.
    const client$ = this.route.parent.paramMap.pipe(
      tap((params) => {
        this.clientId = params.get('clientId');
        this.guarantees.set(null);
      })
    );
    merge(client$, this.reload$)
      .pipe(
        tap(() => this.loading.set(true)),
        switchMap(() => this.clientsService.getGuaranteedLoans(this.clientId).pipe(catchError(() => of(null)))),
        takeUntilDestroyed()
      )
      .subscribe((guarantees) => {
        this.guarantees.set(guarantees);
        this.loading.set(false);
      });
  }

  /** Hides the name of the borrower when the deployment hides client data. */
  borrowerName(name?: string): string | undefined {
    return name && environment.complianceHideClientData ? maskClientName(name) : name;
  }

  retry(): void {
    this.reload$.next();
  }
}
