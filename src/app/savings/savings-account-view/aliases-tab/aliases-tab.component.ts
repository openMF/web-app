/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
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
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { Observable, Subject, catchError, filter, map, merge, of, switchMap, take, tap } from 'rxjs';

/** Custom Imports */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ALIAS_TYPES, AccountAlias, aliasTypeLabel } from 'app/savings/models/account-alias.model';
import { SavingsAliasesService } from 'app/savings/savings-aliases.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import { AddAliasDialogComponent, AddAliasDialogData, AddAliasDialogResult } from './add-alias-dialog.component';
import { hasAliasPermission } from './aliases.guard';

/** How a removal ended. All but the first two are shown as an error. */
type RemovalOutcome = 'removed' | 'queued' | 'checkFailed' | 'gone' | 'moved' | 'refused' | 'unknown';

/**
 * Aliases tab of a savings account: the phone number, email, IBAN and other identifiers that find the
 * account in an interbank transfer.
 */
@Component({
  selector: 'mifosx-aliases-tab',
  templateUrl: './aliases-tab.component.html',
  styleUrls: ['./aliases-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatProgressBar,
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
export class AliasesTabComponent {
  private route = inject(ActivatedRoute);
  private aliasesService = inject(SavingsAliasesService);
  private authentication = inject(AuthenticationService);
  private pendingApproval = inject(PendingApprovalService);
  private translateService = inject(TranslateService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);

  readonly canCreate = hasAliasPermission(this.authentication, 'CREATE_INTERID');
  readonly canDelete = hasAliasPermission(this.authentication, 'DELETE_INTERID');
  readonly typeLabel = aliasTypeLabel;
  readonly displayedColumns = [
    'type',
    'value',
    'subId',
    ...(this.canDelete ? ['actions'] : [])
  ];

  /** The server finds the account by this id, not by its number. */
  readonly externalId = signal<string | null>(null);
  readonly isActive = signal(false);
  readonly loading = signal(false);
  readonly removing = signal(false);
  /** Null until the list was read, so an error is not mistaken for an account without aliases. */
  readonly aliases = signal<AccountAlias[] | null>(null);
  readonly loadFailed = computed(() => !!this.externalId() && !this.loading() && !this.aliases());
  /** Why the last removal did not happen, as a translation key. */
  readonly removalError = signal<string | null>(null);

  private readonly reload$ = new Subject<void>();
  /** Goes up with each account shown, also when the user comes back to an earlier one. */
  private visit = 0;

  constructor() {
    // The tab is reused when the user goes to another account, so nothing of the previous one may stay.
    const account$ = this.route.parent.data.pipe(
      tap(({ savingsAccountData }) => {
        this.visit++;
        this.externalId.set(savingsAccountData.externalId || null);
        this.isActive.set(savingsAccountData.status?.active === true);
        this.aliases.set(null);
        this.removing.set(false);
        this.removalError.set(null);
      })
    );
    merge(account$, this.reload$)
      .pipe(
        // switchMap drops a late answer for the previous account.
        switchMap(() => this.loadAliases()),
        takeUntilDestroyed()
      )
      .subscribe((aliases) => {
        this.aliases.set(aliases);
        this.loading.set(false);
      });
  }

  retry(): void {
    this.reload$.next();
  }

  addAlias(): void {
    const externalId = this.externalId();
    const aliases = this.aliases();
    // An old list would refuse a type that was just removed.
    if (!externalId || !aliases || this.loading() || this.removing()) {
      return;
    }
    this.removalError.set(null);
    const visit = this.visit;
    this.dialog
      .open<AddAliasDialogComponent, AddAliasDialogData, AddAliasDialogResult>(AddAliasDialogComponent, {
        data: { externalId, usedTypes: aliases.map((alias) => alias.idType) },
        width: '480px',
        maxWidth: '95vw'
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result && !this.pendingApproval.handle(result.response)) {
          // Another account may have loaded behind the dialog, and the alias was not added to that one.
          this.confirm('savingsAliases.added', this.visit === visit ? '' : `${externalId}: `);
        }
        // Also after Cancel: a save without a clear answer may have linked the alias.
        this.reload$.next();
      });
  }

  removeAlias(alias: AccountAlias): void {
    const externalId = this.externalId();
    if (!externalId || this.removing()) {
      return;
    }
    this.removalError.set(null);
    const visit = this.visit;
    this.dialog
      .open(DeleteDialogComponent, { data: { deleteContext: this.describe(alias) } })
      .afterClosed()
      .pipe(
        // Another account may have loaded behind the dialog, so an old confirmation removes nothing.
        filter(
          (response: { delete?: boolean } | undefined) => !!response?.delete && !this.removing() && this.visit === visit
        ),
        tap(() => this.removing.set(true)),
        switchMap(() => this.removeIfOwned(externalId, alias)),
        // An answer for the previous account says nothing about the current one.
        filter(() => this.externalId() === externalId),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((outcome) => {
        // After a return to this account only the list is read again. Another removal may be running by now.
        if (this.visit !== visit) {
          this.reload$.next();
          return;
        }
        this.removing.set(false);
        if (outcome === 'removed') {
          this.confirm('savingsAliases.removed');
        } else if (outcome !== 'queued') {
          this.removalError.set(`savingsAliases.removal.${outcome}`);
        }
        this.reload$.next();
      });
  }

  /** Type and value of an alias, for the delete dialog and for the label of its button. */
  describe(alias: AccountAlias): string {
    const label = aliasTypeLabel(alias.idType);
    return [
      label ? this.translateService.instant(label) : alias.idType,
      this.display(alias.idValue),
      this.display(alias.subIdOrType)
    ]
      .filter(Boolean)
      .join(' ');
  }

  /** Hides all but the first character when the deployment hides client data. */
  display(value: string | null | undefined): string {
    return value && environment.complianceHideClientData
      ? value[0] + '*'.repeat(Math.max(value.length - 1, 1))
      : (value ?? '');
  }

  /**
   * The server removes an alias from any account that has it. The list may be old, and the alias may belong to
   * another account by now, so its owner is read again first.
   */
  private removeIfOwned(externalId: string, alias: AccountAlias): Observable<RemovalOutcome> {
    return this.aliasesService.findOwner(alias).pipe(
      map((owner): RemovalOutcome | null => (owner === externalId ? null : owner === null ? 'gone' : 'moved')),
      catchError(() => of<RemovalOutcome>('checkFailed')),
      switchMap((problem) => (problem ? of(problem) : this.sendRemoval(alias)))
    );
  }

  private sendRemoval(alias: AccountAlias): Observable<RemovalOutcome> {
    return this.aliasesService.removeAlias(alias).pipe(
      map((response): RemovalOutcome => (this.pendingApproval.handle(response) ? 'queued' : 'removed')),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 404) {
          return of<RemovalOutcome>('gone');
        }
        // Without an answer, or with a server error, the alias may be removed all the same.
        return of<RemovalOutcome>(error.status >= 400 && error.status < 500 ? 'refused' : 'unknown');
      })
    );
  }

  private loadAliases(): Observable<AccountAlias[] | null> {
    const externalId = this.externalId();
    if (!externalId) {
      this.loading.set(false);
      return of(null);
    }
    this.loading.set(true);
    return this.aliasesService.getAliases(externalId).pipe(
      map((aliases) => [...aliases].sort((a, b) => typeOrder(a) - typeOrder(b))),
      catchError(() => of(null))
    );
  }

  private confirm(key: string, prefix = ''): void {
    this.snackBar.open(
      prefix + this.translateService.instant(key),
      this.translateService.instant('labels.buttons.Close'),
      {
        duration: 4000
      }
    );
  }
}

/** The server lists the aliases in any order. Types this app does not know go last. */
function typeOrder({ idType }: AccountAlias): number {
  const index = (ALIAS_TYPES as readonly string[]).indexOf(idType);
  return index < 0 ? ALIAS_TYPES.length : index;
}
