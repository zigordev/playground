import { describe, expect, it } from 'vitest';
import { spaceBelow } from './insets';

describe('spaceBelow', () => {
  it('lifts the end of a screen above the navigation bar on Android, which draws the app under it', () => {
    expect(spaceBelow(24, 48, 'android')).toBe(72);
  });

  it('keeps the plain space on Android when the phone shows no navigation bar', () => {
    expect(spaceBelow(24, 0, 'android')).toBe(24);
  });

  it('leaves the safe area to iOS, which adds it to a scroll view by itself', () => {
    expect(spaceBelow(24, 34, 'ios')).toBe(24);
  });
});
