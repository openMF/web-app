/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { RepaymentSchedule, RepaymentSchedulePeriod } from 'app/loans/models/loan-account.model';

import { ScheduleVatCategory } from 'app/loans/models/loan-schedule-vat.model';

export interface ScheduleColumn {
  id: string;
  label: string;
  groupLabel?: string;
  periodAmount?: keyof RepaymentSchedulePeriod;
  totalAmount?: keyof RepaymentSchedule;
  category?: ScheduleVatCategory;
  vat?: boolean;
}

interface HeaderGroup {
  id: string;
  label: string;
  columns: ScheduleColumn[];
}

export function scheduleTable(schedule: RepaymentSchedule | null) {
  const ordinaryInterest: HeaderGroup = {
    id: 'ordinary-interest',
    label: extract('repaymentSchedule.ordinaryInterest'),
    columns: [
      {
        id: 'interest',
        category: 'ordinaryInterest',
        label: extract('labels.inputs.Interest'),
        periodAmount: 'interestOriginalDue',
        totalAmount: 'totalInterestCharged'
      },
      { id: 'interestVat', category: 'ordinaryInterest', vat: true, label: extract('repaymentSchedule.vat') }
    ]
  };
  const fees: HeaderGroup = {
    id: 'fees-group',
    label: extract('labels.inputs.Fees'),
    columns: [
      {
        id: 'fees',
        category: 'fees',
        label: extract('labels.inputs.Fees'),
        periodAmount: 'feeChargesDue',
        totalAmount: 'totalFeeChargesCharged'
      },
      { id: 'feeVat', category: 'fees', vat: true, label: extract('repaymentSchedule.vat') }
    ]
  };
  const lateInterest: HeaderGroup = {
    id: 'late-interest',
    label: extract('repaymentSchedule.lateInterest'),
    columns: [
      { id: 'lateInterest', category: 'lateInterest', label: extract('labels.inputs.Interest') },
      { id: 'lateInterestVat', category: 'lateInterest', vat: true, label: extract('repaymentSchedule.vat') }
    ]
  };
  const totals: ScheduleColumn[] = [
    {
      id: 'due',
      label: extract('labels.inputs.Due'),
      periodAmount: 'totalDueForPeriod',
      totalAmount: 'totalRepaymentExpected'
    },
    {
      id: 'paid',
      label: extract('labels.inputs.Paid'),
      periodAmount: 'totalPaidForPeriod',
      totalAmount: 'totalRepayment'
    },
    {
      id: 'inadvance',
      label: extract('labels.inputs.In advance'),
      periodAmount: 'totalPaidInAdvanceForPeriod',
      totalAmount: 'totalPaidInAdvance'
    },
    {
      id: 'late',
      label: extract('labels.inputs.Late'),
      periodAmount: 'totalPaidLateForPeriod',
      totalAmount: 'totalPaidLate'
    }
  ];
  if ((schedule?.totalWaived ?? 0) > 0 || schedule?.periods?.some((period) => (period.totalWaivedForPeriod ?? 0) > 0)) {
    totals.push({
      id: 'waived',
      label: extract('labels.inputs.Waived'),
      periodAmount: 'totalWaivedForPeriod',
      totalAmount: 'totalWaived'
    });
  }
  totals.push({
    id: 'outstanding',
    label: extract('labels.inputs.Outstanding'),
    periodAmount: 'totalOutstandingForPeriod',
    totalAmount: 'totalOutstanding'
  });

  const subgroups = [
    ordinaryInterest,
    fees,
    lateInterest
  ];
  for (const group of subgroups) {
    for (const column of group.columns) {
      column.groupLabel = group.label;
    }
  }

  const groups: HeaderGroup[] = [
    {
      id: 'installment',
      label: extract('repaymentSchedule.installment'),
      columns: [
        { id: 'number', label: '#' },
        { id: 'days', label: extract('labels.inputs.Days') },
        { id: 'date', label: extract('labels.inputs.Due Date') },
        { id: 'paiddate', label: extract('labels.inputs.Paid Date') }
      ]
    },
    {
      id: 'balance',
      label: extract('labels.inputs.Balance'),
      columns: [
        {
          id: 'balanceOfLoan',
          label: extract('repaymentSchedule.loanBalance'),
          periodAmount: 'principalLoanBalanceOutstanding'
        }
      ]
    },
    {
      id: 'cost',
      label: extract('labels.inputs.Total Cost of Loan'),
      columns: [
        {
          id: 'principalDue',
          label: extract('labels.inputs.Principal'),
          periodAmount: 'principalDue',
          totalAmount: 'totalPrincipalExpected'
        },
        ...subgroups.flatMap((group) => group.columns),
        {
          id: 'penalties',
          category: 'otherPenalties',
          label: extract('labels.inputs.Penalties'),
          periodAmount: 'penaltyChargesDue',
          totalAmount: 'totalPenaltyChargesCharged'
        }
      ]
    },
    { id: 'totals', label: extract('labels.inputs.Installment Totals'), columns: totals }
  ];
  const columns = groups.flatMap((group) => group.columns);
  const subheader = columns.flatMap((column) => {
    if (!column.groupLabel) {
      return [column.id];
    }
    const group = subgroups.find(({ label }) => label === column.groupLabel);
    return group.columns[0] === column ? [group.id] : [];
  });

  return {
    columns,
    groups,
    subgroups,
    groupIds: groups.map(({ id }) => id),
    subheader,
    breakdownColumns: columns.filter(({ groupLabel }) => groupLabel).map(({ id }) => id),
    displayedColumns: columns.map(({ id }) => id)
  };
}
