/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  inject,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { take } from 'rxjs';
import { Router, ActivatedRoute } from '@angular/router';

/** Custom Services */
import { OrganizationService } from '../../organization.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CodeValue } from 'app/shared/models/general.model';
import { startsWithLetterValidator } from 'app/shared/validators/starts-with-letter.validator';

/**
 * Create Loan Originator component.
 */
@Component({
  selector: 'mifosx-create-loan-originator',
  templateUrl: './create-loan-originator.component.html',
  styleUrl: './create-loan-originator.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateLoanOriginatorComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private organizationService = inject(OrganizationService);
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  /** Loan Originator form. */
  loanOriginatorForm: FormGroup;
  /** Form data. */
  loanOriginatorsTemplateData: any;
  statusOptions: string[] = [];
  originatorTypeOptions: CodeValue[] = [];
  channelTypeOptions: CodeValue[] = [];

  /* Reference of Loan Originator form */
  @ViewChild('createLoanOriginatorFormRef') createLoanOriginatorFormRef: ElementRef<any>;
  /* Template for popover on Loan Originator form */
  @ViewChild('templateCreateLoanOriginatorForm') templateCreateLoanOriginatorForm: TemplateRef<any>;

  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { loanOriginatorsTemplateData: any }) => {
        this.loanOriginatorsTemplateData = data.loanOriginatorsTemplateData;
        this.statusOptions = data.loanOriginatorsTemplateData.statusOptions;
        this.originatorTypeOptions = data.loanOriginatorsTemplateData.originatorTypeOptions;
        this.channelTypeOptions = data.loanOriginatorsTemplateData.channelTypeOptions;
      });
  }

  /**
   * Creates the Loan Originator form.
   */
  ngOnInit() {
    this.createLoanOriginatorForm();
  }

  /**
   * Creates the Loan Originator form.
   */
  createLoanOriginatorForm() {
    this.loanOriginatorForm = this.formBuilder.group({
      externalId: [
        this.loanOriginatorsTemplateData.externalId,
        Validators.required
      ],
      name: [
        '',
        [
          Validators.required,
          startsWithLetterValidator
        ]
      ],
      status: [
        '',
        Validators.required
      ],
      originatorTypeId: [
        ''
      ],
      channelTypeId: [
        ''
      ]
    });
  }

  /**
   * Submits the Loan Originator form and creates Loan Originator,
   * if successful redirects to Loan Originators.
   */
  submit() {
    const loanOriginatorFormData = this.loanOriginatorForm.value;
    const data = {
      ...loanOriginatorFormData
    };
    this.organizationService
      .createLoanOriginator(data)
      .pipe(take(1))
      .subscribe((response: any) => {
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }
}
