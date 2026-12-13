import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const folder = new URL('../maestro/flows/', import.meta.url);

function flowFiles(): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.yaml'))
    .sort();
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

function commands(flow: string, name: string): string[] {
  const lines = flow.split('\n');
  return lines.flatMap((line, index) => {
    if (!new RegExp(`^\\s*- ${name}\\b`).test(line)) {
      return [];
    }
    const rest = lines.slice(index + 1);
    const end = rest.findIndex((next) => next.trim() !== '' && indentOf(next) <= indentOf(line));
    return [[line, ...(end === -1 ? rest : rest.slice(0, end))].join('\n')];
  });
}

function copiesTheApp(flow: string): string[] {
  const launches = commands(flow, 'launchApp').filter(
    (launch) => !/\n\s+permissions:\n/.test(`${launch}\n`)
  );
  const everything = [...commands(flow, 'launchApp'), ...commands(flow, 'setPermissions')].filter(
    (command) => /\n\s+all:/.test(command)
  );
  return [...launches, ...everything, ...commands(flow, 'clearState')];
}

describe('copiesTheApp', () => {
  it('finds a launch without its permissions, which Maestro takes as all of them', () => {
    expect(copiesTheApp('- stopApp\n- launchApp\n- tapOn:\n    id: account\n')).toEqual([
      '- launchApp',
    ]);
    expect(copiesTheApp('- launchApp:\n    clearState: true\n- stopApp\n')).toEqual([
      '- launchApp:\n    clearState: true',
    ]);
  });

  it('finds a launch inside a runFlow, and a permission list that names all', () => {
    expect(
      copiesTheApp(
        '- runFlow:\n    commands:\n      - launchApp:\n          permissions:\n            all: allow\n'
      )
    ).toEqual(['      - launchApp:\n          permissions:\n            all: allow\n']);
    expect(copiesTheApp('- setPermissions:\n    permissions:\n      all: deny\n')).toEqual([
      '- setPermissions:\n    permissions:\n      all: deny\n',
    ]);
  });

  it('finds the clearState command, which resets all permissions', () => {
    expect(copiesTheApp('- clearState\n')).toEqual(['- clearState\n']);
  });

  it('accepts a launch that names its permissions', () => {
    expect(
      copiesTheApp(
        '- launchApp:\n    clearState: true\n    permissions:\n      notifications: allow\n- stopApp\n'
      )
    ).toEqual([]);
  });
});

describe('the screen test flows', () => {
  it('are found', () => {
    expect(flowFiles()).toContain('steps/start-clean.yaml');
  });

  it.each(flowFiles())(
    '%s names the permissions of every launch, so Maestro never copies the whole app off the phone',
    (name) => {
      expect(copiesTheApp(readFileSync(new URL(name, folder), 'utf8'))).toEqual([]);
    }
  );
});
