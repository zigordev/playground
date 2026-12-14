import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { documentFile, renderOpenapi } from './openapi.ts';

describe('the committed OpenAPI file', () => {
  it('is the document the code describes. Run pnpm --dir apps/playground-api run openapi after a change', async () => {
    const committed: unknown = JSON.parse(readFileSync(documentFile, 'utf8'));

    expect(committed).toEqual(JSON.parse(await renderOpenapi()));
  });

  it('describes every endpoint, each with its operation id', async () => {
    const document = JSON.parse(await renderOpenapi()) as {
      paths: Record<string, Record<string, { operationId: string }>>;
    };
    const operations = Object.values(document.paths).flatMap((path) =>
      Object.values(path).map((operation) => operation.operationId)
    );

    expect(operations.sort()).toEqual([
      'answerLabRun',
      'countNotes',
      'createNote',
      'deleteNote',
      'getHello',
      'getMe',
      'getNote',
      'listLabFlags',
      'listLabRuns',
      'listNotes',
      'openLab',
      'registerDevice',
      'removeDevice',
      'sendLabEmail',
      'sendLabPush',
      'sendTestPush',
      'startLabRun',
      'stopLabRun',
      'tryLabRateLimit',
      'updateNote',
    ]);
  });
});
