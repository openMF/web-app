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
  ChangeDetectorRef,
  Component,
  OnInit,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  computed,
  inject,
  signal,
  DestroyRef
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, FormArray, FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize, take } from 'rxjs';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

/** Custom Services */
import { OrganizationService } from '../organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';

/** Custom Dialog Components */
import { NextStepDialogComponent } from '../../configuration-wizard/next-step-dialog/next-step-dialog.component';
import { MatIconButton } from '@angular/material/button';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Custom Models */
import { addDays, buildCalendar, collectionDate, RescheduleType, weekdayIndex } from './payment-calendar';

/** Recurrence default value. */
const recurrenceDefaultValue = 'FREQ=WEEKLY;INTERVAL=1;BYDAY=';

/**
 * Working days component.
 */
@Component({
  selector: 'mifosx-working-days',
  templateUrl: './working-days.component.html',
  styleUrls: ['./working-days.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatIconButton,
    MatRadioButton,
    MatRadioGroup,
    MatSlideToggle,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WorkingDaysComponent implements OnInit, AfterViewInit {
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private organizationService = inject(OrganizationService);
  private settingsService = inject(SettingsService);
  private router = inject(Router);
  private dialog = inject(MatDialog);
  private configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private cdr = inject(ChangeDetectorRef);

  /** Working days form. */
  workingDaysForm: FormGroup;
  /** Working days data. */
  workingDaysData: any;
  /** True while the request is running, so a second click can't send it again. */
  isSubmitting = false;
  /** Week days */
  weekDays = [
    { name: 'Monday', value: 'MO', checked: false },
    { name: 'Tuesday', value: 'TU', checked: false },
    { name: 'Wednesday', value: 'WE', checked: false },
    { name: 'Thursday', value: 'TH', checked: false },
    { name: 'Friday', value: 'FR', checked: false },
    { name: 'Saturday', value: 'SA', checked: false },
    { name: 'Sunday', value: 'SU', checked: false }
  ];
  /**  Repayment schedule type data. */
  repaymentRescheduleTypeData: any;

  readonly RescheduleType = RescheduleType;
  /** Working days from Monday to Sunday, as ticked in the form. */
  readonly workingDays = signal<boolean[]>([]);
  /** Reschedule type selected in the form. */
  readonly rescheduleType = signal<number>(RescheduleType.SameDay);
  readonly hasWorkingDay = computed(() => this.workingDays().includes(true));

  private readonly today = addDays(this.settingsService.businessDate, 0);
  /** First day of the month in the calendar. */
  readonly month = signal(this.firstOfMonth(this.today, 0));
  readonly weeks = computed(() => buildCalendar(this.month(), this.today, this.workingDays(), this.rescheduleType()));

  /** First closed day from today, used for the example of each reschedule type. */
  private readonly exampleDay = computed(() => {
    const week = Array.from({ length: 7 }, (_day, i) => addDays(this.today, i));
    return week.find((date) => !this.workingDays()[weekdayIndex(date)]);
  });

  /* Reference of define working days form */
  @ViewChild('workingDaysFormRef') workingDaysFormRef: ElementRef<any>;
  /* Template for popover on define working days form */
  @ViewChild('templateWorkingDaysFormRef') templateWorkingDaysFormRef: TemplateRef<any>;

  /**
   * Retrieves the working days data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {ActivatedRoute} route Activated Route.
   * @param {OrganizationService} organizationService Organization Service.
   * @param {SettingsService} settingsService Settings Service.
   * @param {Router} router Router for navigation.
   * @param {MatDialog} dialog MatDialog.
   * @param {ConfigurationWizardService} configurationWizardService ConfigurationWizard Service.
   * @param {PopoverService} popoverService PopoverService.
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { workingDays: any }) => {
      this.workingDaysData = data.workingDays;
    });
  }

  /**
   * Creates the working days form.
   */
  ngOnInit() {
    this.createWorkingDaysForm();
  }

  /**
   * Creates the working days form.
   */
  createWorkingDaysForm() {
    this.setWeeklyWorkingDays();
    this.repaymentRescheduleTypeData = this.workingDaysData.repaymentRescheduleOptions;
    this.workingDaysForm = this.formBuilder.group({
      recurrence: this.formBuilder.array(this.createRecurrenceFormArray()),
      repaymentRescheduleType: [this.workingDaysData.repaymentRescheduleType.id],
      extendTermForDailyRepayments: [this.workingDaysData.extendTermForDailyRepayments]
    });
    this.updatePreview();
    this.workingDaysForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.updatePreview());
  }

  /** Shows the values of the form in the calendar. */
  private updatePreview() {
    this.workingDays.set([...this.workingDaysForm.value.recurrence]);
    this.rescheduleType.set(this.workingDaysForm.value.repaymentRescheduleType);
  }

  /**
   * Moves the calendar.
   * @param {number} months Months to move by. 0 goes back to the current month.
   */
  showMonth(months: number) {
    this.month.set(this.firstOfMonth(months ? this.month() : this.today, months));
  }

  private firstOfMonth(date: Date, offset: number): Date {
    return new Date(date.getFullYear(), date.getMonth() + offset, 1);
  }

  /**
   * Due date and collection date of a payment on the next closed day.
   * @returns Null when no day is closed or the date depends on the loan.
   */
  example(rescheduleType: number): { due: Date; collected: Date } | null {
    const due = this.exampleDay();
    const collected = due && collectionDate(due, this.workingDays(), rescheduleType);
    return collected ? { due, collected } : null;
  }

  /** Formats a date in the language of the app. */
  format(date: Date, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.settingsService.language.code, options).format(date);
  }

  /** Short date with its weekday, such as Mon, Jan 4. */
  shortDate(date: Date): string {
    return this.format(date, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  /** The closed days a working day collects for. */
  dateList(dates: Date[]): string {
    return dates.map((date) => this.shortDate(date)).join(' + ');
  }

  /**
   * @returns {FormArray} recurrence form array.
   */
  get recurrence(): FormArray {
    return this.workingDaysForm.get('recurrence') as FormArray;
  }

  /**
   * Sets weekly working days.
   */
  setWeeklyWorkingDays() {
    const days = this.workingDaysData.recurrence.replace(recurrenceDefaultValue, '');
    for (let i = 0; i < this.weekDays.length; i++) {
      this.weekDays[i].checked = days.includes(this.weekDays[i].value);
    }
  }

  /**
   * Creates the recurrence form array.
   */
  createRecurrenceFormArray() {
    return this.weekDays.map((weekDay) => new FormControl(weekDay.checked));
  }

  /**
   * Submits the working days form and updates working days configuration,
   * if successful redirects to organization view.
   */
  submit() {
    if (this.isSubmitting || !this.hasWorkingDay()) {
      return;
    }
    this.isSubmitting = true;
    // Copy the value. Changing it directly would overwrite the ticked days in the form.
    const workingDays = { ...this.workingDaysForm.value };
    // TODO: Update once language and date settings are setup
    workingDays.locale = this.settingsService.language.code;
    let recurrence = recurrenceDefaultValue;
    for (let i = 0; i < this.weekDays.length; i++) {
      if (workingDays.recurrence[i]) {
        recurrence = recurrence + this.weekDays[i].value + ',';
      }
    }
    workingDays.recurrence = recurrence;
    this.organizationService
      .updateWorkingDays(workingDays)
      .pipe(
        take(1),
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe((response) => {
        if (this.configurationWizardService.showDefineWorkingDays) {
          this.configurationWizardService.showDefineWorkingDays = false;
          this.openNextStepDialog();
        } else {
          this.router.navigate(['../'], { relativeTo: this.route });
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
    if (this.configurationWizardService.showDefineWorkingDays) {
      setTimeout(() => {
        this.showPopover(this.templateWorkingDaysFormRef, this.workingDaysFormRef.nativeElement, 'right', true);
      });
    }
  }

  /**
   * Open Dialog for next step.
   * Next Step (System) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showDefineWorkingDays = false;
    this.openNextStepDialog();
  }

  /**
   * Previous Step (Organization Page) Configuration Wizard.
   */
  previousStep() {
    this.router.navigate(['/organization']);
  }

  /**
   * Next Step (System) Dialog Configuration Wizard.
   */
  openNextStepDialog() {
    const nextStepDialogRef = this.dialog.open(NextStepDialogComponent, {
      data: {
        nextStepName: 'Setup System',
        previousStepName: 'Organization',
        stepPercentage: 30
      }
    });
    nextStepDialogRef.afterClosed().subscribe((response?: { nextStep?: boolean }) => {
      if (!response) {
        return;
      }
      if (response.nextStep) {
        this.configurationWizardService.showDefineWorkingDays = false;
        this.configurationWizardService.showDatatables = true;
        this.router.navigate(['/system']);
      } else {
        this.configurationWizardService.showDefineWorkingDays = false;
        this.router.navigate(['/home']);
      }
    });
  }
}
