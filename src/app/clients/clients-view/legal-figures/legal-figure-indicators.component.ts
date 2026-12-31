/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { DateFormatPipe } from 'app/pipes/date-format.pipe';
import { CodeOption, FigureDocument, PositionView } from './legal-figures.models';
import { documentPresentation, positionLabel, roleLabel, rolePosition } from './legal-figure-labels';

@Component({
  selector: 'mifosx-figure-roles',
  imports: [
    TranslatePipe,
    DecimalPipe
  ],
  template: `
    <ul class="role-chips" [attr.aria-label]="'labels.inputs.Roles' | translate">
      @for (role of chips(); track role.code) {
        <li class="role-chip" [attr.data-role]="role.code">
          {{ role.key ? (role.key | translate) : role.name }}
          @if (role.code === 'SHAREHOLDER' && percentage() != null) {
            <span>{{ percentage() | number: '1.0-2' }}%</span>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './legal-figures.shared.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureRolesComponent {
  roles = input.required<readonly string[]>();
  gender = input<CodeOption | null>();
  percentage = input<number | null>();
  position = input<PositionView | null>();
  readonly chips = computed(() =>
    this.roles().map((code) => {
      const position = rolePosition(code, this.position());
      const other = code === 'EXECUTIVE' && position?.code === 'OTHER' ? this.position()?.executivePositionOther : null;
      const key = position && positionLabel(position, this.gender());
      const name = other || (!key && position?.description);
      return { code, key: name ? '' : key || roleLabel(code, this.gender()), name };
    })
  );
}

@Component({
  selector: 'mifosx-figure-document',
  imports: [
    TranslatePipe,
    MatIcon,
    DateFormatPipe
  ],
  template: `
    <span class="document" [attr.data-tone]="view().tone">
      <mat-icon aria-hidden="true">{{ view().icon }}</mat-icon>
      @let status = view();
      @let idType = status.idType || ('labels.inputs.Identification' | translate);
      <span>{{
        status.key
          | translate
            : {
                idType,
                days: status.days,
                year: status.year,
                deed: status.deed,
                date: (status.date | dateFormat: 'd MMM yyyy')
              }
      }}</span>
    </span>
  `,
  styleUrl: './legal-figures.shared.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureDocumentComponent {
  document = input<FigureDocument | null>();
  readonly view = computed(() => documentPresentation(this.document()));
}
