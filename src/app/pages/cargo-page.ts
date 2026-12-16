import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NumPipe, fmt } from '../core/format';
import { CargoGroup, CargoItem } from '../core/models';
import { PlanStore } from '../core/plan-store';
import { coilDiameter, parseDescription } from '../core/stowage-engine';

@Component({
  selector: 'app-cargo-page',
  imports: [FormsModule, NumPipe],
  template: `
  <section>
    <h2>Kalemler</h2>
    <p class="lead">Tanımı yazın, ürün tipi ve ölçüler kendiliğinden okunur. Örnek: Rulo S275JR 2,50x1250, Levha S355J2 12x2000x6000, Çubuk B420C 12 m.</p>
    <div class="scroll"><table class="edit">
      <thead><tr><th>Kalem</th><th>Ürün kodu</th><th>Tanım</th><th>Okunan ölçü</th><th>Tahliye</th><th>En az (t)</th><th>En çok (t)</th><th>Adet</th><th>Tonaj (t)</th><th>Yağmurda<br>yüklenir</th><th></th></tr></thead>
      <tbody>@for (c of store.cargo(); track c.id; let i = $index) {
        <tr><td class="w-s"><input aria-label="Kalem" type="number" [(ngModel)]="c.line" (ngModelChange)="store.touch()"></td>
          <td class="w-m"><input aria-label="Ürün kodu" [(ngModel)]="c.code" (ngModelChange)="store.touch()"></td>
          <td class="w-l"><input aria-label="Tanım" [(ngModel)]="c.description" (ngModelChange)="described(c)"></td>
          <td class="read" [class.bad]="!read(c)">{{ read(c) || 'Tanım okunamadı' }}</td>
          <td class="w-p"><select aria-label="Tahliye limanı" [(ngModel)]="c.portId" (ngModelChange)="store.touch()">@for (p of store.ports(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }</select></td>
          <td class="w-s"><input aria-label="En az" type="number" [(ngModel)]="c.min" (ngModelChange)="store.touch()"></td>
          <td class="w-s"><input aria-label="En çok" type="number" [(ngModel)]="c.max" (ngModelChange)="store.touch()"></td>
          <td class="w-s"><input aria-label="Adet" type="number" [(ngModel)]="c.count" (ngModelChange)="store.touch()"></td>
          <td class="w-s"><input aria-label="Tonaj" type="number" [(ngModel)]="c.tonnage" (ngModelChange)="store.touch()"></td>
          <td class="c"><input aria-label="Yağmurda yüklenir" type="checkbox" [(ngModel)]="c.rainOk" (ngModelChange)="store.touch()"></td>
          <td><button class="btn small" (click)="store.cargo().splice(i, 1); store.touch()">Sil</button></td></tr>
      } @empty { <tr><td colspan="11" class="muted">Liste boş. İlk kalemi ekleyin.</td></tr> }</tbody>
    </table></div>
    <button class="btn" (click)="store.addCargo()">Kalem ekle</button>
  </section>
  <section>
    <h2>Birlikte istiflenecek gruplar</h2>
    <p class="lead">Aynı kod, ölçü ve limandaki kalemler tek grup olarak planlanır.</p>
    <div class="scroll"><table>
      <thead><tr><th>Grup</th><th>Ürün kodu</th><th>Tahliye</th><th>Temsili ölçü</th><th class="r">Adet</th><th class="r">Tonaj (t)</th></tr></thead>
      <tbody>@for (g of store.groups(); track g.key) {
        <tr><td><b>{{ g.label }}</b></td><td>{{ g.items[0].item.code }}</td><td><i class="dot" [style.background]="store.portColor(g.portId)"></i>{{ store.portName(g.portId) }}</td>
          <td>{{ size(g) }}</td><td class="r">{{ g.count | num:0 }}</td><td class="r">{{ g.tonnage | num }}</td></tr>
      }</tbody>
    </table></div>
  </section>`,
})
export class CargoPage {
  readonly store = inject(PlanStore);
  described(c: CargoItem) {
    const family = parseDescription(c.description).family;
    if (family !== 'bilinmiyor') c.rainOk = family !== 'levha';
    this.store.touch();
  }
  read(c: CargoItem): string {
    const p = parseDescription(c.description);
    if (p.family === 'rulo') return `Rulo, çap ${fmt(coilDiameter(c.tonnage / c.count, p.width), 2)} m\n${fmt(p.thickness, 2)} x ${fmt(p.width, 0)} mm`;
    if (p.family === 'levha') return `Levha, ${fmt(p.thickness)} mm\n${fmt(p.width / 1000, 2)} x ${fmt(p.length / 1000, 2)} m`;
    if (p.family === 'cubuk') return `Çubuk, ${fmt(p.length)} m`;
    return '';
  }
  size(g: CargoGroup): string {
    if (g.family === 'rulo') return `Çap ${fmt(g.diameter, 2)} m, en ${fmt(g.coilWidth, 2)} m, rulosu ${fmt(g.unit)} t`;
    if (g.family === 'cubuk') return `Boy ${fmt(g.barLength)} m, paketi ${fmt(g.unit)} t`;
    return `Toplam ${fmt(g.plateArea, 0)} m² taban, paketi ${fmt(g.unit)} t`;
  }
}
