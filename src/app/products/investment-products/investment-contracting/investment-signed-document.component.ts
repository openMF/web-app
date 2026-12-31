/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subscription, filter, finalize, map, switchMap } from 'rxjs';
import { UploadDocumentDialogComponent } from 'app/clients/clients-view/custom-dialogs/upload-document-dialog/upload-document-dialog.component';
import { downloadBlob } from 'app/core/utils/file-download.utils';
import { investmentError } from '../investment-product.service';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { CustomerDocument } from './investment-contracting.models';
import { InvestmentContractingService } from './investment-contracting.service';
import { InvestmentContractingState } from './investment-contracting.state';

/**
 * Links the signed contract to the prepared contract version. The file itself stays among the customer's native
 * documents; no contract text is generated here because the backend has no approved legal template.
 */
@Component({
  selector: 'mifosx-investment-signed-document',
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    ReactiveFormsModule,
    RouterLink,
    TranslateModule,
    InvestmentFeedbackComponent
  ],
  styleUrls: [
    '../investment-products.scss',
    './investment-contracting-section.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="investment-section">
      <h3>{{ 'Investment.contracting.signedDocument' | translate }}</h3>
      @if (linked(); as document) {
        <p>
          {{
            'Investment.contracting.signedDocumentLinked'
              | translate: { name: document.name, user: document.linkedBy, time: document.linkedAtUtc }
          }}
        </p>
        @if (canReadDocuments) {
          <button mat-stroked-button type="button" [disabled]="busy()" (click)="download(document)">
            {{ 'labels.buttons.Download' | translate }}
          </button>
        }
      } @else {
        <p class="notice" role="status">
          {{ 'Investment.contracting.blockers.CONTRACT_DOCUMENT_REQUIRED' | translate }}
        </p>
      }
      <mifosx-investment-feedback [loading]="busy()" [error]="error()" />
      @if (workflow.editable() && workflow.canPrepare) {
        @if (canReadDocuments) {
          <p>{{ 'Investment.contracting.signedDocumentHint' | translate }}</p>
          <div class="section-actions">
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'Investment.contracting.customerDocument' | translate }}</mat-label>
              <mat-select [formControl]="selected">
                @for (document of documents(); track document.id) {
                  <mat-option [value]="document.id">{{ document.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <button
              mat-flat-button
              color="primary"
              type="button"
              [disabled]="locked() || busy() || selected.invalid"
              (click)="link()"
            >
              {{ 'Investment.contracting.linkDocument' | translate }}
            </button>
            @if (canUpload) {
              <button mat-stroked-button type="button" [disabled]="locked() || busy()" (click)="upload()">
                {{ 'Investment.contracting.uploadDocument' | translate }}
              </button>
            }
            <a mat-button [routerLink]="['/clients', clientId(), 'documents']">
              {{ 'Investment.contracting.customerDocuments' | translate }}
            </a>
          </div>
        } @else {
          <p role="status">{{ 'Investment.contracting.documentsForbidden' | translate }}</p>
        }
      }
    </section>
  `
})
export class InvestmentSignedDocumentComponent {
  readonly workflow = inject(InvestmentContractingState);
  private readonly api = inject(InvestmentContractingService);
  private readonly dialog = inject(MatDialog);

  readonly locked = input(false);
  readonly documents = signal<CustomerDocument[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly selected;
  readonly canReadDocuments = this.workflow.has('READ_DOCUMENT');
  readonly canUpload = this.workflow.has('CREATE_DOCUMENT');
  readonly linked = computed(() => this.workflow.contract()?.signedDocument ?? null);
  readonly clientId = computed(() => this.workflow.application()?.request.clientId ?? 0);
  private request?: Subscription;

  constructor() {
    const fb = inject(FormBuilder);
    this.selected = fb.control<number | null>(null, Validators.required);
    effect((onCleanup) => {
      if (this.clientId() && this.canReadDocuments && this.workflow.editable()) this.load();
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  link(): void {
    const id = this.selected.value;
    if (id && !this.locked()) this.workflow.linkDocument(id);
  }

  upload(): void {
    this.dialog
      .open(UploadDocumentDialogComponent, { data: { documentIdentifier: false, entityType: '' } })
      .afterClosed()
      .pipe(filter((data) => !!data?.file))
      .subscribe((data) => {
        const clientId = this.clientId();
        // One request: the controls stay busy until the new document is listed.
        this.run(
          this.api
            .uploadCustomerDocument(clientId, data.file, data.fileName)
            .pipe(
              switchMap((created) =>
                this.api
                  .getCustomerDocuments(clientId)
                  .pipe(map((documents) => ({ documents, uploaded: Number(created?.resourceId) || null })))
              )
            ),
          ({ documents, uploaded }) => {
            this.documents.set(documents ?? []);
            // The uploaded document is selected for the user, but linking it stays an explicit step.
            if (documents?.some((document) => document.id === uploaded)) this.selected.setValue(uploaded);
          }
        );
      });
  }

  download({ documentId, name }: { documentId: number; name: string }): void {
    this.run(this.api.downloadCustomerDocument(this.clientId(), documentId), (blob) => downloadBlob(blob, name));
  }

  private load(): void {
    this.run(this.api.getCustomerDocuments(this.clientId()), (documents) => this.documents.set(documents ?? []));
  }

  private run<T>(source: Observable<T>, accept: (value: T) => void): void {
    this.request?.unsubscribe();
    this.busy.set(true);
    this.error.set('');
    this.request = this.workflow
      .inScope(source)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: accept,
        error: (error) => this.error.set(investmentError(error))
      });
  }
}
