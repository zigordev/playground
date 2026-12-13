import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import googleServices from '../plugins/google-services.cjs';

const appConfig = {
  name: 'Playground',
  slug: 'playground',
  android: { package: 'com.zigordev.playground' },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('googleServices', () => {
  it('leaves a build without the file as it is, so it has no push', () => {
    vi.stubEnv('GOOGLE_SERVICES_FILE', undefined);

    expect(googleServices(appConfig)).toBe(appConfig);
  });

  it('gives the Android build the Firebase file named in GOOGLE_SERVICES_FILE, by its full path', () => {
    vi.stubEnv('GOOGLE_SERVICES_FILE', 'firebase/google-services.json');

    expect(googleServices(appConfig)).toEqual({
      ...appConfig,
      android: {
        package: 'com.zigordev.playground',
        googleServicesFile: resolve('firebase/google-services.json'),
      },
    });
  });

  it('takes an empty value as no file', () => {
    vi.stubEnv('GOOGLE_SERVICES_FILE', '');

    expect(googleServices(appConfig)).toBe(appConfig);
  });
});
