/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { ClientFileCompleteness } from './client-file-completeness.scope';

/**
 * The "Expediente" bar in the client header. It shows the backend's percentage of required fields
 * that are filled in. That is field coverage only, not a KYC approval or an AML clearance. When the
 * backend cannot compute it (percentage null), it says so instead of showing 0 %.
 */
@Component({
  selector: 'mifosx-client-file-completeness',
  imports: [
    TranslatePipe,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shown(); as state) {
      <div
        class="file-completeness"
        [matTooltip]="'labels.economicActivity.completeness.scope' | translate"
        [attr.aria-busy]="state.loading"
      >
        <div class="file-completeness-head">
          <span id="client-file-completeness-label">{{
            'labels.economicActivity.completeness.title' | translate
          }}</span>
          @if (percentage() !== null) {
            <strong>{{ percentage() }} %</strong>
          } @else if (!state.loading) {
            <strong>{{ 'labels.economicActivity.completeness.unavailable' | translate }}</strong>
          }
        </div>
        @if (percentage() !== null) {
          <div
            class="file-completeness-bar"
            role="progressbar"
            aria-labelledby="client-file-completeness-label"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="percentage()"
            [attr.aria-valuetext]="
              'labels.economicActivity.completeness.valueText'
                | translate
                  : { percentage: percentage(), complete: state.value?.complete, required: state.value?.required }
            "
          >
            <span class="file-completeness-fill" [style.width.%]="percentage()"></span>
          </div>
          <span class="file-completeness-detail">
            {{
              'labels.economicActivity.completeness.fields'
                | translate: { complete: state.value?.complete, required: state.value?.required }
            }}
          </span>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .file-completeness {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 200px;
      max-width: 280px;
      margin-inline-start: auto;
      color: inherit;
    }

    .file-completeness-head {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      font-size: 0.875rem;
    }

    .file-completeness-bar {
      overflow: hidden;
      height: 8px;
      border-radius: 4px;
      background: color-mix(in srgb, currentcolor 20%, transparent);
    }

    .file-completeness-fill {
      display: block;
      height: 100%;
      border-radius: 4px;
      background: currentcolor;
    }

    .file-completeness-detail {
      font-size: 0.75rem;
      opacity: 0.85;
    }
  `
})
export class ClientFileCompletenessComponent {
  private readonly scope = inject(ClientFileCompleteness);

  /** Hidden when the feature is off, for users who may not read it, and when the request failed. */
  readonly shown = computed(() => {
    const state = this.scope.state();
    return !this.scope.enabled || state.clientId === null || state.failed ? null : state;
  });
  readonly percentage = computed(() => {
    const value = this.shown()?.value?.percentage;
    return typeof value === 'number' ? Math.max(0, Math.min(100, value)) : null;
  });
}
