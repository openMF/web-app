/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  viewChild,
  ElementRef
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { MatProgressBar } from '@angular/material/progress-bar';
import { _ as extract } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Subject, catchError, map, of, startWith, switchMap } from 'rxjs';
import { LegalFigureDocumentComponent, LegalFigureRolesComponent } from './legal-figure-indicators.component';
import { LegalFigureHistoryComponent } from './legal-figure-history.component';
import { LegalFigureRemovalComponent, RemovalAttempt } from './legal-figure-removal.component';
import {
  actorName,
  criterionLabel,
  figureReadError,
  initials,
  personTypeLabel,
  removalReasonLabel,
  rolePosition,
  positionLabel
} from './legal-figure-labels';
import { FigureDetail, Template } from './legal-figures.models';
import { LegalFiguresService } from './legal-figures.service';

export interface LegalFigureDrawerData {
  companyId: number;
  figureId: number;
  startRemoval: boolean;
  template: () => Template | undefined;
  previousAttempt?: RemovalAttempt;
  onAttemptChange?: (attempt?: RemovalAttempt) => void;
}

export type LegalFigureDrawerResult = 'committed' | 'pending' | 'edit';

interface DetailState {
  value?: FigureDetail;
  error?: string;
}

@Component({
  selector: 'mifosx-figure-detail-drawer',
  host: { '(keydown.escape)': 'onEscape($event)' },
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    MatDialogContent,
    MatIcon,
    MatIconButton,
    MatExpansionModule,
    MatProgressBar,
    LegalFigureDocumentComponent,
    LegalFigureRolesComponent,
    LegalFigureHistoryComponent,
    LegalFigureRemovalComponent
  ],
  templateUrl: './legal-figure-detail-drawer.component.html',
  styleUrls: [
    './legal-figures.shared.scss',
    './legal-figure-detail-drawer.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureDetailDrawerComponent {
  readonly data = inject<LegalFigureDrawerData>(MAT_DIALOG_DATA);
  private readonly api = inject(LegalFiguresService);
  private readonly dialogRef =
    inject<MatDialogRef<LegalFigureDetailDrawerComponent, LegalFigureDrawerResult>>(MatDialogRef);
  private readonly removalPanel = viewChild('removalPanel', { read: ElementRef<HTMLElement> });
  private readonly removeButton = viewChild('removeButton', { read: ElementRef<HTMLElement> });
  private readonly reload = new Subject<void>();
  readonly attempt = signal<RemovalAttempt | undefined>(this.data.previousAttempt);
  readonly removalOpen = signal(this.data.startRemoval || !!this.data.previousAttempt);
  readonly removalBusy = signal(false);
  readonly reasonLabel = removalReasonLabel;
  readonly initials = initials;
  readonly personTypeLabel = personTypeLabel;
  readonly criterionLabel = criterionLabel;
  readonly actorName = actorName;

  readonly detail = toSignal(
    this.reload.pipe(
      startWith(undefined),
      switchMap(() =>
        this.api.detail(this.data.companyId, this.data.figureId).pipe(
          map((value): DetailState => ({ value })),
          catchError((error) => of<DetailState>({ error: figureReadError(error) })),
          startWith<DetailState>({})
        )
      )
    ),
    { initialValue: {} as DetailState }
  );

  readonly canRemove = computed(
    () => this.data.template()?.permissions.canRemove === true && this.detail().value?.status === 'ACTIVE'
  );

  readonly canEdit = computed(
    () => this.data.template()?.permissions.canUpdate === true && this.detail().value?.status === 'ACTIVE'
  );

  constructor() {
    effect(() => {
      const panel = this.removalPanel();
      if (panel) requestAnimationFrame(() => panel.nativeElement.focus());
    });
  }

  reloadDetail() {
    this.reload.next();
  }

  openRemoval() {
    this.removalOpen.set(true);
  }

  cancelRemoval() {
    this.removalOpen.set(false);
    requestAnimationFrame(() => this.removeButton()?.nativeElement.focus());
  }

  setRemovalBusy(busy: boolean) {
    this.removalBusy.set(busy);
    this.dialogRef.disableClose = busy;
  }

  setAttempt(attempt?: RemovalAttempt) {
    this.attempt.set(attempt);
    this.data.onAttemptChange?.(attempt);
  }

  onEscape(event: KeyboardEvent) {
    const target = event.target;
    if (
      event.defaultPrevented ||
      (target instanceof HTMLElement && target.closest('mat-select[aria-expanded="true"]'))
    ) {
      return;
    }
    // A paginator tooltip can occupy the top CDK overlay while focus remains in this drawer.
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  close(result?: LegalFigureDrawerResult) {
    if (!this.removalBusy()) this.dialogRef.close(result);
  }

  historySummaryLabel(changeCount: number) {
    return changeCount ? extract('labels.legalFigures.changes') : extract('labels.legalFigures.noChanges');
  }

  position(figure: FigureDetail, role: string) {
    return rolePosition(role, figure.position);
  }

  positionName(figure: FigureDetail, role: string) {
    const position = this.position(figure, role);
    return position ? positionLabel(position, figure.identity.gender) : '';
  }
}
