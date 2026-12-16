import { Component, inject } from '@angular/core';
import { NumPipe } from '../core/format';
import { PlanStore } from '../core/plan-store';
import { SectionDrawing } from '../drawing/section-drawing';
import { DrawingSwitch, ShipView } from '../drawing/ship-view';

@Component({
  selector: 'app-plan-page',
  imports: [DrawingSwitch, ShipView, SectionDrawing, NumPipe],
  template: `
  <div class="stage-wrap">
    <app-drawing-switch/>
    <app-ship-view [plan]="store.plan()" [name]="store.vessel().name" [selected]="store.activeNo()" (pick)="store.select($event)"/>
  </div>

  <section class="load" aria-label="Yük özeti">
    <p class="load-lead"><strong>{{ store.plan().planned | num:0 }} t</strong> planlandı, karşılama <strong>%{{ store.coverage() | num }}</strong>.
      @if (store.plan().left > 0.5) { Listedeki {{ store.total() | num:0 }} tonun <span class="bad">{{ store.plan().left | num:0 }} tonu açıkta</span>. }
      @else { Listedeki yükün tamamı gemide. }</p>
    <div class="load-bar">
      @for (p of store.byPort(); track p.port.id) {
        @if (p.tonnage > 0) { <span [style.flex-grow]="p.tonnage" [style.background]="store.portColor(p.port.id)"></span> }
      }
      @if (store.plan().left > 0.5) { <span class="open" [style.flex-grow]="store.plan().left"></span> }
    </div>
    <ul class="load-key">
      @for (p of store.byPort(); track p.port.id) {
        <li><i [style.background]="store.portColor(p.port.id)"></i>{{ $index + 1 }}. {{ p.port.name }} ({{ p.port.handling.toLowerCase() }}) <b>{{ p.tonnage | num:0 }} t</b></li>
      }
      @if (store.plan().left > 0.5) { <li><i class="open"></i>Açıkta kalan <b>{{ store.plan().left | num:0 }} t</b></li> }
      <li class="end">Draft kıç / orta / baş <b>{{ store.voyage().draftAft | num:2 }} / {{ store.voyage().draftMid | num:2 }} / {{ store.voyage().draftFore | num:2 }} m</b></li>
    </ul>
    <p class="note">Son tahliye edilecek yük kıçta, ilk tahliye edilecek yük baştadır.</p>
  </section>

  <div class="split">
    @if (store.selected(); as sel) {
      <section class="inspect">
        <h2><span class="no" [style.background]="store.portColor(sel.segment.portId)">{{ sel.segment.no }}</span>{{ sel.segment.label }}</h2>
        <app-section [segment]="sel.segment" [hold]="sel.hold"/>
        <dl>
          <dt>Yer</dt><dd>{{ sel.hold.hold.name }}, kıç perdeden {{ sel.segment.x | num }} m</dd>
          <dt>Tahliye</dt><dd>{{ store.portName(sel.segment.portId) }}</dd>
          <dt>Miktar</dt><dd>{{ sel.segment.count | num:0 }} adet, {{ sel.segment.tonnage | num }} t</dd>
          <dt>İstif</dt><dd>{{ sel.segment.arrangement }}, {{ sel.segment.length | num }} m boy</dd>
          <dt>Yağmur</dt><dd>{{ sel.segment.rainOk ? 'Yağmurda yüklenebilir' : 'Kuru hava gerekir' }}</dd>
        </dl>
        @if (sel.segment.tapered) { <p class="note">Daralan bölümde en dar genişlik esas alındı. Yerleşimi sahada teyit edin.</p> }
      </section>
    } @else { <section class="inspect"><h2>Plan boş</h2><p class="note">Yük listesine kalem ekleyin veya ambar ölçülerini kontrol edin.</p></section> }

    <section>
      <h2>Ambar dökümü <small>{{ store.vessel().name }}, {{ store.today }}</small></h2>
      <div class="scroll"><table class="pickable">
        <thead><tr><th>No</th><th>Yük</th><th>Tahliye</th><th>İstif</th><th class="r">Adet</th><th class="r">Tonaj (t)</th><th class="r">Boy (m)</th></tr></thead>
        @for (h of store.plan().holds; track $index) {
          <tbody>
            <tr class="group"><th colspan="4" scope="rowgroup">{{ h.hold.name }}</th><td class="r">{{ count(h.segments) | num:0 }}</td><td class="r">{{ h.tonnage | num }}</td><td class="r">{{ h.usedLength | num }} / {{ h.usableLength | num }}</td></tr>
            @for (s of h.segments; track s.no) {
              <tr [class.on]="store.activeNo() === s.no" (click)="store.select(s)">
                <td><span class="no" [style.background]="store.portColor(s.portId)">{{ s.no }}</span></td><td><b>{{ s.label }}</b></td><td>{{ store.portName(s.portId) }}</td>
                <td>{{ s.arrangement }}</td><td class="r">{{ s.count | num:0 }}</td><td class="r">{{ s.tonnage | num }}</td><td class="r">{{ s.length | num }}</td></tr>
            } @empty { <tr><td colspan="7" class="muted">Bu ambara yük yerleşmedi.</td></tr> }
          </tbody>
        }
      </table></div>

      @if (store.plan().leftovers.length) {
        <div class="alert">
          <h3>Gemiye sığmayan yük</h3>
          @for (l of store.plan().leftovers; track l.key) {
            <p><b>{{ l.label }}</b>, {{ store.portName(l.portId) }}: {{ l.count | num:0 }} adet, {{ l.tonnage | num }} t. {{ l.reason }}.</p>
          }
          <button class="btn" (click)="store.page.set('filo')">Diğer gemileri karşılaştır</button>
        </div>
      }
    </section>
  </div>

  <div class="split even">
    <section>
      <h2>Kontroller</h2>
      <ul class="checks">
        @for (c of store.checks(); track c.title) {
          <li [class.fail]="!c.ok"><span class="mark" aria-hidden="true">{{ c.ok ? '✓' : '!' }}</span><div><b>{{ c.title }}</b><span class="sr">{{ c.ok ? ' uygun' : ' sorunlu' }}</span><p>{{ c.detail }}</p></div></li>
        }
      </ul>
    </section>
    <section>
      <h2>Yükleme notları</h2>
      <ul class="notes">
        @if (has('levha')) { <li>Levha paketleri yağmurda yüklenmez, en sona bırakılır.</li> }
        @if (has('rulo')) { <li>Rulolar yağmurda yüklenebilir.</li> }
        @if (has('cubuk')) { <li>Çubuk bloklarını aralarında boşluk bırakmadan, birbirine yakın istifleyin.</li> }
        <li>Son {{ store.operation().trimNotice | num:0 }} tona gelindiğinde trim için gemiye haber verin.</li>
        @if (tapered()) { <li>Daralan bölümde en dar genişlik kullanıldı, yerleşimi sahada teyit edin.</li> }
        @for (w of store.plan().warnings; track w) { <li>{{ w }}</li> }
      </ul>
    </section>
  </div>

  <section>
    <h2>Kalem takibi</h2>
    <div class="scroll"><table>
      <thead><tr><th>Kalem</th><th>Tanım</th><th>Tahliye</th><th class="r">Aralık (t)</th><th class="r">Listede (t)</th><th class="r">Planlanan (t)</th><th class="r">Kalan (t)</th><th>Durum</th></tr></thead>
      <tbody>@for (t of store.tracking(); track t.item.id) {
        <tr><td>{{ t.item.line }}</td><td><b>{{ t.item.description }}</b></td><td><i class="dot" [style.background]="store.portColor(t.item.portId)"></i>{{ store.portName(t.item.portId) }}</td>
          <td class="r">{{ t.item.min | num }} – {{ t.item.max | num }}</td><td class="r">{{ t.item.tonnage | num }}</td><td class="r">{{ t.planned | num }}</td><td class="r">{{ t.remaining | num }}</td>
          <td [class.bad]="t.status !== 'Aralıkta'">{{ t.status }}</td></tr>
      }</tbody>
    </table></div>
  </section>`,
})
export class PlanPage {
  readonly store = inject(PlanStore);
  count(s: { count: number }[]) { return s.reduce((a, x) => a + x.count, 0); }
  tapered() { return this.store.segments().some(s => s.segment.tapered); }
  has(f: string) { return this.store.segments().some(s => s.segment.family === f); }
}
