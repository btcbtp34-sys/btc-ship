import { Injectable, computed, signal } from '@angular/core';
import { CARGO, OPERATION, PORTS, VESSELS, VOYAGE } from './sample-data';
import { Check, HoldPlan, Segment } from './models';
import { groupCargo, planStowage, trackItems } from './stowage-engine';
import { fmt } from './format';

export type Page = 'plan' | 'sefer' | 'gemi' | 'yuk' | 'filo';
const PORT_COLORS = ['#2667a8', '#b36200', '#81489a', '#16786f', '#b53a63', '#5d6b2f'];

@Injectable({ providedIn: 'root' })
export class PlanStore {
  readonly today = new Date().toLocaleDateString('tr-TR');
  readonly page = signal<Page>('plan');
  readonly drawing = signal<'2B' | '3B'>('3B');
  readonly no3d = signal(false);
  readonly night = signal(false);
  readonly selectedNo = signal(1);
  private readonly state = signal({
    voyage: VOYAGE, ports: PORTS, operation: OPERATION, cargo: CARGO, vessels: VESSELS, active: 0,
  });

  readonly voyage = computed(() => this.state().voyage, { equal: () => false });
  readonly ports = computed(() => this.state().ports, { equal: () => false });
  readonly operation = computed(() => this.state().operation, { equal: () => false });
  readonly cargo = computed(() => this.state().cargo, { equal: () => false });
  readonly vessels = computed(() => this.state().vessels, { equal: () => false });
  readonly active = computed(() => this.state().active);
  readonly vessel = computed(() => this.state().vessels[this.state().active], { equal: () => false });

  readonly groups = computed(() => groupCargo(this.cargo()));
  readonly plan = computed(() => planStowage(this.vessel(), this.groups(), this.ports(), this.operation()));
  readonly tracking = computed(() => trackItems(this.plan(), this.groups()));
  readonly segments = computed(() => this.plan().holds.flatMap(h => h.segments.map(segment => ({ segment, hold: h }))));
  readonly selected = computed<{ segment: Segment; hold: HoldPlan } | null>(() => this.segments().find(s => s.segment.no === this.selectedNo()) ?? this.segments()[0] ?? null);
  readonly activeNo = computed(() => this.selected()?.segment.no ?? null);
  readonly total = computed(() => this.cargo().reduce((s, c) => s + (c.tonnage || 0), 0));
  readonly coverage = computed(() => (this.total() ? (this.plan().planned / this.total()) * 100 : 0));

  readonly byPort = computed(() => this.ports().map(port => ({
    port, tonnage: this.segments().filter(s => s.segment.portId === port.id).reduce((a, s) => a + s.segment.tonnage, 0),
  })));

  readonly fleet = computed(() => {
    const rows = this.vessels().map((vessel, index) => {
      const plan = planStowage(vessel, this.groups(), this.ports(), this.operation());
      const usable = plan.holds.reduce((s, h) => s + h.usableLength, 0);
      const used = plan.holds.reduce((s, h) => s + h.usedLength, 0);
      const limited = plan.holds.some(h => h.segments.some(s => s.strengthLimited));
      return { vessel, index, plan, coverage: this.total() ? (plan.planned / this.total()) * 100 : 0, freeLength: usable - used,
        limit: plan.leftovers.length ? 'Boş bölüm boyu yetmiyor' : limited ? 'Zemin dayanımı rulo sırasını sınırlıyor' : 'Yok' };
    });
    // Aynı tonajı alan gemilerde daha az boş boy bırakan önerilir.
    const best = rows.reduce((a, b) => b.plan.planned > a.plan.planned + 0.01
      || (Math.abs(b.plan.planned - a.plan.planned) <= 0.01 && b.freeLength < a.freeLength) ? b : a, rows[0]);
    return rows.map(r => ({ ...r, best: r === best }));
  });

