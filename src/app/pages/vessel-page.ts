import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Hold } from '../core/models';
import { PlanStore } from '../core/plan-store';
import { DrawingSwitch, ShipView } from '../drawing/ship-view';

@Component({
  selector: 'app-vessel-page',
  imports: [FormsModule, DrawingSwitch, ShipView],
  template: `
  <div class="stage-wrap">
    <app-drawing-switch/>
    <app-ship-view [plan]="store.plan()" [name]="store.vessel().name" [compact]="true"/>
  </div>
  <section class="after-stage">
    <p class="lead">Ambarlar ve bölümler kıçtan başa doğru sıralıdır. Perde ve kiriş gibi yük konulamayan yerleri kapalı bölge olarak girin. Ölçü değiştikçe çizim ve plan yenilenir.</p>
    <div class="fields"><label>Gemi adı<input [(ngModel)]="store.vessel().name" (ngModelChange)="store.touch()"></label></div>
  </section>
  @for (h of store.vessel().holds; track h) {
    <section>
      <h2>{{ h.name }}</h2>
      <div class="fields">
        <label>En (m)<input type="number" step="0.1" [(ngModel)]="h.breadth" (ngModelChange)="store.touch()"></label>
        <label>Yükseklik (m)<input type="number" step="0.1" [(ngModel)]="h.height" (ngModelChange)="store.touch()"></label>
        <label>Zemin dayanımı (t/m²)<input type="number" step="0.5" [(ngModel)]="h.strength" (ngModelChange)="store.touch()"></label>
        <label>Tip<select [(ngModel)]="h.type" (ngModelChange)="store.touch()"><option>Box</option><option>Standart</option></select></label>
      </div>
      <div class="scroll"><table class="edit">
        <thead><tr><th>Bölüm</th><th>Boy (m)</th><th>Kullanım</th><th>Baş uç genişliği (m)</th><th></th></tr></thead>
        <tbody>@for (s of h.sections; track s; let i = $index) {
          <tr><td><input aria-label="Bölüm adı" [(ngModel)]="s.name" (ngModelChange)="store.touch()"></td>
            <td><input aria-label="Boy" type="number" step="0.1" [(ngModel)]="s.length" (ngModelChange)="store.touch()"></td>
            <td><select aria-label="Kullanım" [ngModel]="!!s.blocked" (ngModelChange)="s.blocked = $event; store.touch()"><option [ngValue]="false">Yük bölümü</option><option [ngValue]="true">Kapalı bölge</option></select></td>
            <td><input aria-label="Baş uç genişliği" type="number" step="0.1" placeholder="Daralmıyor" [(ngModel)]="s.endBreadth" (ngModelChange)="store.touch()"></td>
            <td class="acts"><button class="btn small" (click)="h.sections.splice(i, 1); store.touch()">Sil</button></td></tr>
        }</tbody>
      </table></div>
      <button class="btn" (click)="addSection(h)">Bölüm ekle</button>
    </section>
  }`,
})
export class VesselPage {
  readonly store = inject(PlanStore);
  addSection(h: Hold) { h.sections.push({ name: 'Yeni bölüm', length: 8 }); this.store.touch(); }
}
