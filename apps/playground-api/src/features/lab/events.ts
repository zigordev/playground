import { defineEvent } from '@zigordev/events';
import * as z from 'zod';

export const labUnknownEvent = defineEvent({
  type: 'lab.unknown',
  version: 1,
  schema: z.object({ askedAt: z.iso.datetime() }),
});
