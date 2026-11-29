import { describe, expect, it } from 'vitest';
import { parseCommand } from './terminal-commands';

const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

describe('audit terminal commands', () => {
  it('turns known commands into audit queries', () => {
    expect(parseCommand('tail')).toEqual({ kind: 'query', params: { pageSize: '20' } });
    expect(parseCommand(' tail 5 ')).toEqual({ kind: 'query', params: { pageSize: '5' } });
    expect(parseCommand('filter outcome denied')).toEqual({
      kind: 'query',
      params: { outcome: 'DENIED', pageSize: '20' },
    });
    expect(parseCommand(`user ${id}`)).toMatchObject({ params: { actorId: id } });
    expect(parseCommand(`resource ${id}`)).toMatchObject({ params: { resourceId: id } });
    expect(parseCommand('verify')).toEqual({ kind: 'verify' });
  });

  it.each([
    'rm -rf /',
    'select * from users',
    'cat .env',
    'tail 1000',
    'filter constructor x',
    'filter outcome DENIED extra',
    'user admin',
    'clear; ls',
    '',
  ])('refuses %j', (line) => {
    expect(parseCommand(line).kind).toBe('error');
  });

  it('passes search text only as a search value', () => {
    expect(parseCommand("search '; drop table")).toEqual({
      kind: 'query',
      params: { search: "'; drop table", pageSize: '20' },
    });
  });
});
