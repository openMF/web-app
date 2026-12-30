/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Custom Imports */
import { statusLabelKey, StatusLabelSource } from 'app/pipes/status-label.pipe';

/**
 * The kinds of rows. `unassigned` stands for what has no staff member, and `ungrouped` for the clients that
 * are not in a group: Fineract has no record for them, so they are rows of their own under each office.
 */
export type NavigationKind = 'office' | 'staff' | 'unassigned' | 'ungrouped' | 'center' | 'group' | 'client';

export type StatusTone = 'active' | 'pending' | 'overdue' | 'closed';

export interface NavigationStatus {
  label: string;
  tone: StatusTone;
}

export interface NavigationNode {
  kind: NavigationKind;
  id: number;
  /** Empty for the rows that have a translated label instead. */
  name: string;
  accountNo?: string;
  status?: NavigationStatus;
  /** How deep an office is below the first one. */
  depth?: number;
  /** What Fineract knows about the row. The lists only carry a part of it. */
  data?: any;
}

export interface NavigationSection {
  label?: string;
  nodes: NavigationNode[];
}

/** The clients that are not in a group are loaded in pages, as an office can have thousands of them. */
export interface ClientPaging {
  search: string;
  total: number;
  loading: boolean;
  /** Whether the last page asked for did not load. */
  failed?: boolean;
}

export interface NavigationColumn {
  /** The path of the row the column belongs to. */
  key: string;
  title: string;
  icon: string;
  sections: NavigationSection[];
  clients?: ClientPaging;
}

interface KindDescription {
  icon: string;
  label: string;
  /** The page of the record. */
  page?: (id: number) => (string | number)[];
}

export const NAVIGATION_KINDS: Record<NavigationKind, KindDescription> = {
  office: {
    icon: 'building',
    label: 'labels.inputs.Office',
    page: (id) => [
      '/organization/offices',
      id,
      'general'
    ]
  },
  staff: {
    icon: 'user-tie',
    label: 'labels.inputs.Staff',
    page: (id) => [
      '/organization/employees',
      id
    ]
  },
  unassigned: { icon: 'unlink', label: 'clientApproval.withoutStaff' },
  ungrouped: { icon: 'user', label: 'navigationExplorer.clientsWithoutGroup' },
  center: { icon: 'sitemap', label: 'labels.inputs.Center', page: (id) => [
      '/centers',
      id,
      'general'
    ] },
  group: { icon: 'users', label: 'labels.inputs.Group', page: (id) => [
      '/groups',
      id,
      'general'
    ] },
  client: { icon: 'user', label: 'labels.inputs.Client', page: (id) => [
      '/clients',
      id,
      'general'
    ] }
};

/** Identifies a row in the address of the page. */
export function segmentOf(node: Pick<NavigationNode, 'kind' | 'id'>): string {
  return `${node.kind}-${node.id}`;
}

export function toPathParam(path: NavigationNode[]): string {
  return path.map(segmentOf).join(',');
}

export function parsePathParam(param: string | null): string[] {
  return (param ?? '').split(',').filter((segment) => /^[a-z]+-\d+$/.test(segment));
}

export function findNode(column: NavigationColumn, segment: string): NavigationNode | undefined {
  return column.sections.flatMap((section) => section.nodes).find((node) => segmentOf(node) === segment);
}

/** Centers, groups and clients share their statuses, but Fineract sends them with different codes. */
export function memberStatus(status: StatusLabelSource | undefined): NavigationStatus | undefined {
  if (!status) {
    return undefined;
  }
  const code = status.code?.replace('groupingStatusType', 'clientStatusType');
  return { label: statusLabelKey('client', { ...status, code }), tone: statusTone(code) };
}

export function statusTone(code: string | null | undefined): StatusTone {
  if (/\.(active|overpaid|matured)$/.test(code ?? '')) {
    return 'active';
  }
  return /\.(pending|approved|submitted\.and\.pending\.approval|transfer\..+)$/.test(code ?? '') ? 'pending' : 'closed';
}

export function toOfficeNodes(offices: any[]): NavigationNode[] {
  const depthOf = (office: any) => (office.hierarchy ?? '.').split('.').filter(Boolean).length;
  const top = Math.min(...offices.map(depthOf));
  return offices.map((office) => ({
    kind: 'office',
    id: office.id,
    name: office.name,
    depth: depthOf(office) - top,
    data: office
  }));
}

export function toStaffNodes(staff: any[]): NavigationNode[] {
  return staff.map((member) => ({ kind: 'staff', id: member.id, name: member.displayName, data: member }));
}

/** Centers, groups or clients. */
export function toMemberNodes(kind: 'center' | 'group' | 'client', members: any[] | undefined): NavigationNode[] {
  return (members ?? []).map((member) => ({
    kind,
    id: member.id,
    name: member.displayName ?? member.name,
    accountNo: member.accountNo,
    status: memberStatus(member.status)
  }));
}

/** Keeps the rows whose name or account number has the text. */
export function filterSections(sections: NavigationSection[], text: string): NavigationSection[] {
  const search = text.trim().toLowerCase();
  if (!search) {
    return sections;
  }
  return sections
    .map((section) => ({
      ...section,
      nodes: section.nodes.filter((node) => [
          node.name,
          node.accountNo
        ].some((value) => value?.toLowerCase().includes(search)))
    }))
    .filter((section) => section.nodes.length);
}
