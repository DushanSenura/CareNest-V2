import { CalendarDays, HeartPulse, Users } from 'lucide-react';

const FEATURES = [
  { label: 'Resident Management', icon: Users },
  { label: 'Care & Health Records', icon: HeartPulse },
  { label: 'Staff & Operations', icon: CalendarDays },
];

/** Icon beside the label when the column is wide enough, above it when it is not. */
export function LoginFeatures() {
  return (
    <div className="@container w-full tiny:hidden">
      <ul className="grid grid-cols-3 divide-x divide-white/20">
        {FEATURES.map(({ label, icon: Icon }, index) => (
          <li
            key={label}
            className="group flex animate-rise flex-col items-center gap-1.5 px-1.5 text-center first:pl-0 last:pr-0 @min-[30rem]:flex-row @min-[30rem]:gap-3 @min-[30rem]:px-3 @min-[30rem]:text-left"
            style={{ animationDelay: `${300 + index * 60}ms` }}
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/10 transition-[background-color,transform] duration-150 group-hover:-translate-y-0.5 group-hover:bg-white/20 @min-[40rem]:size-14 short:size-10">
              <Icon aria-hidden className="size-5 @min-[40rem]:size-7" />
            </span>
            <span className="text-xs leading-snug text-balance @min-[30rem]:text-[0.8125rem] @min-[40rem]:text-base">
              {label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
