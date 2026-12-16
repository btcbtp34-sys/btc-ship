import { Component, inject } from '@angular/core';
import { NumPipe } from '../core/format';
import { PlanStore } from '../core/plan-store';
import { DrawingSwitch, ShipView } from '../drawing/ship-view';

@Component({
  selector: 'app-fleet-page',
  imports: [DrawingSwitch, ShipView, NumPipe],
  template: `
  <div class="lead-row"><p class="lead">Aynı yük listesi her gemiye ayrı ayrı yerleştirildi. En çok yükü alan gemi önerilir, eşitlikte daha az boş yer bırakan öne geçer.</p><app-drawing-switch/></div>
  @for (r of store.fleet(); track r.index) {
    <section class="ship" [class.best]="r.best">
      <header>
        <div><h2>{{ r.vessel.name }} @if (r.best) { <span class="pick">Önerilen gemi</span> }</h2><p>{{ r.vessel.note }}</p></div>
        @if (r.index === store.active()) { <span class="muted">Planda kullanılıyor</span> }
        @else { <button class="btn" [class.primary]="r.best" (click)="store.useVessel(r.index)">Bu gemiyle planla</button> }
      </header>
      <app-ship-view [plan]="r.plan" [name]="r.vessel.name" [compact]="true"/>
      <dl class="facts">
        <div><dt>Karşılama</dt><dd [class.bad]="r.plan.left > 0.5">%{{ r.coverage | num }}</dd></div>
        <div><dt>Planlanan</dt><dd>{{ r.plan.planned | num:0 }} t</dd></div>
        <div><dt>Açıkta kalan</dt><dd>{{ r.plan.left | num:0 }} t</dd></div>
        <div><dt>Ambar sayısı</dt><dd>{{ r.vessel.holds.length }}</dd></div>
        <div><dt>Boş ambar boyu</dt><dd>{{ r.freeLength | num }} m</dd></div>
        <div><dt>Sınırlayan etken</dt><dd class="text">{{ r.limit }}</dd></div>
      </dl>
    </section>
  }`,
})
export class FleetPage { readonly store = inject(PlanStore); }
