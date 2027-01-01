/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

/** Custom Services */
import { UsersService } from '../users.service';
import { MatCheckbox } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { startsWithLetterValidator } from 'app/shared/validators/starts-with-letter.validator';

/**
 * Edit User Component.
 */
@Component({
  selector: 'mifosx-edit-user',
  templateUrl: './edit-user.component.html',
  styleUrls: ['./edit-user.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditUserComponent implements OnInit {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(FormBuilder);
  private usersService = inject(UsersService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** User Data */
  userData: any;
  /** Offices Data */
  officesData: any;
  /** Staff Data */
  staffData: any;
  /** Roles Data */
  rolesData: any;
  /** Pending staff request, cancelled when another office is picked */
  private staffRequest?: Subscription;
  /** Edit User form. */
  editUserForm: FormGroup;

  /**
   * Retrieves the offices data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {UsersService} UsersService Users Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { user: any; usersTemplate: any }) => {
      this.userData = data.user;
      this.officesData = data.usersTemplate.allowedOffices;
      this.rolesData = data.usersTemplate.availableRoles;
    });
  }

  ngOnInit() {
    this.createEditUserForm();
    this.officeChanged(this.userData.officeId);
  }

  /**
   * Creates the edit user form.
   */
  createEditUserForm() {
    const staffId = this.userData.staff ? this.userData.staff.id : null;
    this.editUserForm = this.formBuilder.group({
      username: [
        this.userData.username,
        Validators.required
      ],
      email: [
        this.userData.email,
        [
          Validators.required,
          Validators.email
        ]
      ],
      firstname: [
        this.userData.firstname,
        [
          Validators.required,
          startsWithLetterValidator
        ]
      ],
      lastname: [
        this.userData.lastname,
        [
          Validators.required,
          startsWithLetterValidator
        ]
      ],
      passwordNeverExpires: [this.userData.passwordNeverExpires],
      officeId: [
        this.userData.officeId,
        Validators.required
      ],
      staffId: [staffId],
      roles: [
        this.userData.selectedRoles.map((role: any) => role.id),
        Validators.required
      ]
    });
    // Create User allows a user without an email when the password is typed in, so only a user who has an email
    // needs one here.
    if (!this.userData.email) {
      const email = this.editUserForm.get('email');
      email.removeValidators(Validators.required);
      email.updateValueAndValidity();
    }
  }

  /**
   * Clears the staff, which belongs to the previous office, and fetches the staff of the new one.
   * @param officeId the selected office id
   */
  onOfficeSelected(officeId: number) {
    this.editUserForm.get('staffId').setValue(null);
    this.officeChanged(officeId);
  }

  /**
   * Fetches the staff for the selected office
   * @param officeId the selected office id
   */
  officeChanged(officeId: number) {
    this.staffData = [];
    this.staffRequest?.unsubscribe();
    this.staffRequest = this.usersService
      .getStaff(officeId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((staff: any) => {
        this.staffData = staff;
        this.changeDetectorRef.markForCheck();
      });
  }

  /**
   * Submits the user form and edits the user,
   * if successful redirects to the updated user.
   */
  submit() {
    const editedUser = { ...this.editUserForm.value };
    // Fineract refuses a blank email on update.
    if (!editedUser.email) {
      delete editedUser.email;
    }
    this.usersService.editUser(this.userData.id, editedUser).subscribe((response: any) => {
      if (this.pendingApproval.handle(response, ['../'], { relativeTo: this.route })) {
        return;
      }
      this.router.navigate(
        [
          '../../',
          response.resourceId
        ],
        { relativeTo: this.route }
      );
    });
  }
}
