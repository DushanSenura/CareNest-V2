'use client';

import type { StockMovementEntry } from '@carenest/types';
import { STOCK_MOVEMENT_KINDS } from '@carenest/validation';
import { useState } from 'react';
import { ResourceList } from '@/components/tables/resource-list';
import { RequireAccess } from '@/features/auth/require-access';
import { choices, FilterSelect } from '@/features/residents/shared';
import { formatDateTime, humanise } from '@/lib/format';

function Movements() {
  const [kind, setKind] = useState('');
  return (
    <ResourceList<StockMovementEntry>
      title="Stock movements"
      path="medication/movements"
      searchLabel="Search by medicine or batch number"
      filters={{ kind }}
      filterControls={
        <FilterSelect
          label="Movement"
          value={kind}
          onChange={setKind}
          all="Every movement"
          options={choices(STOCK_MOVEMENT_KINDS)}
        />
      }
      renderItem={(item) => (
        <article className="grid w-full gap-1 text-sm">
          <h2 className="font-medium">
            {humanise(item.kind)} {item.quantity > 0 ? '+' : ''}
            {item.quantity} {item.unit} · {item.medication}
          </h2>
          <p className="text-muted-foreground">
            Batch {item.batchNumber} · {item.facility.name} · balance {item.balanceAfter}
          </p>
          <p className="text-muted-foreground">
            {item.by} · {formatDateTime(item.at)}
            {item.reason && ` · ${item.reason}`}
          </p>
        </article>
      )}
    />
  );
}

export default function StockMovementsPage() {
  return (
    <RequireAccess anyOf={['medication_stock.read']}>
      <Movements />
    </RequireAccess>
  );
}
