import { Component, ElementRef, HostListener, afterRenderEffect, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { NumPipe } from '../core/format';
import { Segment, StowagePlan } from '../core/models';
import { PlanStore } from '../core/plan-store';
import { Hull3d } from './hull-3d';
import { HullDrawing } from './hull-drawing';

@Component({
  selector: 'app-drawing-switch',
  template: `
  <div class="switch" role="group" aria-label="Çizim türü">
    <button [class.on]="store.drawing() === '3B'" [attr.aria-pressed]="store.drawing() === '3B'" [disabled]="store.no3d()"
            [title]="store.no3d() ? 'Bu tarayıcı 3B çizimi açamıyor' : ''" (click)="store.drawing.set('3B')">3B</button>
    <button [class.on]="store.drawing() === '2B'" [attr.aria-pressed]="store.drawing() === '2B'" (click)="store.drawing.set('2B')">2B</button>
  </div>`,
})
export class DrawingSwitch { readonly store = inject(PlanStore); }

/** Gemiyi seçili çizim türünde gösterir; seçim bütün sayfalarda ortaktır. Yüke basınca bilgi kartı açılır. */
@Component({
  selector: 'app-ship-view',
  imports: [Hull3d, HullDrawing, NumPipe],
  template: `
  <div class="stage" [class.slim]="compact()" [class.flush]="store.drawing() === '3B'" (scroll)="place()">
    @if (store.drawing() === '3B') {
      <app-hull-3d [plan]="plan()" [name]="name()" [low]="compact()" [selected]="marked()" [follow]="follow" (pick)="toggle($event)" (miss)="open.set(null)"/>
    } @else {
      <app-hull [plan]="plan()" [name]="name()" [compact]="compact()" [selected]="marked()" (pick)="toggle($event)"/>
    }
  </div>
  @if (info(); as i) {
    <div class="popup" #card role="dialog" [attr.aria-label]="i.segment.label + ' bilgileri'">
      <header>
        <span class="no" [style.background]="store.portColor(i.segment.portId)">{{ i.segment.no }}</span>
        <h3>{{ i.segment.label }}</h3>
        <button class="close" aria-label="Kapat" (click)="open.set(null)">×</button>
      </header>
      <p class="popup-main"><b>{{ i.segment.tonnage | num }} t</b>, {{ i.segment.count | num:0 }} adet</p>
      <dl>
        <dt>Tahliye</dt><dd>{{ store.portName(i.segment.portId) }}</dd>
        <dt>Yer</dt><dd>{{ i.hold.hold.name }}</dd>
        <dt>İstif</dt><dd>{{ i.segment.arrangement }}</dd>
        <dt>Kapladığı boy</dt><dd>{{ i.segment.length | num }} m</dd>
        <dt>Birim ağırlık</dt><dd>{{ i.segment.tonnage / i.segment.count | num }} t</dd>
        <dt>Yağmur</dt><dd>{{ i.segment.rainOk ? 'Yüklenebilir' : 'Kuru hava gerekir' }}</dd>
      </dl>
      <p class="popup-items">@for (t of i.items; track $index) { <span>{{ t }}</span> }</p>
    </div>
  }`,
})
export class ShipView {
  readonly store = inject(PlanStore);
  readonly plan = input.required<StowagePlan>();
  readonly name = input('');
  readonly compact = input(false);
  readonly selected = input<number | null>(null);
  readonly pick = output<Segment>();
  readonly open = signal<number | null>(null);
  readonly marked = computed(() => this.open() ?? this.selected());
  readonly info = computed(() => {
    for (const hold of this.plan().holds) for (const segment of hold.segments) if (segment.no === this.open())
      return { hold, segment, items: this.store.groups().find(g => g.key === segment.key)?.items.map(x => x.item.description) ?? [] };
    return null;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private anchor: { x: number; y: number } | null = null;

  /** 3B sahne her karede seçili numaranın ekrandaki yerini bildirir. */
  readonly follow = (x: number, y: number) => {
    if (this.anchor && Math.abs(this.anchor.x - x) < 0.3 && Math.abs(this.anchor.y - y) < 0.3) return;
    this.anchor = { x, y };
    this.place();
  };

  constructor() {
    effect(() => { this.name(); this.open.set(null); });
    effect(() => { this.store.drawing(); this.anchor = null; });
    afterRenderEffect(() => { this.info(); this.card(); this.place(); });
  }

  @HostListener('document:keydown.escape') close() { this.open.set(null); }

  toggle(s: Segment) {
    this.open.set(this.open() === s.no ? null : s.no);
    this.pick.emit(s);
  }

  /** Kartı numaranın yanına koyar, çizim alanının dışına taşırmaz. */
  @HostListener('window:resize') place() {
    const card = this.card()?.nativeElement, box = this.host.nativeElement.getBoundingClientRect();
    if (!card) return;
    let at = this.anchor;
    if (this.store.drawing() === '2B') {
      const target = [...this.host.nativeElement.querySelectorAll(`[data-no="${this.open()}"]`)].pop()?.getBoundingClientRect();
      if (target) at = { x: target.left + target.width / 2 - box.left, y: target.top + target.height / 2 - box.top };
    }
    if (!at) return;
    const w = card.offsetWidth, h = card.offsetHeight, gap = 30;
    // Kart geminin dış yanına açılır ki ortadaki yükleri kapatmasın; altta düğmelere yer kalır.
    const right = at.x > box.width / 2 ? at.x + gap + w <= box.width - 8 : at.x - gap - w < 8;
    const foot = this.store.drawing() === '3B' && box.height - h > 64 ? 56 : 8;
    const x = Math.max(8, Math.min(box.width - w - 8, right ? at.x + gap : at.x - gap - w));
    const y = Math.max(8, Math.min(box.height - h - foot, at.y - 34));
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    card.style.visibility = 'visible';
  }
}
