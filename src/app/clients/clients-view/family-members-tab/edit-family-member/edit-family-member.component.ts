/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, switchMap } from 'rxjs';

/** Custom Services */
import { ClientsService } from '../../../clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { MatCheckbox } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  FamilyMemberProfessionService,
  NEW_PROFESSION,
  linkNewProfessionField
} from 'app/clients/services/family-member-profession.service';
import { environment } from 'environments/environment';

/**
 * Edit Family Member Component
 */
@Component({
  selector: 'mifosx-edit-family-member',
  templateUrl: './edit-family-member.component.html',
  styleUrls: ['./edit-family-member.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditFamilyMemberComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private dateUtils = inject(Dates);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private clientsService = inject(ClientsService);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private professionService = inject(FamilyMemberProfessionService);

  /** Profession option value for typing a new profession. */
  readonly newProfession = NEW_PROFESSION;

  /** True when the deployment lets users add a missing profession from the form. */
  get allowNewProfession(): boolean {
    return environment.enableNewFamilyMemberProfession;
  }

  /** True while the family member is being saved. */
  readonly saving = signal(false);

  /** Maximum Due Date allowed. */
  maxDate = new Date();
  /** Add family member form. */
  editFamilyMemberForm: FormGroup;
  /** Add family member template. */
  addFamilyMemberTemplate: any;
  /** Family Members Details */
  familyMemberDetails: any;

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {Dates} dateUtils Date Utils
   * @param {Router} router Router
   * @param {ActivatedRoute} route Route
   * @param {ClientsService} clientsService Clients Service
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { clientTemplate: any; editFamilyMember: any }) => {
        this.addFamilyMemberTemplate = data.clientTemplate.familyMemberOptions;
        this.familyMemberDetails = data.editFamilyMember;
      });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createEditFamilyMemberForm(this.familyMemberDetails);
    linkNewProfessionField(this.editFamilyMemberForm, this.destroyRef);
    this.editFamilyMemberForm
      .get('dateOfBirth')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((dateOfBirth: any) => {
        if (dateOfBirth) {
          const age = this.calculateAge(dateOfBirth);
          this.editFamilyMemberForm.get('age').setValue(age);
        } else {
          this.editFamilyMemberForm.get('age').setValue('');
        }
      });
  }

  /**
   * Calculates age from date of birth
   * @param {Date} dateOfBirth Date of Birth
   * @returns {number} Age
   */
  calculateAge(dateOfBirth: Date): number {
    const today = new Date(this.settingsService.businessDate);
    const birthDate = new Date(dateOfBirth);
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }

    return age;
  }

  /**
   * Creates Edit Family Member Form
   * @param {any} familyMember Family Member
   */
  createEditFamilyMemberForm(familyMember: any) {
    this.editFamilyMemberForm = this.formBuilder.group({
      firstName: [
        familyMember.firstName,
        Validators.required
      ],
      middleName: [familyMember.middleName],
      lastName: [
        familyMember.lastName,
        Validators.required
      ],
      qualification: [familyMember.qualification],
      age: [
        { value: familyMember.age, disabled: true }
      ],
      isDependent: [familyMember.isDependent],
      relationshipId: [
        familyMember.relationshipId,
        Validators.required
      ],
      genderId: [
        familyMember.genderId,
        Validators.required
      ],
      professionId: [familyMember.professionId],
      newProfession: [''],
      maritalStatusId: [familyMember.maritalStatusId],
      dateOfBirth: [
        familyMember.dateOfBirth ? this.dateUtils.formatDate(familyMember.dateOfBirth, 'yyyy-MM-dd') : null
      ]
    });
  }

  /**
   * Submits the form and updates the client family member.
   */
  submit() {
    if (this.saving()) {
      return;
    }
    // Get form values including disabled controls like age
    const { newProfession, ...formValue } = this.editFamilyMemberForm.getRawValue();

    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevDateOfBirth: Date = formValue.dateOfBirth;

    // Calculate age from dateOfBirth if present
    if (prevDateOfBirth) {
      if (formValue.dateOfBirth instanceof Date) {
        formValue.dateOfBirth = this.dateUtils.formatDate(prevDateOfBirth, dateFormat);
      }
      // Ensure age is calculated even if it wasn't already
      if (!formValue.age && prevDateOfBirth) {
        formValue.age = this.calculateAge(prevDateOfBirth);
      }
    } else {
      // If no date of birth, remove age and dateOfBirth from submission
      delete formValue.age;
      delete formValue.dateOfBirth;
    }

    const data = {
      ...formValue,
      dateFormat,
      locale
    };

    const { clientId, id } = this.familyMemberDetails;
    this.saving.set(true);
    this.professionService
      .resolveProfessionId(data.professionId, newProfession, this.addFamilyMemberTemplate)
      .pipe(
        // Leaving the page stops the profession lookup, but not a member save already sent.
        takeUntilDestroyed(this.destroyRef),
        switchMap((professionId) => this.clientsService.editFamilyMember(clientId, id, { ...data, professionId })),
        finalize(() => this.saving.set(false))
      )
      .subscribe(() => {
        this.router.navigate(['../../'], { relativeTo: this.route });
      });
  }
}
