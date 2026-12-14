import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config.ts';

describe('the Next.js settings', () => {
  it('keep the browser console out of the dev log, which would reload every page forever', () => {
    expect(nextConfig.logging).toEqual({ browserToTerminal: false });
  });

  it('send every browser the title in the first HTML, so a refresh never leaves a page without one', () => {
    expect(nextConfig.htmlLimitedBots).toEqual(/.*/);
  });

  it('keep next dev from writing an AGENTS.md into the app and from asking npm for security notices', () => {
    expect(nextConfig.agentRules).toBe(false);
    expect(nextConfig.experimental?.agentUpgrade).toBe(false);
  });
});
