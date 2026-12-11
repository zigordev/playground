import { createHash } from 'node:crypto';
import { type Mailbox, mailboxSchema } from '@zigordev/notifications-events';

export function requestIdOf(app: string, key: string): string {
  const bytes = createHash('sha256').update(`${app}\n${key}`).digest().subarray(0, 16);
  bytes.writeUInt8(0x80 | (bytes.readUInt8(6) & 0x0f), 6);
  bytes.writeUInt8(0x80 | (bytes.readUInt8(8) & 0x3f), 8);
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

export function recipientOf(email: string, name: string): Mailbox {
  const named = mailboxSchema.safeParse({ email, name });
  return named.success ? named.data : { email };
}
