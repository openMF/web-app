/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
  viewChildren
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** rxjs Imports */
import { EMPTY, forkJoin, from, merge, Observable, of, Subject } from 'rxjs';
import { catchError, concatMap, distinctUntilChanged, map, switchMap, takeUntil, takeWhile, tap } from 'rxjs/operators';

/** Custom Imports */
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from '../../environments/environment';
import { NavigationColumnComponent, ROWS_STEP } from './navigation-column/navigation-column.component';
import { NavigationDetailsComponent } from './navigation-details/navigation-details.component';
import {
  findNode,
  NAVIGATION_KINDS,
  NavigationColumn,
  NavigationNode,
  NavigationSection,
  parsePathParam,
  segmentOf,
  toMemberNodes,
  toOfficeNodes,
  toPathParam,
  toStaffNodes
} from './navigation-tree';
import { NavigationService } from './navigation.service';

/** An open row with everything Fineract knows about it, and the list of what is under it. */
interface LoadedNode {
  node: NavigationNode;
  column?: Pick<NavigationColumn, 'title' | 'icon' | 'sections' | 'clients'>;
}

/**
 * Navigation component.
 *
 * Shows the offices, their staff, centers, groups and clients as lists side by side. A click on a row opens
 * the next list and the details of the row. The address of the page keeps the open rows, so the page can be
 * reloaded or shared, and the back button of the browser goes back one step.
 */
