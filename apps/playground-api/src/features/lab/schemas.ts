import * as z from 'zod';

export const labSchema = z.object({
  access: z
    .enum(['open', 'owner'])
    .describe(
      'Why the lab is yours: open to every verified account on the laptop, or kept for the owner'
    ),
  signIn: z
    .array(z.enum(['email', 'passkey', 'google']))
    .describe('The ways to sign in that this API offers'),
});

export const labFlagSchema = z.object({
  key: z.string(),
  enabled: z
    .boolean()
    .describe(
      'Whether the flag is enabled in the file. A disabled flag answers the value of its default variant'
    ),
  variant: z.string().nullable().describe('The variant that answered, or null for the default'),
  value: z.union([z.boolean(), z.number(), z.string()]).describe('What the flag answers you'),
  removeBy: z.iso.date().nullable().describe('The day by which the flag must be gone'),
});

export const labFlagsSchema = z.object({
  flags: z.array(labFlagSchema),
});

export const labLimitedSchema = z.object({
  answeredAt: z.iso.datetime(),
});
