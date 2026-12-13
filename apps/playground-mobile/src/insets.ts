export function spaceBelow(space: number, navigationBar: number, system: string): number {
  return system === 'android' ? space + navigationBar : space;
}
