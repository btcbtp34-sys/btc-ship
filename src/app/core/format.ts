import { Pipe, PipeTransform } from '@angular/core';

export const fmt = (n: number, digits = 1, grouping = true) =>
  (Number.isFinite(+n) ? +n : 0).toLocaleString('tr-TR', { maximumFractionDigits: digits, useGrouping: grouping });

@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(value: number, digits = 1) { return fmt(value, digits); }
}
