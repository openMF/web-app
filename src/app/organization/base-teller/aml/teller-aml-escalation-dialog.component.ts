/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslateModule } from '@ngx-translate/core';
import { PdfPreviewComponent } from 'app/reports/run-report/birt/pdf-preview/pdf-preview.component';
import { Observable, finalize, of, switchMap, tap } from 'rxjs';
import { TellerAmlService, TellerAmlTransaction, TellerEscalationForm, screeningReference } from './teller-aml.service';

export interface TellerEscalationDialogData {
  reference: string;
  transaction: TellerAmlTransaction;
  customer: string;
  account: string;
}

@Component({
  selector: 'mifosx-teller-aml-escalation-dialog',
  templateUrl: './teller-aml-escalation-dialog.component.html',
  styleUrl: './teller-aml-escalation-dialog.component.scss',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    PdfPreviewComponent,
    ReactiveFormsModule,
    TranslateModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TellerAmlEscalationDialogComponent {
  readonly data = inject<TellerEscalationDialogData | null>(MAT_DIALOG_DATA);
  private readonly api = inject(TellerAmlService);
  private readonly scope = this.api.scope;
  private readonly destroyRef = inject(DestroyRef);
  readonly issueForm;
  readonly signatureForm;
  readonly canVerify = !this.data && this.api.hasPermission('VERIFY_SIGNATURE_BASE_TELLER_AML');
  readonly form = signal<TellerEscalationForm | null>(null);
  readonly pdf = signal<ArrayBuffer | null>(null);
  readonly busy = signal(false);
  readonly printing = signal(false);
  private readonly preview = viewChild(PdfPreviewComponent);
  readonly error = signal('');
  private documentReference = '';
  private pdfUrl: string | null = null;

  constructor() {
    const fb = inject(FormBuilder);
    this.issueForm = fb.nonNullable.group({
      reference: [
        '',
        [
          Validators.required,
          Validators.pattern(screeningReference)
        ]
      ]
    });
    this.signatureForm = fb.nonNullable.group({
      evidence: [
        '',
        [
          Validators.required,
          Validators.pattern(/^[A-Za-z0-9_.:/-]{1,128}$/)
        ]
      ]
    });
    this.destroyRef.onDestroy(() => this.releasePdf());
    if (this.data) this.refresh();
  }

  refresh() {
    if (!this.data || this.busy() || !this.inScope()) return;
    this.load(this.data.reference, this.api.formStatus(this.data.reference));
  }

  issue() {
    if (
      this.data ||
      this.busy() ||
      this.issueForm.invalid ||
      !this.inScope() ||
      !this.api.hasPermission('REVIEW_BASE_TELLER_AML')
    )
      return;
    const reference = this.issueForm.controls.reference.value;
    this.signatureForm.reset();
    this.load(reference, this.api.issueForm(reference));
  }

  verify() {
    const original = this.form();
    if (
      this.busy() ||
      !this.inScope() ||
      !this.canVerify ||
      this.signatureForm.invalid ||
      !this.pdf() ||
      !original ||
      original.verified
    )
      return;

    this.error.set('');
    this.busy.set(true);
    this.api
      .verifySignature(this.documentReference, this.signatureForm.controls.evidence.value)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false))
      )
      .subscribe({
        next: (result) => {
          if (!this.inScope()) return;
          if (result.verified && result.id === original.id && result.documentSha256 === original.documentSha256) {
            this.form.set(result);
          } else {
            this.error.set('tellerAml.formUnavailable');
          }
        },
        error: (error) => this.showError(error)
      });
  }

  download() {
    if (!this.pdfUrl || !this.inScope()) return;
    const download = document.createElement('a');
    download.href = this.pdfUrl;
    download.download = 'teller-aml-escalation.pdf';
    download.click();
  }

  get canPrint(): boolean {
    return !!this.preview()?.documentLoaded && !this.printing() && !this.busy();
  }

  async print() {
    const preview = this.preview();
    if (!preview?.documentLoaded || this.printing() || !this.inScope()) return;
    this.printing.set(true);
    try {
      await preview.print();
    } catch {
      this.error.set('tellerAml.formUnavailable');
    } finally {
      this.printing.set(false);
    }
  }

  private load(reference: string, request: Observable<TellerEscalationForm>) {
    this.clear();
    this.busy.set(true);
    request
      .pipe(
        tap((form) => {
          if (!this.inScope()) throw new Error('AML scope changed');
          this.form.set(form);
        }),
        switchMap((form) => (form.documentSha256 ? this.api.formPdf(reference, form.documentSha256) : of(null))),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy.set(false))
      )
      .subscribe({
        next: (data) => {
          if (!data || !this.inScope()) return;
          this.documentReference = reference;
          this.pdf.set(data);
          this.pdfUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
        },
        error: (error) => this.showError(error)
      });
  }

  private showError(error: { status?: number }) {
    this.error.set(
      [
        401,
        403
      ].includes(error?.status) ? 'tellerAml.permission' : 'tellerAml.formUnavailable'
    );
  }

  private inScope() {
    if (this.scope === this.api.scope) return true;
    this.clear();
    this.error.set('tellerAml.formUnavailable');
    return false;
  }

  private clear() {
    this.error.set('');
    this.form.set(null);
    this.pdf.set(null);
    this.documentReference = '';
    this.releasePdf();
  }

  private releasePdf() {
    if (this.pdfUrl) URL.revokeObjectURL(this.pdfUrl);
    this.pdfUrl = null;
  }
}
