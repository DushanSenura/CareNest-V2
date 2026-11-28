/** A compact set of labelled counts. */
export function Figures({ items }: { items: [label: string, value: number][] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col-reverse rounded-lg bg-primary/5 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
