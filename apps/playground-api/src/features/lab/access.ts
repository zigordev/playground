import * as z from 'zod';

export const labSettings = {
  LAB_OPEN: z.stringbool().default(false),
  LAB_OWNER_EMAIL: z.email().optional(),
};

export interface LabSettings {
  readonly LAB_OPEN: boolean;
  readonly LAB_OWNER_EMAIL?: string | undefined;
}

export interface LabVisitor {
  readonly email: string;
  readonly emailVerified: boolean;
}

export type LabAccess = 'open' | 'owner';

export function labAccessOf(
  settings: LabSettings
): (visitor: LabVisitor | null | undefined) => LabAccess | undefined {
  const owner = settings.LAB_OWNER_EMAIL?.toLowerCase();
  return (visitor) => {
    if (visitor === null || visitor === undefined || !visitor.emailVerified) {
      return undefined;
    }
    if (settings.LAB_OPEN) {
      return 'open';
    }
    return owner !== undefined && visitor.email.toLowerCase() === owner ? 'owner' : undefined;
  };
}
