import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PlanStore } from '../core/plan-store';

@Component({
  selector: 'app-voyage-page',
  imports: [FormsModule],
  template: `
  <section>
    <h2>Sefer bilgileri</h2>
    <div class="fields">
      <label>Gemi adı<input [(ngModel)]="store.vessel().name" (ngModelChange)="store.touch()"></label>
      <label>Yükleme limanı<input [(ngModel)]="store.voyage().loadPort" (ngModelChange)="store.touch()"></label>
      <label>Sefer no<input [(ngModel)]="store.voyage().number" (ngModelChange)="store.touch()"></label>
      <label>İstif faktörü<input [(ngModel)]="store.voyage().stowageFactor" (ngModelChange)="store.touch()"></label>
      <label>Liman suyu yoğunluğu<input [(ngModel)]="store.voyage().dockDensity" (ngModelChange)="store.touch()"></label>
      <label>Önceki yük<input [(ngModel)]="store.voyage().lastCargo" (ngModelChange)="store.touch()"></label>
      <label>Draft kıç (m)<input type="number" step="0.05" [(ngModel)]="store.voyage().draftAft" (ngModelChange)="store.touch()"></label>
      <label>Draft orta (m)<input type="number" step="0.05" [(ngModel)]="store.voyage().draftMid" (ngModelChange)="store.touch()"></label>
      <label>Draft baş (m)<input type="number" step="0.05" [(ngModel)]="store.voyage().draftFore" (ngModelChange)="store.touch()"></label>
    </div>
  </section>
  <section>
    <h2>Tahliye limanları</h2>
    <p class="lead">Gemi limanlara bu sırayla uğrar. İlk limanda inecek yük en son yüklenir, böylece önü açık kalır.</p>
    <div class="scroll"><table class="edit">
      <thead><tr><th>Sıra</th><th>Liman</th><th>Elleçleme</th><th>En ağır birim (t)</th><th></th></tr></thead>
      <tbody>@for (p of store.ports(); track p.id; let i = $index, first = $first, last = $last) {
        <tr><td><span class="no" [style.background]="store.portColor(p.id)">{{ i + 1 }}</span></td>
          <td><input aria-label="Liman adı" [(ngModel)]="p.name" (ngModelChange)="store.touch()"></td>
          <td><select aria-label="Elleçleme" [(ngModel)]="p.handling" (ngModelChange)="store.touch()"><option>Vinç</option><option>Forklift</option><option>Vinç + forklift</option></select></td>
          <td><input aria-label="En ağır birim" type="number" [(ngModel)]="p.maxUnit" (ngModelChange)="store.touch()"></td>
          <td class="acts"><button class="btn small" [disabled]="first" (click)="store.movePort(i, -1)">Öne al</button><button class="btn small" [disabled]="last" (click)="store.movePort(i, 1)">Sona al</button><button class="btn small" [disabled]="store.ports().length < 2" (click)="store.removePort(i)">Sil</button></td></tr>
      }</tbody>
    </table></div>
    <button class="btn" (click)="store.addPort()">Liman ekle</button>
  </section>
  <section>
    <h2>Yükleme koşulları</h2>
    <div class="fields">
      <label>Ambar içinde forklift<select [(ngModel)]="store.operation().forklift" (ngModelChange)="store.touch()"><option [ngValue]="true">Çalışacak, katlı istif</option><option [ngValue]="false">Çalışmayacak, tam dolu</option></select></label>
      <label>Forklift kat yüksekliği (m)<input type="number" step="0.1" [(ngModel)]="store.operation().forkliftHeight" (ngModelChange)="store.touch()"></label>
      <label>Çubuk paketi eni (m)<input type="number" step="0.05" [(ngModel)]="store.operation().bundleWidth" (ngModelChange)="store.touch()"></label>
      <label>Çubuk paketi yüksekliği (m)<input type="number" step="0.05" [(ngModel)]="store.operation().bundleHeight" (ngModelChange)="store.touch()"></label>
      <label>Levha istif yüksekliği (m)<input type="number" step="0.1" [(ngModel)]="store.operation().plateStack" (ngModelChange)="store.touch()"></label>
      <label>Levha paketi yüksekliği (m)<input type="number" step="0.05" [(ngModel)]="store.operation().platePack" (ngModelChange)="store.touch()"></label>
      <label>Trim bildirimi (son kaç ton)<input type="number" step="50" [(ngModel)]="store.operation().trimNotice" (ngModelChange)="store.touch()"></label>
    </div>
  </section>`,
})
export class VoyagePage { readonly store = inject(PlanStore); }
