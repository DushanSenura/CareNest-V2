/**
 * The audit terminal understands only the commands listed here. A command becomes a query of the
 * audit log API; nothing typed is ever executed as code, a shell command or a database query.
 */

export const HELP = [
  'tail [count]              newest events (up to 100)',
  'search <text>             events whose action or resource matches',
  'filter <field> <value>    field is category, outcome or severity',
  'user <account id>         events by one account',
  'resource <resource id>    events about one record',
  'verify                    check the integrity of the audit chain',
  'clear                     clear the screen',
  'help                      show this list',
];

export type Command =
  | { kind: 'help' | 'clear' | 'verify' }
  | { kind: 'query'; params: Record<string, string> }
  | { kind: 'error'; message: string };

const FILTERS: Record<string, RegExp> = {
  category: /^[A-Z_]+$/,
  outcome: /^(SUCCESS|FAILURE|DENIED)$/,
  severity: /^(INFO|WARNING|CRITICAL)$/,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const error = (message: string): Command => ({ kind: 'error', message });
const query = (params: Record<string, string>, size = '20'): Command => ({
  kind: 'query',
  params: { ...params, pageSize: size },
});

export function parseCommand(line: string): Command {
  const [name = '', ...rest] = line.trim().split(/\s+/);
  const text = rest.join(' ');
  switch (name) {
    case 'help':
    case 'clear':
    case 'verify':
      return rest.length ? error(`${name} takes nothing after it.`) : { kind: name };
    case 'tail': {
      if (!text) return query({});
      const count = Number(text);
      return Number.isInteger(count) && count >= 1 && count <= 100
        ? query({}, String(count))
        : error('Give a count from 1 to 100.');
    }
    case 'search':
      return text && text.length <= 100 ? query({ search: text }) : error('Give some text.');
    case 'filter': {
      const [field = '', value = ''] = rest;
      const rule = Object.hasOwn(FILTERS, field) ? FILTERS[field] : undefined;
      const wanted = value.toUpperCase();
      return rule && rest.length === 2 && rule.test(wanted)
        ? query({ [field]: wanted })
        : error('Use: filter category|outcome|severity <value>.');
    }
    case 'user':
      return UUID.test(text) ? query({ actorId: text }) : error('Give an account id.');
    case 'resource':
      return UUID.test(text) ? query({ resourceId: text }) : error('Give a record id.');
    default:
      return error(`Unknown command. Type help for the list.`);
  }
}
