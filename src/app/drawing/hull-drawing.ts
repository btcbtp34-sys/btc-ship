import { Component, computed, inject, input, output } from '@angular/core';
import { Segment, StowagePlan } from '../core/models';
import { NEST, rowFill } from '../core/stowage-engine';
import { PlanStore } from '../core/plan-store';

interface Box { x: number; y: number; w: number; h: number; r: number; }
const W = 1200, MARGIN = 14, AFT = 14, FORE = 11, HOLD_GAP = 1.8, DOUBLE_BOTTOM = 1.3, MAX_UNITS = 500;

/** Yandan kesit ve üstten görünüşü aynı boy ölçeğinde çizer. `compact` yalnızca yandan görünüştür. */
@Component({
  selector: 'app-hull',
  template: `
  <svg [attr.viewBox]="'0 0 1200 ' + g().height" role="group" [attr.aria-label]="'Yerleşim çizimi, ' + name()">
    <defs><pattern [attr.id]="hatchId" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" fill="#dfe6e2"/><path d="M0 0V6" stroke="#b3c4bd" stroke-width="2"/></pattern></defs>

    <rect x="0" [attr.y]="g().waterMid" width="1200" [attr.height]="g().sideEnd - g().waterMid" fill="#bddcdc"/>
    <path [attr.d]="g().house" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>
    <path [attr.d]="g().windows" stroke="#7fa39a" stroke-width="4" stroke-linecap="round" stroke-dasharray=".1 9"/>
    <path [attr.d]="g().topsides" fill="#2f5d53" stroke="#2f5d53" stroke-width="8" stroke-linejoin="round"/>
    <path [attr.d]="g().bottom" fill="#c0604f" stroke="#c0604f" stroke-width="8" stroke-linejoin="round"/>
    <path [attr.d]="g().waterline" stroke="#fff" stroke-width="1.6"/>

    <text [attr.x]="g().nameX" [attr.y]="g().nameY" text-anchor="middle" class="ship-name">{{ name() }}</text>

    @for (h of g().holds; track $index) {
      <rect [attr.x]="h.x" [attr.y]="h.y" [attr.width]="h.w" [attr.height]="h.h" rx="7" fill="#f8fbfa"/>
      <rect [attr.x]="h.x - 3" [attr.y]="h.y - 6" [attr.width]="h.w + 6" height="6" rx="3" fill="#1f4038"/>
      @for (b of h.blocked; track $index) {
        <rect [attr.x]="b.x" [attr.y]="h.y" [attr.width]="b.w" [attr.height]="h.h" [attr.fill]="hatch"/>
      }
      <text [attr.x]="h.x + h.w / 2" [attr.y]="h.y - 13" text-anchor="middle" class="hold-name" [class.big]="compact()">{{ h.name }}</text>
    }
    @for (s of g().segs; track s.seg.no) {
      <g class="seg" [attr.data-no]="s.seg.no" [class.dim]=" selected() !== null && selected() !== s.seg.no" [attr.fill]="color(s.seg)" (click)="pick.emit(s.seg)">
        @for (u of s.side; track $index) {
          <rect [attr.x]="u.x" [attr.y]="u.y" [attr.width]="u.w" [attr.height]="u.h" [attr.rx]="u.r" stroke="#fff" stroke-width=".7"/>
        }
      </g>
    }

    @if (!compact()) {
      <path [attr.d]="g().deck" fill="#2f5d53" stroke="#2f5d53" stroke-width="10" stroke-linejoin="round"/>
      <path [attr.d]="g().houseTop" fill="#fff" stroke="#fff" stroke-width="16" stroke-linejoin="round"/>
      @for (h of g().holds; track $index) {
        <path [attr.d]="h.top" fill="#f8fbfa" stroke="#f8fbfa" stroke-width="5" stroke-linejoin="round"/>
        @for (b of h.blocked; track $index) {
          <rect [attr.x]="b.x" [attr.y]="h.topY" [attr.width]="b.w" [attr.height]="h.topH" [attr.fill]="hatch"/>
        }
      }
      @for (s of g().segs; track s.seg.no) {
        <g class="seg" [class.dim]="selected() !== null && selected() !== s.seg.no" [attr.fill]="color(s.seg)" (click)="pick.emit(s.seg)">
          @for (u of s.top; track $index) {
            <rect [attr.x]="u.x" [attr.y]="u.y" [attr.width]="u.w" [attr.height]="u.h" [attr.rx]="u.r" stroke="#fff" stroke-width=".7"/>
          }
        </g>
        <g class="tag" [attr.data-no]="s.seg.no" role="button" tabindex="0" [class.on]="selected() === s.seg.no"
           [attr.aria-label]="s.seg.no + ' numaralı blok: ' + s.seg.label" [attr.aria-pressed]="selected() === s.seg.no"
           (click)="pick.emit(s.seg)" (keydown.enter)="pick.emit(s.seg)" (keydown.space)="pick.emit(s.seg); $event.preventDefault()">
          <path [attr.d]="s.bracket" [attr.stroke]="color(s.seg)" stroke-width="2" fill="none"/>
          <circle [attr.cx]="s.cx" [attr.cy]="g().tagY" r="11" [attr.fill]="color(s.seg)"/>
          <text [attr.x]="s.cx" [attr.y]="g().tagY + 4.3" text-anchor="middle">{{ s.seg.no }}</text>
        </g>
      }
      <text x="1186" y="20" text-anchor="end" class="view-name">Yandan kesit</text>
      <text x="14" [attr.y]="g().tagY + 5" class="view-name">Üstten görünüş</text>
      <text x="1186" [attr.y]="g().tagY + 5" text-anchor="end" class="view-name">Baş taraf</text>
    }
  </svg>`,
})
export class HullDrawing {
  private static seq = 0;
  readonly store = inject(PlanStore);
  readonly plan = input.required<StowagePlan>();
  readonly name = input('');
  readonly compact = input(false);
  readonly selected = input<number | null>(null);
  readonly pick = output<Segment>();
  readonly hatchId = `hatch-${HullDrawing.seq++}`;
  readonly hatch = `url(#${this.hatchId})`;

