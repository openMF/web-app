/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faClockRotateLeft } from '@fortawesome/free-solid-svg-icons';
import { TranslatePipe } from '@ngx-translate/core';
import { LegacyReconciliation } from './economic-activity.models';

const KNOWN_FIELDS = new Set([
  'occupation',
  'industryClass',
  'employerName',
  'workPhone',
  'economicDependents'
]);

/**
 * The values recorded in the tenant's earlier economic activity datatable, shown read only until a
 * SCIAN class is selected. The page never derives a class from those values: only a mapping the
 * backend resolved to exactly one class and occupation can be copied into the form, and the user
 * still saves it.
 */
@Component({
  selector: 'mifosx-legacy-activity-panel',
  imports: [
    TranslatePipe,
    MatButton,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <section class="side-card legacy" aria-labelledby="legacy-title" data-testid="legacy-panel">
        <header>
          <h3 id="legacy-title">
            <fa-icon [icon]="legacyIcon" aria-hidden="true"></fa-icon>
            {{ 'labels.economicActivity.legacy.title' | translate }}
          </h3>
          <span class="source-tag">{{ 'labels.economicActivity.legacy.readOnly' | translate }}</span>
        </header>
        <p class="footnote">{{ statusKey() | translate }}</p>
        @if (rows().length) {
          <dl>
            @for (row of rows(); track row.field) {
              <div class="row">
                <dt>{{ row.label ? (row.label | translate) : row.field }}</dt>
                <dd>{{ row.value || '—' }}</dd>
              </div>
            }
          </dl>
        }
        @if (canApply()) {
          <div class="actions">
            <button mat-stroked-button type="button" data-testid="legacy-apply" (click)="apply.emit()">
              {{ 'labels.economicActivity.legacy.apply' | translate }}
            </button>
          </div>
        }
      </section>
    }
  `,
  styleUrls: ['./economic-activity-side-card.scss'],
  styles: `
    .legacy dd {
      max-width: 60%;
      text-align: end;
      overflow-wrap: anywhere;
    }
  `
})
export class LegacyActivityPanelComponent {
  readonly legacy = input<LegacyReconciliation | null>(null);
  /** The form can take the mapped values: the user may edit and the pair differs from the form. */
  readonly applicable = input(false);
  readonly apply = output<void>();

  readonly legacyIcon = faClockRotateLeft;

  readonly visible = computed(() => {
    const legacy = this.legacy();
    return !!legacy && legacy.status !== 'ALREADY_SELECTED' && legacy.status !== 'NO_DATA';
  });

  readonly statusKey = computed(
    () => `labels.economicActivity.legacy.status.${this.legacy()?.status ?? 'UNAVAILABLE'}`
  );

  readonly rows = computed(() =>
    (this.legacy()?.fields ?? [])
      .filter((field) => field.value != null && field.value !== '')
      .map((field) => ({
        field: field.field,
        value: field.value,
        label: KNOWN_FIELDS.has(field.field) ? `labels.economicActivity.legacy.fields.${field.field}` : null
      }))
  );

  readonly canApply = computed(() => {
    const legacy = this.legacy();
    return (
      this.applicable() && legacy?.status === 'MAPPED' && legacy.occupationId != null && !!legacy.industryClassCode
    );
  });
}
