import { Component, computed, inject, input } from '@angular/core';
import { HoldPlan, Segment } from '../core/models';
import { NEST, rowFill } from '../core/stowage-engine';
import { PlanStore } from '../core/plan-store';

/** Seçili bloğun ambar içindeki enine kesiti. */
@Component({
  selector: 'app-section',
  template: `
  <svg [attr.viewBox]="'-1.1 -0.5 ' + (hold().hold.breadth + 2.2) + ' ' + (hold().hold.height + 1.7)" role="img"
       [attr.aria-label]="segment().label + ' enine kesiti, ' + segment().arrangement">
    <path [attr.d]="d().hull" fill="#2f5d53"/>
    <rect x="0" y="-.5" [attr.width]="hold().hold.breadth" [attr.height]="hold().hold.height + .5" fill="#f6f9f7"/>
    @if (d().side > 0.05) {
      <rect x="0" y="-.5" [attr.width]="d().side" [attr.height]="hold().hold.height + .5" fill="#dfe6e2"/>
      <rect [attr.x]="hold().hold.breadth - d().side" y="-.5" [attr.width]="d().side" [attr.height]="hold().hold.height + .5" fill="#dfe6e2"/>
    }
    <g [attr.fill]="color()" stroke="#fff" stroke-width=".05">
      @for (c of d().circles; track $index) {
        <circle [attr.cx]="c.x" [attr.cy]="c.y" [attr.r]="c.r"/><circle [attr.cx]="c.x" [attr.cy]="c.y" r=".38" fill="#f6f9f7"/>
      }
      @for (b of d().boxes; track $index) {
        <rect [attr.x]="b.x" [attr.y]="b.y" [attr.width]="b.w" [attr.height]="b.h" rx=".08"/>
      }
    </g>
    @for (y of d().decks; track y) {
      <path [attr.d]="'M0 ' + y + 'H' + hold().hold.breadth" stroke="#17211e" stroke-width=".07"/>
    }
  </svg>`,
})
export class SectionDrawing {
  private readonly store = inject(PlanStore);
  readonly segment = input.required<Segment>();
  readonly hold = input.required<HoldPlan>();
  readonly color = computed(() => this.store.portColor(this.segment().portId));

  readonly d = computed(() => {
    const s = this.segment(), B = this.hold().hold.breadth, H = this.hold().hold.height, mid = B / 2;
    const circles: { x: number; y: number; r: number }[] = [], boxes: { x: number; y: number; w: number; h: number }[] = [], decks: number[] = [];
    const tiers = rowFill(s)[0];
    tiers.forEach((n, t) => {
      if (s.family === 'rulo') {
        const r = s.unitWidth / 2;
        for (let i = 0; i < n; i++) circles.push({ r, x: mid + (i - (s.across - t) / 2) * 2 * r + r, y: H - r - t * NEST * 2 * r });
      } else {
        const cols = s.family === 'levha' ? Math.max(1, Math.floor(s.breadth / 2.1)) : s.across;
        const w = s.family === 'levha' ? (s.breadth - 0.2) / cols : s.unitWidth;
        const count = s.family === 'levha' ? cols : n;
        for (let i = 0; i < count; i++) boxes.push({ x: mid + (i - cols / 2) * w, y: H - (t + 1) * s.unitHeight, w, h: s.unitHeight });
        if (s.layersPerDeck && t > 0 && t % s.layersPerDeck === 0) decks.push(H - t * s.unitHeight);
      }
    });
    return { circles, boxes, decks, side: (B - s.breadth) / 2, hull: `M-1 -.5H${B + 1}V${H - 0.2}Q${B + 1} ${H + 1.1} ${B - 0.4} ${H + 1.1}H.4Q-1 ${H + 1.1} -1 ${H - 0.2}Z` };
  });
}
