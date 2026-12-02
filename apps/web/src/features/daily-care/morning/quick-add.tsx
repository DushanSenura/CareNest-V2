'use client';

import type { MorningView } from '@carenest/types';
import { Button, Dialog, DialogContent } from '@carenest/ui';
import { categoryInfo, type DailyCategoryKey } from '@carenest/validation';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { EntryForm } from '@/features/daily-reports/entry-form';
import { useReport } from '@/features/daily-reports/shared';
import { Loaded } from '@/features/platform/section';
import { errorMessage } from '@/lib/api';

/** The observations that may happen several times a day, recorded once for the whole day. */
export const OBSERVATIONS: DailyCategoryKey[] = [
  'HYDRATION',
  'NUTRITION',
  'ELIMINATION',
  'PERSONAL_CARE',
  'MOBILITY',
  'SKIN',
  'WELLBEING',
  'SYMPTOMS',
  'SAFETY',
];

export interface Addition {
  category: DailyCategoryKey | null;
  preset?: Record<string, string>;
}

function Form({
  reportId,
  category,
  preset,
  onClose,
}: {
  reportId: string;
  category: DailyCategoryKey;
  preset?: Record<string, string>;
  onClose: () => void;
}) {
  const report = useReport(reportId);
  const queryClient = useQueryClient();
  return (
    <Loaded query={report}>
      {(data) => (
        <EntryForm
          report={data}
          category={category}
          preset={preset}
          onDone={() => {
            void queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
            onClose();
          }}
        />
      )}
    </Loaded>
  );
}

export function QuickAdd({
  view,
  addition,
  ensureReport,
  onClose,
}: {
  view: MorningView;
  addition: Addition;
  ensureReport: () => Promise<string>;
  onClose: () => void;
}) {
  const [category, setCategory] = useState(addition.category);
  const [reportId, setReportId] = useState(view.report?.id ?? null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!reportId) {
      ensureReport()
        .then(setReportId)
        .catch((error: unknown) => setProblem(errorMessage(error)));
    }
  }, [ensureReport, reportId]);
  return (
    <Dialog open onOpenChange={(shown) => !shown && onClose()}>
      <DialogContent
        title={category ? categoryInfo(category).title : 'Add observation'}
        description={`${view.resident.name}. It is kept once, in today’s report.`}
      >
        {problem && <p role="alert">{problem}</p>}
        {!category ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {OBSERVATIONS.map((key) => (
              <li key={key}>
                <Button
                  variant="secondary"
                  className="w-full justify-start"
                  onClick={() => setCategory(key)}
                >
                  {categoryInfo(key).title}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          reportId && (
            <Form
              reportId={reportId}
              category={category}
              preset={addition.preset}
              onClose={onClose}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  );
}