  readonly checks = computed<Check[]>(() => {
    const { holds } = this.plan(), segs = this.segments().map(s => s.segment), op = this.operation();
    const coils = segs.filter(s => s.family === 'rulo');
    const topTier = Math.max(0, ...coils.map(s => s.tiers));
    const limited = [...new Set(coils.filter(s => s.strengthLimited).map(s => s.label))];
    const load = holds.map(h => ({ name: h.hold.name, value: h.floorArea ? h.tonnage / h.floorArea : 0, max: h.hold.strength }));
    const order = new Map(this.ports().map((p, i) => [p.id, i]));
    const blockedBy = holds.filter(h => h.segments.some((s, i) => i > 0 && (order.get(s.portId) ?? 0) > (order.get(h.segments[i - 1].portId) ?? 0)));
    const heavy = this.cargo().filter(c => c.count > 0 && c.tonnage / c.count > (this.ports().find(p => p.id === c.portId)?.maxUnit ?? Infinity));
    const heavyPorts = [...new Set(heavy.map(c => this.portName(c.portId)))].join(', ');
    const rainSensitive = segs.filter(s => !s.rainOk);
    const off = this.tracking().filter(t => t.status !== 'Aralıkta');
    const unread = this.cargo().length - this.groups().reduce((s, g) => s + g.items.length, 0);
    const closed = holds.reduce((s, h) => s + h.length - h.usableLength, 0);
    const list: Check[] = [
      { title: 'Rulo istif yüksekliği', ok: topTier <= 3, detail: topTier ? `En yüksek istif ${topTier} sıra, üst sınır 3.${limited.length ? ` Zemin dayanımı sırayı sınırlıyor: ${limited.join(', ')}.` : ''}` : 'Planda rulo yok.' },
      { title: 'Zemin yükü', ok: load.every(l => l.value <= l.max), detail: load.map(l => `${l.name}: ${fmt(l.value)} / ${fmt(l.max)} t/m²`).join(', ') + '.' },
      { title: 'Tahliye sırası', ok: !blockedBy.length, detail: blockedBy.length ? `${blockedBy.map(h => h.hold.name).join(', ')} içinde önce inecek yük geride kalıyor.` : 'Her ambarda önce inecek yük baş tarafta ve erişilebilir.' },
      { title: 'Liman ekipmanı', ok: !heavy.length, detail: heavy.length ? `${heavy.length} kalemin birim ağırlığı ${heavyPorts} limanının sınırını aşıyor. Paketleri bölün.` : 'Tüm birimler tahliye limanının kaldırma sınırı içinde.' },
      { title: 'Ambar içi forklift', ok: true, detail: op.forklift ? `Çubuk yükler ${fmt(op.forkliftHeight)} m yüksekliğinde katlara ayrıldı.` : 'Forklift çalışmayacak, çubuk yükler tam dolu istiflendi.' },
      { title: 'Yağmur hassasiyeti', ok: true, detail: rainSensitive.length ? 'Levha paketleri en son yüklenir ve kuru hava ister.' : 'Planda yağmurdan etkilenen yük yok.' },
      { title: 'Miktar aralığı', ok: !off.length, detail: off.length ? `${off.length} kalem, izin verilen en az/en çok aralığının dışında.` : 'Tüm kalemler izin verilen aralıkta.' },
      { title: 'Kapalı bölgeler', ok: true, detail: `${fmt(closed)} m perde ve kiriş payı yerleşimin dışında tutuldu.` },
    ];
    if (unread > 0) list.unshift({ title: 'Yük listesi', ok: false, detail: `${unread} kalem plana giremedi. Tanım, adet ve tonaj alanlarını kontrol edin.` });
    return list.sort((a, b) => +a.ok - +b.ok);
  });

  /** Formlar nesneleri yerinde değiştirir; bu çağrı planı yeniden hesaplatır. */
  touch() { this.state.update(s => ({ ...s })); }
  setVessel(active: number) { this.state.update(s => ({ ...s, active })); this.selectedNo.set(1); }
  useVessel(active: number) { this.setVessel(active); this.page.set('plan'); }
  select(s: Segment) { this.selectedNo.set(s.no); }

  portName(id: number) { return this.ports().find(p => p.id === id)?.name ?? 'Liman seçilmedi'; }
  portColor(id: number) { return PORT_COLORS[(id - 1) % PORT_COLORS.length]; }

  movePort(i: number, step: number) {
    const p = this.ports(), j = i + step;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]]; this.touch();
  }
  addPort() {
    const id = Math.max(0, ...this.ports().map(p => p.id)) + 1;
    this.ports().push({ id, name: 'Yeni liman', handling: 'Vinç', maxUnit: 25 }); this.touch();
  }
  removePort(i: number) {
    const p = this.ports();
    if (p.length < 2) return;
    const [gone] = p.splice(i, 1);
    this.cargo().forEach(c => { if (c.portId === gone.id) c.portId = p[0].id; });
    this.touch();
  }
  addCargo() {
    const next = (k: 'id' | 'line') => Math.max(0, ...this.cargo().map(c => c[k] || 0)) + 1;
    this.cargo().push({ id: next('id'), line: next('line'), code: 'RS-27', description: 'Rulo S275JR 4,00x1250', portId: this.ports()[0].id, min: 90, max: 130, count: 10, tonnage: 120, rainOk: true });
    this.touch();
  }

  exportCsv() {
    const q = (v: string | number) => `"${(typeof v === 'number' ? fmt(v, 2, false) : v).replace(/"/g, '""')}"`;
    const rows: (string | number)[][] = [
      ['Gemi', this.vessel().name], ['Sefer', this.voyage().number], ['Tarih', this.today], ['Yükleme limanı', this.voyage().loadPort], [],
      ['No', 'Ambar', 'Yük', 'Tahliye limanı', 'Adet', 'Tonaj (t)', 'İstif', 'Başlangıç (m)', 'Uzunluk (m)'],
      ...this.segments().map(({ segment: s, hold }) => [s.no, hold.hold.name, s.label, this.portName(s.portId), s.count, s.tonnage, s.arrangement, s.x, s.length]),
      [], ['Gemiye sığmayan yük', 'Tahliye limanı', 'Adet', 'Tonaj (t)', 'Neden'],
      ...this.plan().leftovers.map(l => [l.label, this.portName(l.portId), l.count, l.tonnage, l.reason]),
      [], ['Kalem', 'Tanım', 'Liman', 'En az (t)', 'En çok (t)', 'Listede (t)', 'Planlanan (t)', 'Kalan (t)', 'Durum'],
      ...this.tracking().map(t => [t.item.line, t.item.description, this.portName(t.item.portId), t.item.min, t.item.max, t.item.tonnage, t.planned, t.remaining, t.status]),
    ];
    const url = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `istif-plani-${this.voyage().number}.csv`; a.click();
    URL.revokeObjectURL(url);
  }
}
