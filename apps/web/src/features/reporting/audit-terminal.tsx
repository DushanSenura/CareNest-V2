'use client';

import type { AuditEntry, ChainVerification } from '@carenest/types';
import { Button, TextField } from '@carenest/ui';
import { useEffect, useRef, useState } from 'react';
import { useUser } from '@/features/auth/session';
import { errorMessage, getData } from '@/lib/api';
import { HELP, parseCommand } from './terminal-commands';

const KEPT_LINES = 500;

const describe = (entry: AuditEntry) =>
  [
    entry.occurredAt,
    entry.severity.padEnd(8),
    entry.outcome.padEnd(7),
    entry.action,
    entry.actor?.email ?? 'system',
    `${entry.resourceType} ${entry.resourceId ?? ''}`,
  ].join('  ');

/** A read-only, keyboard-driven view of the audit log. */
export function AuditTerminal() {
  const { can } = useUser();
  const [lines, setLines] = useState(['Read-only audit view. Type help for commands.']);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const screen = useRef<HTMLPreElement>(null);
  useEffect(() => {
    screen.current?.scrollTo({ top: screen.current.scrollHeight });
  }, [lines]);

  const print = (more: string[]) => setLines((old) => [...old, ...more].slice(-KEPT_LINES));

  const run = async (line: string) => {
    const command = parseCommand(line);
    if (command.kind === 'clear') return setLines([]);
    print([`> ${line}`]);
    if (command.kind === 'help') return print(HELP);
    if (command.kind === 'error') return print([command.message]);
    setBusy(true);
    try {
      if (command.kind === 'verify') {
        if (!can('security.monitor')) return print(['Your role cannot verify the chain.']);
        const result = await getData<ChainVerification>('/audit-logs/verify');
        return print([
          result.brokenAt
            ? `FAILED at record ${result.brokenAt}. Investigate now.`
            : `All ${result.checked} records verify.`,
        ]);
      }
      if (command.kind !== 'query') return;
      const entries = await getData<AuditEntry[]>(
        `/audit-logs?${new URLSearchParams(command.params)}`,
      );
      // Oldest first, as a log reads.
      print(entries.length ? [...entries].reverse().map(describe) : ['No events.']);
    } catch (error) {
      print([errorMessage(error)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-w-0 gap-3">
      <pre
        ref={screen}
        role="log"
        aria-label="Audit terminal output"
        tabIndex={0}
        className="h-96 overflow-auto rounded-xl bg-slate-950 p-3 text-xs leading-5 text-slate-100"
      >
        {lines.join('\n')}
      </pre>
      <form
        method="post"
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim() || busy) return;
          void run(text.trim());
          setText('');
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label="Command"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={200}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <Button type="submit" loading={busy}>
          Run
        </Button>
      </form>
    </div>
  );
}