@Component({
  selector: 'mifosx-navigation',
  templateUrl: './navigation.component.html',
  styleUrls: ['./navigation.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    NavigationColumnComponent,
    NavigationDetailsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NavigationComponent {
  private authenticationService = inject(AuthenticationService);
  private navigationService = inject(NavigationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly kinds = NAVIGATION_KINDS;
  readonly segmentOf = segmentOf;

  /** The open rows, from the office down. */
  readonly path = signal<NavigationNode[]>([]);
  /** The lists that are loaded: the offices, then one for each open row that has something under it. */
  readonly columns = signal<NavigationColumn[]>([
    {
      key: '',
      title: 'labels.heading.Offices',
      icon: 'building',
      sections: [{ nodes: toOfficeNodes(this.route.snapshot.data['offices'] ?? []) }]
    }
  ]);
  /** Whether the last open row is loaded. */
  readonly state = signal<'ready' | 'loading' | 'failed'>('ready');

  readonly current = computed(() => this.path().at(-1));
  /** The list of the last open row, once it is loaded. */
  readonly currentColumn = computed(() => (this.path().length ? this.columns()[this.path().length] : undefined));
  readonly waitingForColumn = computed(() => this.state() !== 'ready' && this.current()?.kind !== 'client');

  private readonly retried = new Subject<void>();
  private readonly clientsRequested = new Subject<{ search: string; offset: number }>();
  /** The list of clients is gone, so what is still loading for it must not end up in the next one. */
  private readonly clientsClosed = new Subject<void>();

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly columnComponents = viewChildren(NavigationColumnComponent);
  /** The list to focus once it is loaded, for the users of the keyboard. */
  private columnToFocus: number | null = null;

  constructor() {
    const pathParam = this.route.queryParamMap.pipe(
      map((params) => params.get('path')),
      distinctUntilChanged()
    );
    // The address can have more rows than the ones that are open, when one of them failed.
    merge(pathParam, this.retried.pipe(map(() => this.route.snapshot.queryParamMap.get('path'))))
      .pipe(
        switchMap((param) => this.follow(parsePathParam(param))),
        takeUntilDestroyed()
      )
      .subscribe();

    this.clientsRequested
      .pipe(
        switchMap(({ search, offset }) => this.loadClients(search, offset)),
        takeUntilDestroyed()
      )
      .subscribe();

    afterRenderEffect(() => {
      const columns = this.columnComponents();
      this.path();
      const scroller = this.scroller().nativeElement;
      const isRtl = getComputedStyle(scroller).direction === 'rtl';
      scroller.scrollTo?.({ left: isRtl ? -scroller.scrollWidth : scroller.scrollWidth, behavior: 'smooth' });
      if (this.columnToFocus !== null && columns.length > this.columnToFocus) {
        columns[this.columnToFocus].focus();
        this.columnToFocus = null;
      }
    });
  }

  /** Opens a row of a list, in place of the rows that were open from that list on. */
  open(columnIndex: number, node: NavigationNode) {
    this.columnToFocus = null;
    this.goTo([
      ...this.path().slice(0, columnIndex),
      node
    ]);
  }

  /** Closes the open rows after the first ones. */
  backTo(length: number) {
    this.goTo(this.path().slice(0, length));
  }

  retry() {
    this.retried.next();
  }

  /** Moves the focus to the list beside, and opens the row first when it is not open yet. */
  move(columnIndex: number, { to, node }: { to: 'next' | 'previous'; node: NavigationNode }) {
    if (to === 'previous') {
      this.columnComponents()[columnIndex - 1]?.focus();
      return;
    }
    const openNode = this.path()[columnIndex];
    if (openNode && segmentOf(openNode) === segmentOf(node)) {
      this.columnComponents()[columnIndex + 1]?.focus();
      return;
    }
    this.open(columnIndex, node);
    this.columnToFocus = node.kind === 'client' ? null : columnIndex + 1;
  }

  searchClients(search: string) {
    this.clientsRequested.next({ search, offset: 0 });
  }

  loadMoreClients(column: NavigationColumn) {
    this.clientsRequested.next({ search: column.clients.search, offset: column.sections[0].nodes.length });
  }

  private goTo(path: NavigationNode[]) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { path: path.length ? toPathParam(path) : null },
      queryParamsHandling: 'merge'
    });
  }

  /** Opens the rows of the address one after the other, and keeps the ones that are already open. */
  private follow(segments: string[]): Observable<unknown> {
    const kept = this.countLoaded(segments);
    this.path.update((path) => path.slice(0, kept));
    this.columns.update((columns) => columns.slice(0, kept + 1));
    if (!this.columns().some(({ clients }) => clients)) {
      this.clientsClosed.next();
    }
    this.state.set('ready');
    return from(segments.slice(kept)).pipe(
      concatMap((segment) => this.followOne(segment)),
      takeWhile(Boolean)
    );
  }

  private countLoaded(segments: string[]): number {
    const path = this.path();
    const isLoaded = (node: NavigationNode | undefined, index: number) =>
      node && (node.kind === 'client' ? !!node.data : !!this.columns()[index + 1]);
    const firstNew = segments.findIndex(
      (segment, index) => !isLoaded(path[index], index) || segmentOf(path[index]) !== segment
    );
    return firstNew === -1 ? segments.length : firstNew;
  }

  /** Opens one more row. Emits whether it worked, as the rows after it are under it. */
  private followOne(segment: string): Observable<boolean> {
    const column = this.columns()[this.path().length];
    const found = column && (findNode(column, segment) ?? this.toClientOfOtherPage(column, segment));
    if (!found) {
      return of(false);
    }
    this.path.update((path) => [
      ...path,
      found
    ]);
    this.state.set('loading');
    return this.load(found).pipe(
      tap(({ node, column: next }) => {
        this.path.update((path) => [
          ...path.slice(0, -1),
          node
        ]);
        if (next) {
          this.columns.update((columns) => [
            ...columns,
            { key: toPathParam(this.path()), ...next }
          ]);
        }
        this.state.set('ready');
      }),
      map(() => true),
      catchError(() => {
        this.state.set('failed');
        return of(false);
      })
    );
  }

  /** A client in the address may be on a page of the list that is not loaded. */
  private toClientOfOtherPage(column: NavigationColumn, segment: string): NavigationNode | undefined {
    const [
      kind,
      id
    ] = segment.split('-');
    return column.clients && kind === 'client' ? { kind, id: Number(id), name: '' } : undefined;
  }

  private load(node: NavigationNode): Observable<LoadedNode> {
    const officeId = this.path()[0].id;
    switch (node.kind) {
      case 'office':
        return this.loadOffice(node);
      case 'staff':
        return this.loadCentersAndGroups(node, { staffId: node.id });
      case 'unassigned':
        return this.loadCentersAndGroups(node, { officeId });
      case 'ungrouped':
        return this.navigationService.getClientsWithoutGroup(officeId, 0, ROWS_STEP, '').pipe(
          map((page: any) => ({
            node,
            column: {
              title: 'labels.heading.Clients',
              icon: NAVIGATION_KINDS.client.icon,
              sections: [{ nodes: toMemberNodes('client', page.pageItems) }],
              clients: { search: '', total: page.totalFilteredRecords, loading: false }
            }
          }))
        );
      case 'center':
        return this.navigationService.getCenter(node.id).pipe(
          map((center: any) => ({
            node: { ...node, data: center },
            column: this.can('READ_GROUP')
              ? {
                  title: 'labels.heading.Groups',
                  icon: NAVIGATION_KINDS.group.icon,
                  sections: [{ nodes: toMemberNodes('group', center.groupMembers) }]
                }
              : emptyColumn('labels.heading.Groups', NAVIGATION_KINDS.group.icon)
          }))
        );
      case 'group':
        return this.navigationService.getGroup(node.id).pipe(
          map((group: any) => ({
            node: { ...node, data: group },
            column: this.can('READ_CLIENT')
              ? {
                  title: 'labels.heading.Clients',
                  icon: NAVIGATION_KINDS.client.icon,
                  sections: [{ nodes: toMemberNodes('client', group.clientMembers) }]
                }
              : emptyColumn('labels.heading.Clients', NAVIGATION_KINDS.client.icon)
          }))
        );
      case 'client':
        return this.navigationService
          .getClient(node.id)
          .pipe(map((client: any) => ({ node: { ...node, name: client.displayName, data: client } })));
    }
  }

  private loadOffice(node: NavigationNode): Observable<LoadedNode> {
    const others: NavigationNode[] = [];
    if (this.can('READ_CENTER') || this.can('READ_GROUP')) {
      others.push({ kind: 'unassigned', id: node.id, name: '' });
    }
    if (this.can('READ_CLIENT')) {
      others.push({ kind: 'ungrouped', id: node.id, name: '' });
    }
    const staff = this.can('READ_STAFF') ? this.navigationService.getEmployees(node.id) : of([]);
    return staff.pipe(
      map((members: any[]) => ({
        node,
        column: {
          title: 'labels.inputs.Staff',
          icon: NAVIGATION_KINDS.staff.icon,
          sections: [
            { nodes: toStaffNodes(members) },
            { label: 'labels.inputs.Unassigned', nodes: others }
          ]
        }
      }))
    );
  }

  /** The centers of a staff member and the groups outside of them, or those of an office that have no staff. */
  private loadCentersAndGroups(
    node: NavigationNode,
    owner: { staffId: number } | { officeId: number }
  ): Observable<LoadedNode> {
    const ofOwner = (members: any[]) => ('staffId' in owner ? members : members.filter((member) => !member.staffId));
    return forkJoin([
      this.can('READ_CENTER') ? this.navigationService.getCenters(owner) : of([]),
      this.can('READ_GROUP') ? this.navigationService.getGroupsWithoutCenter(owner) : of([])
    ]).pipe(
      map(
        ([
          centers,
          groups
        ]) => {
          const sections: NavigationSection[] = [
            { label: 'labels.heading.Centers', nodes: toMemberNodes('center', ofOwner(centers)) },
            { label: 'navigationExplorer.groupsWithoutCenter', nodes: toMemberNodes('group', ofOwner(groups)) }
          ];
          return { node, column: { title: 'labels.text.Groups & Centers', icon: 'sitemap', sections } };
        }
      )
    );
  }

  /** Loads a page of the clients that are not in a group, and adds it to the list or starts the list again. */
  private loadClients(search: string, offset: number): Observable<unknown> {
    const column = this.columns().find(({ clients }) => clients);
    if (!column) {
      return EMPTY;
    }
    const update = (change: (column: NavigationColumn) => Partial<NavigationColumn>) =>
      this.columns.update((columns) =>
        columns.map((other) => (other.key === column.key ? { ...other, ...change(other) } : other))
      );
    update(({ clients }) => ({ clients: { ...clients, loading: true, failed: false } }));
    return this.navigationService.getClientsWithoutGroup(this.path()[0].id, offset, ROWS_STEP, search).pipe(
      tap((page: any) =>
        update(({ sections }) => ({
          sections: [
            {
              nodes: [
                ...(offset ? sections[0].nodes : []),
                ...toMemberNodes('client', page.pageItems)
              ]
            }
          ],
          clients: { search, total: page.totalFilteredRecords, loading: false }
        }))
      ),
      catchError(() => {
        // The rows of the previous search are not an answer to this one.
        update(({ sections, clients }) => ({
          sections: offset ? sections : [{ nodes: [] }],
          clients: { search, total: offset ? clients.total : 0, loading: false, failed: true }
        }));
        return EMPTY;
      }),
      takeUntil(this.clientsClosed)
    );
  }

  /** Same rules as the `mifosxHasPermission` directive. */
  private can(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return [
      'ALL_FUNCTIONS',
      'ALL_FUNCTIONS_READ',
      permission
    ].some((granted) => permissions.includes(granted));
  }
}

function emptyColumn(title: string, icon: string): LoadedNode['column'] {
  return { title, icon, sections: [] };
}
