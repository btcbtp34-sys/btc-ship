import { Component, DestroyRef, ElementRef, NgZone, afterNextRender, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { Segment, StowagePlan } from '../core/models';
import { PlanStore } from '../core/plan-store';
import { LOADER_SHIP } from './loader-ship';
import { loadStudioLight } from './studio-light';
import { HullScene, ViewName } from './hull-scene';

@Component({
  selector: 'app-hull-3d',
  template: `
  <div #host class="view3d" [class.low]="low()" [attr.aria-busy]="loading()">
      <p class="view3d-help">Sürükleyerek döndürün, tekerlekle yakınlaştırın, bilgi için numaraya tıklayın</p>
      <div class="view3d-bar">
        @for (v of views; track v.id) { <button class="btn small" (click)="scene?.show(v.id)">{{ v.title }}</button> }
        <button class="btn small" aria-label="Yakınlaştır" (click)="scene?.zoom(0.8)">+</button>
        <button class="btn small" aria-label="Uzaklaştır" (click)="scene?.zoom(1.25)">−</button>
      </div>
      @if (loading()) {
        <div class="view3d-load" role="status" aria-label="Gemi yükleniyor">
          <span class="ring"></span>
          <img [src]="ship" alt="">
        </div>
      }
  </div>`,
})
export class Hull3d {
  private readonly store = inject(PlanStore);
  readonly plan = input.required<StowagePlan>();
  readonly name = input('');
  readonly selected = input<number | null>(null);
  readonly pick = output<Segment>();
  readonly miss = output<void>();
  readonly low = input(false);
  readonly follow = input<(x: number, y: number) => void>();
  readonly views: { id: ViewName; title: string }[] = [
    { id: 'genel', title: 'Genel' }, { id: 'yan', title: 'Yandan' }, { id: 'ust', title: 'Üstten' }, { id: 'bas', title: 'Baştan' },
  ];
  scene: HullScene | null = null;
  readonly loading = signal(true);
  readonly ship = LOADER_SHIP;
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly ready = signal(false);

  constructor() {
    const zone = inject(NgZone);
    let alive = true;
    afterNextRender(async () => {
      const font = document.fonts.load('700 58px "Figtree Variable"').catch(() => []);
      const light = await loadStudioLight().catch(() => null);
      await font;
      // Ağır iş başlamadan yükleme göstergesi ekrana gelsin
      await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
      if (!alive) return;
      try {
        if (!light) throw new Error('Işık haritası okunamadı');
        this.scene = zone.runOutsideAngular(() => HullScene.open({
          element: this.host().nativeElement, compact: this.low(), onLost: () => zone.run(() => this.store.drawing.set('2B')), onPick: no => zone.run(() => this.picked(no)), onFrame: (x, y) => this.follow()?.(x, y),
        }, light));
        this.ready.set(true);
      } catch { this.fallBack(); }
    });
    effect(() => {
      if (!this.ready()) return;
      const input = { plan: this.plan(), name: this.name(), draft: this.store.voyage().draftMid, color: (s: Segment) => this.store.portColor(s.portId) };
      this.scene!.label = `${input.name} üç boyutlu yerleşim görünümü`;
      zone.runOutsideAngular(() => this.scene!.build(input))
        .then(done => { if (done && alive) zone.run(() => this.loading.set(false)); }, () => { if (alive) zone.run(() => this.fallBack()); });
    });
    effect(() => {
      this.plan(); this.name(); this.store.voyage();
      const no = this.selected();
      if (this.ready()) zone.runOutsideAngular(() => this.scene!.select(no));
    });
    inject(DestroyRef).onDestroy(() => { alive = false; this.scene?.close(); });
  }

  private fallBack() { this.store.no3d.set(true); this.store.drawing.set('2B'); }

  private picked(no: number | null) {
    if (no === null) { this.miss.emit(); return; }
    const s = this.plan().holds.flatMap(h => h.segments).find(x => x.no === no);
    if (s) this.pick.emit(s);
  }
}
