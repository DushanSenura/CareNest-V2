'use client';

import type { SupplierDetail } from '@carenest/types';
import { Badge, Button, EmptyState } from '@carenest/ui';
import { supplierContractSchema, supplierProductSchema } from '@carenest/validation';
import { useState } from 'react';
import { z } from 'zod';
import { ActionButton, formSchema } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { RecordDocuments } from '@/components/forms/record-documents';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { PageTitle, Panel } from '@/features/platform/section';
import { formatDay, today } from '@/features/residents/shared';
import { humanise } from '@/lib/format';

export function SupplierView({ supplier }: { supplier: SupplierDetail }) {
  const { can } = useUser();
  const save = useSave();
  const manages = can('suppliers.manage');
  const [adding, setAdding] = useState<'product' | 'contract' | null>(null);
  const close = () => setAdding(null);
  const base = `/procurement/suppliers/${supplier.id}`;
  return (
    <>
      <PageTitle
        title={supplier.name}
        description={supplier.categories.join(', ') || 'No category recorded'}
      />
      <Panel
        title="Products"
        action={
          manages ? <Button onClick={() => setAdding('product')}>Add product</Button> : undefined
        }
      >
        {supplier.products.length === 0 ? (
          <EmptyState title="No products recorded" />
        ) : (
          <ul aria-label="Products" className="divide-y text-sm">
            {supplier.products.map((product) => (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  {product.name}
                  {product.supplierCode && ` · ${product.supplierCode}`}
                  {product.unitPrice && ` · ${product.currency} ${product.unitPrice}`}
                </span>
                {manages && (
                  <ActionButton
                    label="Remove"
                    name={product.name}
                    path={`${base}/products/${product.id}/removal`}
                    body={{}}
                    message="Product removed."
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        title="Contracts"
        action={
          manages ? <Button onClick={() => setAdding('contract')}>Add contract</Button> : undefined
        }
      >
        {supplier.contracts.length === 0 ? (
          <EmptyState title="No contracts recorded" />
        ) : (
          <ul aria-label="Contracts" className="divide-y text-sm">
            {supplier.contracts.map((contract) => (
              <li key={contract.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">
                    {contract.reference}: {contract.title}
                  </span>
                  <br />
                  {formatDay(contract.startsOn)} to{' '}
                  {contract.endsOn ? formatDay(contract.endsOn) : 'no end date'}
                  {contract.note && ` · ${contract.note}`}
                </span>
                <Badge>{humanise(contract.state)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <RecordDocuments
        documents={supplier.documents}
        uploadPath={`${base}/documents`}
        documentPath="/procurement/supplier-documents"
        manages={manages}
      />
      <Panel title="Transaction history">
        {supplier.history.length === 0 ? (
          <EmptyState title="Nothing bought from this supplier yet" />
        ) : (
          <ul aria-label="Transaction history" className="divide-y text-sm">
            {supplier.history.map((row) => (
              <li
                key={`${row.kind}-${row.id}`}
                className="flex flex-wrap justify-between gap-2 py-2"
              >
                <span>
                  {humanise(row.kind)} {row.reference} · {formatDay(row.date)} ·{' '}
                  {humanise(row.status)}
                </span>
                {row.amount && (
                  <span className="font-medium">
                    {row.currency} {row.amount}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {adding === 'product' && (
        <EntityDialog
          title="Add product"
          submitLabel="Save product"
          schema={formSchema(
            {
              name: z.string(),
              supplierCode: z.string(),
              unitPrice: z.number().nullable(),
              currency: z.string(),
            },
            supplierProductSchema,
          )}
          fields={[
            { name: 'name', label: 'Product' },
            { name: 'supplierCode', label: 'Supplier’s code' },
            { name: 'unitPrice', label: 'Price each', type: 'number' },
            { name: 'currency', label: 'Currency' },
          ]}
          defaults={{ name: '', supplierCode: '', unitPrice: null, currency: '' }}
          onSubmit={(body) => save('POST', `${base}/products`, body, 'Product added.')}
          onClose={close}
        />
      )}
      {adding === 'contract' && (
        <EntityDialog
          title="Add contract"
          submitLabel="Save contract"
          schema={formSchema(
            {
              reference: z.string(),
              title: z.string(),
              startsOn: z.string(),
              endsOn: z.string(),
              note: z.string(),
            },
            supplierContractSchema,
          )}
          fields={[
            { name: 'reference', label: 'Contract reference' },
            { name: 'title', label: 'What it covers' },
            { name: 'startsOn', label: 'Starts', type: 'date' },
            { name: 'endsOn', label: 'Ends', type: 'date' },
            { name: 'note', label: 'Note', type: 'textarea' },
          ]}
          defaults={{ reference: '', title: '', startsOn: today(), endsOn: '', note: '' }}
          onSubmit={(body) => save('POST', `${base}/contracts`, body, 'Contract added.')}
          onClose={close}
        />
      )}
    </>
  );
}