  color(s: Segment) { return this.store.portColor(s.portId); }

  readonly g = computed(() => {
    const plan = this.plan(), v = this.store.voyage(), compact = this.compact();
    const holdsLen = plan.holds.reduce((s, h) => s + h.length, 0) + HOLD_GAP * Math.max(0, plan.holds.length - 1);
    const k = (W - 2 * MARGIN) / (AFT + holdsLen + FORE);
    const maxH = Math.max(1, ...plan.holds.map(h => h.hold.height)), beam = Math.max(1, ...plan.holds.map(h => h.hold.breadth)) + 2.4;
    const depth = maxH + DOUBLE_BOTTOM;
    const X = (m: number) => MARGIN + m * k;
    const keel = (depth + 7.6) * k + 8, Y = (m: number) => keel - m * k;
    const sideEnd = keel + 12;
    const total = AFT + holdsLen + FORE, bow = AFT + holdsLen + 1;
    const clampDraft = (d: number) => Math.min(depth - 0.6, Math.max(0.4, d || 0));
    const wa = clampDraft(v.draftAft), wf = clampDraft(v.draftFore);
    // Su hattı yatay kalır; gemi değil su çizgisi baş-kıç draft farkı kadar eğilir.
    const wl = (m: number) => wa + (wf - wa) * (m / total);
    const bowX = (h: number) => bow + (FORE - 1) * (0.45 + 0.55 * Math.min(1, h / depth));
    const sternX = (h: number) => Math.max(0, 2.6 - h * 0.55);
    const topsides = `M${X(sternX(wa))} ${Y(wa)}L${X(0)} ${Y(depth)}H${X(bow)}L${X(total)} ${Y(depth + 1.6)}L${X(bowX(wf))} ${Y(wf)}Z`;
    const bottom = `M${X(sternX(wa))} ${Y(wa)}L${X(2.6)} ${Y(0.4)}L${X(3.6)} ${Y(0)}H${X(bow + 2.5)}Q${X(bowX(0))} ${Y(0)} ${X(bowX(wf))} ${Y(wf)}Z`;
    const house = `M${X(2)} ${Y(depth)}V${Y(depth + 4.2)}H${X(3.4)}V${Y(depth + 6.8)}H${X(9.6)}V${Y(depth + 4.2)}H${X(11)}V${Y(depth)}Z`;
    const windows = `M${X(4.2)} ${Y(depth + 5.6)}H${X(9)}M${X(3)} ${Y(depth + 2.8)}H${X(10)}`;

    const tagY = sideEnd + 20, topStart = sideEnd + 48, mid = topStart + (beam * k) / 2;
    const half = (beam * k) / 2;
    const deck = `M${X(1.6)} ${mid - half}H${X(bow - 2)}C${X(bow + 4)} ${mid - half} ${X(total - 2)} ${mid - half * 0.45} ${X(total)} ${mid}C${X(total - 2)} ${mid + half * 0.45} ${X(bow + 4)} ${mid + half} ${X(bow - 2)} ${mid + half}H${X(1.6)}Q${X(0)} ${mid} ${X(1.6)} ${mid - half}Z`;
    const houseTop = `M${X(2.6)} ${mid - half * 0.72}H${X(10.4)}V${mid + half * 0.72}H${X(2.6)}Z`;

    let at = AFT;
    const segs: { seg: Segment; side: Box[]; top: Box[]; cx: number; bracket: string }[] = [];
    const holds = plan.holds.map(h => {
      const x0 = at; at += h.length + HOLD_GAP;
      const floor = DOUBLE_BOTTOM, hb = (h.hold.breadth * k) / 2;
      let upper = `M${X(x0)} ${mid - hb}`, lower = '';
      for (const s of h.spans) {
        const e = ((s.section.endBreadth || h.hold.breadth) * k) / 2;
        upper += `L${X(x0 + s.x)} ${mid - hb}L${X(x0 + s.x + s.length)} ${mid - e}`;
        lower = `L${X(x0 + s.x + s.length)} ${mid + e}L${X(x0 + s.x)} ${mid + hb}` + lower;
      }
      for (const seg of h.segments) {
        const sx = x0 + seg.x, fill = rowFill(seg), step = seg.length / seg.rows, side: Box[] = [], top: Box[] = [];
        const len = seg.family === 'rulo' ? step : seg.unitLength;
        const pitch = seg.family === 'rulo' ? NEST * seg.unitHeight : seg.unitHeight;
        fill.forEach((tiers, r) => {
          const x = X(sx + r * step), w = Math.max(1, (seg.family === 'levha' ? seg.length : len) * k);
          for (let t = tiers.length - 1; t >= 0; t--) if (side.length < MAX_UNITS)
            side.push({ x, w, y: Y(floor + t * pitch + seg.unitHeight), h: seg.unitHeight * k, r: seg.family === 'rulo' ? 5 : 1.5 });
          const n = seg.family === 'levha' ? Math.max(1, Math.floor(seg.breadth / 2.1)) : tiers[0] ?? 0;
          const uw = seg.family === 'levha' ? seg.breadth / n : seg.unitWidth;
          for (let i = 0; i < n && top.length < MAX_UNITS; i++)
            top.push({ x, w, y: mid + (i - n / 2) * uw * k, h: uw * k, r: seg.family === 'rulo' ? 5 : 1.5 });
        });
        const a = X(sx) + 1, b = X(sx + seg.length) - 1;
        segs.push({ seg, side, top, cx: (a + b) / 2, bracket: `M${a} ${topStart - 8}V${topStart - 13}H${b}V${topStart - 8}` });
      }
      return { name: h.hold.name, x: X(x0), w: h.length * k, y: Y(floor + h.hold.height), h: h.hold.height * k, top: upper + lower + 'Z',
        topY: mid - hb, topH: hb * 2, blocked: h.spans.filter(s => s.section.blocked).map(s => ({ x: X(x0 + s.x), w: s.length * k })) };
    });
    return { nameX: X(AFT / 2), nameY: (Y(depth) + Y(wa)) / 2 + 5, holds, segs, house, windows, topsides, bottom, deck, houseTop, sideEnd, tagY, waterMid: Y(wl(total / 2)),
      waterline: `M${X(sternX(wa))} ${Y(wa)}L${X(bowX(wf))} ${Y(wf)}`, height: compact ? sideEnd : topStart + beam * k + 10 };
  });
}
