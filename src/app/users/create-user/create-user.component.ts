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
  AfterViewInit,
  inject,
  DestroyRef,
  ChangeDetectorRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, FormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';

/** Custom Services */
import { ActivePasswordPolicy, UsersService } from '../users.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';

/** Custom Dialog Component */
import { PasswordsUtility } from 'app/core/utils/passwords-utility';
import { confirmPasswordValidator } from 'app/login/reset-password/confirm-password.validator';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { ContinueSetupDialogComponent } from 'app/configuration-wizard/continue-setup-dialog/continue-setup-dialog.component';
import { MatCheckbox } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { startsWithLetterValidator } from 'app/shared/validators/starts-with-letter.validator';

/**
 * Create user component.
 */
@Component({
  selector: 'mifosx-create-user',
  templateUrl: './create-user.component.html',
  styleUrls: ['./create-user.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateUserComponent implements OnInit, AfterViewInit {
  private pendingApproval = inject(PendingApprovalService);
  private formBuilder = inject(FormBuilder);
  private usersService = inject(UsersService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private popoverService = inject(PopoverService);
  private configurationWizardService = inject(ConfigurationWizardService);
  private dialog = inject(MatDialog);
  private passwordsUtility = inject(PasswordsUtility);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** User form. */
  userForm: FormGroup;
  /** Offices data. */
  officesData: any;
  /** Roles data. */
  rolesData: any;
  /** Staff data. */
  staffData: any;
  /** Pending staff request, cancelled when another office is picked */
  private staffRequest?: Subscription;
  /** Description of the active password policy. */
  passwordPolicyDescription: string | null = null;

  /* Reference of create user form */
  @ViewChild('userFormRef') userFormRef: ElementRef<any>;
  /* Template for popover on create user form */
  @ViewChild('templateUserFormRef') templateUserFormRef: TemplateRef<any>;

  /**
   * Retrieves the offices and roles data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {UsersService} UsersService Users Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { usersTemplate: any }) => {
      this.officesData = data.usersTemplate.allowedOffices;
      this.rolesData = data.usersTemplate.availableRoles;
    });
  }

  /**
   * Creates the user form, sets the staff data and conditional controls of the user form.
   */
  ngOnInit() {
    this.createUserForm();
    this.setStaffData();
    this.setConditionalControls();
    this.setPasswordPolicy();
  }

  /**
   * Gets the active password policy. Fineract checks the password against it,
   * but only sends its description, so the description is shown as the rule.
   */
  setPasswordPolicy() {
    this.usersService
      .getActivePasswordPolicy()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (policy: ActivePasswordPolicy) => {
          this.passwordPolicyDescription = policy?.description ?? null;
          this.changeDetectorRef.markForCheck();
        },
        // Without READ_PASSWORD_PREFERENCES the hint is left out; Fineract still checks the password.
        error: () => {
          this.passwordPolicyDescription = null;
          this.changeDetectorRef.markForCheck();
        }
      });
  }

  /**
   * Creates the user form.
   */
  createUserForm() {
    this.userForm = this.formBuilder.group(
      {
        username: [
          '',
          Validators.required
        ],
        email: [
          '',
          [
            Validators.required,
            Validators.email
          ]
        ],
        firstname: [
          '',
          [
            Validators.required,
            startsWithLetterValidator
          ]
        ],
        lastname: [
          '',
          [
            Validators.required,
            startsWithLetterValidator
          ]
        ],
        sendPasswordToEmail: [true],
        passwordNeverExpires: [false],
        officeId: [
          '',
          Validators.required
        ],
        staffId: [''],
        roles: [
          '',
          Validators.required
        ]
      },
      { validator: confirmPasswordValidator }
    );
  }

  /**
   * Sets the staff data each time the user selects a new office
   */
  setStaffData() {
    this.userForm
      .get('officeId')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((officeId: string) => {
        this.userForm.get('staffId').setValue('');
        this.staffData = [];
        this.staffRequest?.unsubscribe();
        this.staffRequest = this.usersService
          .getStaff(officeId)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((staff: any) => {
            this.staffData = staff;
            this.changeDetectorRef.markForCheck();
          });
      });
  }

  /**
   * Sets the conditional controls of the user form
   */
  setConditionalControls() {
    this.userForm
      .get('sendPasswordToEmail')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((sendPasswordToEmail: boolean) => {
        if (sendPasswordToEmail) {
          this.userForm.removeControl('password');
          this.userForm.removeControl('repeatPassword');
          this.userForm.get('email').setValidators([
            Validators.required,
            Validators.email
          ]);
        } else {
          // Fineract checks the password against the active password policy and
          // returns the policy description when it does not match.
          this.userForm.addControl(
            'password',
            new FormControl('', [
              Validators.required,
              Validators.maxLength(50)
            ])
          );
          this.userForm.addControl(
            'repeatPassword',
            new FormControl('', [
              Validators.required,
              this.passwordsUtility.confirmPassword('password')
            ])
          );
          this.userForm.get('email').setValidators([Validators.email]);
        }
        this.userForm.get('email').updateValueAndValidity();
      });
  }

  /**
   * Submits the user form and creates user,
   * if successful redirects to view created user.
   */
  submit() {
    const user = this.userForm.value;
    if (this.userForm.value.staffId == null || this.userForm.value.staffId === '') {
      delete user.staffId;
    }
    this.usersService.createUser(user).subscribe((response: any) => {
      if (this.configurationWizardService.showUsersForm) {
        this.configurationWizardService.showUsersForm = false;
        this.openDialog();
      } else {
        if (this.pendingApproval.handle(response, ['../'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(
          [
            '../',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      }
    });
  }

  /**
   * Popover function
   * @param template TemplateRef<any>.
   * @param target HTMLElement | ElementRef<any>.
   * @param position String.
   * @param backdrop Boolean.
   */
  showPopover(
    template: TemplateRef<any>,
    target: HTMLElement | ElementRef<any>,
    position: string,
    backdrop: boolean
  ): void {
    setTimeout(() => this.popoverService.open(template, target, position, backdrop, {}), 200);
  }

  /**
   * To show popover.
   */
  ngAfterViewInit() {
    if (this.configurationWizardService.showUsersForm) {
      setTimeout(() => {
        this.showPopover(this.templateUserFormRef, this.userFormRef.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Maker Checker Tasks System Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showUsersForm = false;
    this.configurationWizardService.showMakerCheckerTable = true;
    this.router.navigate(['/system']);
  }

  /**
   * Previous Step (Users page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showUsersForm = false;
    this.configurationWizardService.showUsersList = true;
    this.router.navigate(['/appusers']);
  }

  /**
   * Opens dialog if the user wants to create more users.
   */
  openDialog() {
    const continueSetupDialogRef = this.dialog.open(ContinueSetupDialogComponent, {
      data: {
        stepName: 'user'
      }
    });
    continueSetupDialogRef.afterClosed().subscribe((response?: { step?: number }) => {
      if (!response) {
        return;
      }
      if (response.step === 1) {
        this.configurationWizardService.showUsersForm = false;
        this.router.navigate(['../'], { relativeTo: this.route });
      } else if (response.step === 2) {
        this.configurationWizardService.showUsersForm = true;
        this.router.routeReuseStrategy.shouldReuseRoute = () => false;
        this.router.onSameUrlNavigation = 'reload';
        this.router.navigate(['/appusers/create']);
      } else if (response.step === 3) {
        this.configurationWizardService.showUsersForm = false;
        this.configurationWizardService.showMakerCheckerTable = true;
        this.router.navigate(['/system']);
      }
    });
  }
}
