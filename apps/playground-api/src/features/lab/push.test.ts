import { pushRequestSchema } from '@zigordev/notifications-events';
import { describe, expect, it } from 'vitest';
import { labFailingPushOf, labMadeUpToken, labPushOf, labPushTexts } from './push.ts';

const phone = {
  id: '0193a1b2-0000-7000-8000-00000000d001',
  platform: 'android',
  token: 'a-token-from-firebase',
} as const;

describe('the lab push', () => {
  it("goes to the person's phone in their language, with the product named, as a valid request", () => {
    const push = labPushOf(phone, 'es', 'Playground');

    expect(pushRequestSchema.parse(push)).toEqual(push);
    expect(push).toEqual({
      device: phone,
      title: labPushTexts.es.title,
      body: labPushTexts.es.body.replace('{{product}}', 'Playground'),
      data: {},
      tags: { template: 'lab-push', locale: 'es' },
    });
  });

  it('has every text in both languages, the body naming the product', () => {
    for (const texts of Object.values(labPushTexts)) {
      expect(texts.title).not.toBe('');
      expect(texts.body).toContain('{{product}}');
    }
    expect(Object.keys(labPushTexts)).toEqual(['en', 'es']);
  });
});

describe('the push that fails for good', () => {
  it('goes to an iPhone that does not exist, as a valid request', () => {
    const push = labFailingPushOf('en', 'Playground');

    expect(pushRequestSchema.parse(push)).toEqual(push);
    expect(push.device).toEqual({
      id: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      ),
      platform: 'ios',
      token: labMadeUpToken,
    });
    expect(push).toMatchObject({
      title: labPushTexts.en.title,
      tags: { template: 'lab-failing-push', locale: 'en' },
    });
  });

  it('names a new phone each time, so that no phone of a person is ever forgotten for it', () => {
    expect(labFailingPushOf('en', 'Playground').device.id).not.toBe(
      labFailingPushOf('en', 'Playground').device.id
    );
  });
});
