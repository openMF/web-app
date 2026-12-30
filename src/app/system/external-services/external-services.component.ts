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
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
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
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Services */
import { SystemService } from '../system.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import {
  EXTERNAL_SERVICE_REGISTRY,
  ExternalServiceConfiguration,
  getVisibleExternalServices
} from './external-services.config';
import {
  ExternalServiceProperty,
  STATUS_ICONS,
  STATUS_LABELS,
  ServiceSetup,
  StatusFilter,
  describeSetup
} from './external-service-presentation';

/** Where the details panel is below the services, as in the styles. */
export const STACKED_LAYOUT_QUERY = '(max-width: 1100px)';

/** A service with its settings, once they are loaded. */
export interface ServiceCard {
  service: ExternalServiceConfiguration;
  setup: ServiceSetup | null;
  failed: boolean;
}

/**
 * External Services component.
 *
 * Shows how far each external service is set up, and a panel with the settings of the selected one.
 */
@Component({
  selector: 'mifosx-external-services',
  templateUrl: './external-services.component.html',
  styleUrls: ['./external-services.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MatChipListbox,
    MatChipOption,
    MatIconButton,
    MatProgressBar,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExternalServicesComponent implements OnInit {
  private readonly authenticationService = inject(AuthenticationService);
  private readonly systemService = inject(SystemService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly breakpointObserver = inject(BreakpointObserver);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly detailPanel = viewChild<ElementRef<HTMLElement>>('detailPanel');

  readonly statuses: StatusFilter[] = [
    'ALL',
    'COMPLETE',
    'INCOMPLETE',
    'NOT_CONFIGURED'
  ];
  readonly statusLabels = STATUS_LABELS;
  readonly statusIcons = STATUS_ICONS;

  readonly statusControl = new FormControl<StatusFilter>('ALL', { nonNullable: true });
  // Clicking the selected chip clears the filter, which shows every status.
  private readonly status = toSignal(this.statusControl.valueChanges.pipe(map((status) => status ?? 'ALL')), {
    initialValue: 'ALL' as StatusFilter
  });

  /** The services the user can see. */
  readonly cards = signal<ServiceCard[]>(
    getVisibleExternalServices(
      EXTERNAL_SERVICE_REGISTRY,
      {},
      this.authenticationService.getCredentials()?.permissions ?? [],
      environment.productionModeEnableRBAC
    ).map((service): ServiceCard => ({ service, setup: null, failed: false }))
  );

  /** Services of each status. A service counts once its settings are loaded. */
  readonly statusCounts = computed<Record<StatusFilter, number>>(() => {
    const counts: Record<StatusFilter, number> = { ALL: 0, COMPLETE: 0, INCOMPLETE: 0, NOT_CONFIGURED: 0 };
    this.cards().forEach(({ setup }) => {
      counts.ALL++;
      if (setup) {
        counts[setup.status]++;
      }
    });
    return counts;
  });

  readonly filteredCards = computed(() =>
    this.cards().filter(({ setup }) => this.status() === 'ALL' || setup?.status === this.status())
  );

  /** ID of the service shown in the details panel. */
  readonly selectedId = signal<string | null>(null);
  /** The selected service, unless the filter hides it. */
  readonly selectedCard = computed(
    () => this.filteredCards().find(({ service }) => service.id === this.selectedId()) ?? null
  );

  constructor() {
    this.statusControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((status) => {
      if (status == null) {
        this.statusControl.setValue('ALL');
      }
    });
  }

  /** Loads the settings of every service. */
  ngOnInit(): void {
    this.cards().forEach(({ service }) => this.loadSetup(service));
  }

  /**
   * Loads the settings of a service. Each service loads on its own, so one that fails does not hide the others.
   * @param service The service.
   */
  loadSetup(service: ExternalServiceConfiguration): void {
    this.updateCard(service.id, { setup: null, failed: false });
    this.systemService
      .getExternalConfiguration(service.configurationName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (properties: ExternalServiceProperty[]) =>
          this.updateCard(service.id, { setup: describeSetup(service, properties) }),
        // The error handler shows the error. The panel offers to try again.
        error: () => this.updateCard(service.id, { failed: true })
      });
  }

  /**
   * Shows the settings of a service, or hides them when they are already shown.
   * @param id ID of the service.
   */
  toggleDetails(id: string): void {
    if (this.selectedId() === id) {
      this.selectedId.set(null);
      return;
    }
    this.selectedId.set(id);
    this.revealDetails();
  }

  /** Brings the details panel into view where it is below the services, out of sight of the card that opened it. */
  private revealDetails(): void {
    if (!this.breakpointObserver.isMatched(STACKED_LAYOUT_QUERY)) {
      return;
    }
    afterNextRender(() => this.detailPanel()?.nativeElement.scrollIntoView({ block: 'nearest' }), {
      injector: this.injector
    });
  }

  /** Hides the details panel, and moves the keyboard focus from its Close button back to the card. */
  closeDetails(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.services-card-selected')?.focus();
    this.selectedId.set(null);
  }

  private updateCard(id: string, change: Partial<ServiceCard>): void {
    this.cards.update((cards) => cards.map((card) => (card.service.id === id ? { ...card, ...change } : card)));
  }
}
