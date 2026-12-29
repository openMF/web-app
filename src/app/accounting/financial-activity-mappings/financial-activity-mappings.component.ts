/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { BreakpointObserver } from '@angular/cdk/layout';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  TemplateRef,
  ElementRef,
  ViewChild,
  AfterViewInit,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { MatIconButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatTooltip } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Services */
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  FinancialActivityMapping,
  FinancialActivityTemplate,
  LINK_WIDTH,
  MappingFilter,
  ROW_HEIGHT,
  filterSections,
  linkPath,
  toSections
} from './financial-activity-map';

/** Screens where the details panel is below the map. Keep in step with the styles. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1200px)';

/**
 * Financial activity mappings component.
 *
 * Shows every financial activity with a line to the GL account it is mapped to, so the activities that share
 * an account and the ones that are not mapped yet stand out. Selecting an activity shows its account.
 */
@Component({
  selector: 'mifosx-financial-activity-mappings',
  templateUrl: './financial-activity-mappings.component.html',
  styleUrls: ['./financial-activity-mappings.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FinancialActivityMappingsComponent implements AfterViewInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected configurationWizardService = inject(ConfigurationWizardService);
  private popoverService = inject(PopoverService);
  private breakpointObserver = inject(BreakpointObserver);
  private injector = inject(Injector);

  readonly rowHeight = ROW_HEIGHT;
  readonly linkWidth = LINK_WIDTH;
  readonly linkPath = linkPath;
  readonly filters: { value: MappingFilter; label: string }[] = [
    { value: 'ALL', label: 'labels.buttons.All' },
    { value: 'MAPPED', label: 'branchServices.configured' },
    { value: 'UNMAPPED', label: 'labels.text.Not configured' }
  ];

  readonly filterControl = new FormControl<MappingFilter>('ALL', { nonNullable: true });
  private readonly filter = toSignal(this.filterControl.valueChanges.pipe(map((filter) => filter ?? 'ALL')), {
    initialValue: 'ALL' as MappingFilter
  });

  private readonly mappings = signal<FinancialActivityMapping[]>([]);
  private readonly template = signal<FinancialActivityTemplate>({});
  private readonly allSections = computed(() => toSections(this.mappings(), this.template()));

  /** Account types with the activities that match the filter. */
  readonly sections = computed(() => filterSections(this.allSections(), this.filter()));

  /** Activities for each filter. */
  readonly counts = computed<Record<MappingFilter, number>>(() => {
    const activities = this.allSections().flatMap(({ groups }) => groups.flatMap((group) => group.activities));
    const mapped = activities.filter(({ mappingId }) => mappingId !== null).length;
    return { ALL: activities.length, MAPPED: mapped, UNMAPPED: activities.length - mapped };
  });

  /** ID of the activity shown in the details panel. */
  readonly selectedId = signal<number | null>(null);
  /** The selected activity and its account, unless the filter hides them. */
  readonly selected = computed(() => {
    for (const group of this.sections().flatMap(({ groups }) => groups)) {
      const item = group.activities.find(({ activity }) => activity.id === this.selectedId());
      if (item && group.account) {
        return { ...item, account: group.account };
      }
    }
    return null;
  });

  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

  /* Reference of define mapping button */
  @ViewChild('buttonDefineMapping') buttonDefineMapping: ElementRef<any>;
  /* Template for popover on define mapping button */
  @ViewChild('templateButtonDefineMapping') templateButtonDefineMapping: TemplateRef<any>;
  /* Reference of the map of activities */
  @ViewChild('activitiesMap') activitiesMap: ElementRef<HTMLElement>;
  /* Template for popover on the map of activities */
  @ViewChild('templateActivitiesMap') templateActivitiesMap: TemplateRef<any>;

  /**
   * Retrieves the mappings, and the template with all the financial activities, from `resolve`.
   */
  constructor() {
    // Clicking the selected chip clears the filter, which then selects All again.
    this.filterControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((filter) => {
      if (filter == null) {
        this.filterControl.setValue('ALL');
      }
    });

    this.route.data
      .pipe(takeUntilDestroyed())
      .subscribe(
        (data: {
          financialActivityAccounts?: FinancialActivityMapping[];
          financialActivityAccountsTemplate?: FinancialActivityTemplate;
        }) => {
          this.mappings.set(data.financialActivityAccounts ?? []);
          this.template.set(data.financialActivityAccountsTemplate ?? {});
        }
      );
  }

  /**
   * Shows the account of an activity, or hides it when it is already shown.
   * @param id ID of the financial activity.
   */
  toggleDetails(id: number): void {
    if (this.selectedId() === id) {
      this.selectedId.set(null);
      return;
    }
    this.selectedId.set(id);
    this.revealDetails();
  }

  /** Brings the details panel into view where it is below the map, out of sight of the activity that opened it. */
  private revealDetails(): void {
    if (!this.breakpointObserver.isMatched(STACKED_LAYOUT_QUERY)) {
      return;
    }
    afterNextRender(() => this.detailPanel()?.nativeElement.scrollIntoView({ block: 'nearest' }), {
      injector: this.injector
    });
  }

  /** Hides the details panel, and moves the keyboard focus from its Close button back to the activity. */
  closeDetails(): void {
    this.activitiesMap.nativeElement.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
    this.selectedId.set(null);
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
    if (this.configurationWizardService.showAccountsLinkedPage) {
      setTimeout(() => {
        this.showPopover(this.templateButtonDefineMapping, this.buttonDefineMapping.nativeElement, 'bottom', true);
      });
    }

    if (this.configurationWizardService.showAccountsLinkedList) {
      setTimeout(() => {
        this.showPopover(this.templateActivitiesMap, this.activitiesMap.nativeElement, 'top', true);
      });
    }
  }

  /**
   * Next Step (Migrate Opening Balances Accounting Page) Configuration Wizard.
   */
  nextStep() {
    this.configurationWizardService.showAccountsLinkedPage = false;
    this.configurationWizardService.showAccountsLinkedList = false;
    this.configurationWizardService.showMigrateOpeningBalances = true;
    this.router.navigate(['/accounting']);
  }

  /**
   * Previous Step (Accounts Linked Accounting Page) Configuration Wizard.
   */
  previousStep() {
    this.configurationWizardService.showAccountsLinkedPage = false;
    this.configurationWizardService.showAccountsLinkedList = false;
    this.configurationWizardService.showAccountsLinked = true;
    this.router.navigate(['/accounting']);
  }
}
