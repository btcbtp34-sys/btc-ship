import {
  CargoGroup, CargoItem, HoldPlan, HoldSpan, Operation, ParsedCargo, Port, Segment, StowagePlan, Tracking, Vessel,
} from './models';

/** Üst sıradaki bobin, alttaki iki bobinin arasına oturur: sin 60°. */
export const NEST = 0.866;
const STEEL_DENSITY = 7.85;
const COIL_INNER = 0.762;
const BLOCK_GAP = 0.5;
const SIDE_CLEARANCE = 0.2;
const MAX_COIL_TIERS = 3;

const num = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

/** "Rulo S275JR 2,50x1250" · "Levha S355J2 12x2000x6000" · "Çubuk B420C 12 m" */
export function parseDescription(text: string): ParsedCargo {
  const s = (text ?? '').trim();
  const none: ParsedCargo = { family: 'bilinmiyor', grade: '', thickness: 0, width: 0, length: 0 };
  const n = '([\\d.,]+)', x = '\\s*[x×]\\s*';
  let m = s.match(new RegExp(`^rulo\\s+(.+?)\\s+${n}${x}${n}$`, 'i'));
  if (m) return { ...none, family: 'rulo', grade: m[1], thickness: num(m[2]), width: num(m[3]) };
  m = s.match(new RegExp(`^levha\\s+(.+?)\\s+${n}${x}${n}${x}${n}$`, 'i'));
  if (m) return { family: 'levha', grade: m[1], thickness: num(m[2]), width: num(m[3]), length: num(m[4]) };
  m = s.match(new RegExp(`^[çc]ubuk\\s+(.+?)\\s+${n}\\s*m$`, 'i'));
  if (m) return { ...none, family: 'cubuk', grade: m[1], length: num(m[2]) };
  return none;
}

/** Birim ağırlık ve genişlikten rulo dış çapı (m). */
export function coilDiameter(unitTonnage: number, widthMm: number): number {
  if (!(unitTonnage > 0) || !(widthMm > 0)) return 0;
  return Math.sqrt(COIL_INNER ** 2 + (4 * unitTonnage) / (Math.PI * STEEL_DENSITY * (widthMm / 1000)));
}

export function groupCargo(items: CargoItem[]): CargoGroup[] {
  const map = new Map<string, CargoGroup>();
  for (const item of items) {
    const parsed = parseDescription(item.description);
    if (parsed.family === 'bilinmiyor' || !(item.count > 0) || !(item.tonnage > 0)) continue;
    const size = parsed.family === 'rulo' ? parsed.width : parsed.family === 'cubuk' ? parsed.length : 0;
    const key = [parsed.family, item.code, size, item.portId].join('|');
    const label = parsed.family === 'rulo' ? `Rulo ${size} mm`
      : parsed.family === 'cubuk' ? `Çubuk ${String(size).replace('.', ',')} m` : 'Levha paketleri';
    let g = map.get(key);
    if (!g) {
      g = { key, label, family: parsed.family, portId: item.portId, rainOk: true, count: 0, tonnage: 0, unit: 0, items: [],
        coilWidth: 0, diameter: 0, barLength: 0, plateArea: 0, plateLength: 0 };
      map.set(key, g);
    }
    g.count += item.count; g.tonnage += item.tonnage;
    g.rainOk = g.rainOk && item.rainOk;
    g.items.push({ item, parsed });
    if (parsed.family === 'rulo') {
      g.coilWidth = parsed.width / 1000;
      g.diameter = Math.max(g.diameter, coilDiameter(item.tonnage / item.count, parsed.width));
    } else if (parsed.family === 'cubuk') {
      g.barLength = parsed.length;
    } else {
      g.plateArea += item.count * (parsed.width / 1000) * (parsed.length / 1000);
      g.plateLength = Math.max(g.plateLength, parsed.length / 1000);
    }
  }
  for (const g of map.values()) g.unit = g.tonnage / g.count;
  return [...map.values()];
}

/** Her dizi/blok için, alttan üste doğru sıralardaki birim sayısı. */
export function rowFill(s: Segment): number[][] {
  if (s.family === 'levha') return [Array(s.tiers).fill(1)];
  let left = s.count;
  return Array.from({ length: s.rows }, () => {
    const tiers: number[] = [];
    for (let t = 0; t < s.tiers && left > 0; t++) {
      const n = Math.min(left, s.family === 'rulo' ? s.across - t : s.across);
      tiers.push(n); left -= n;
    }
    return tiers;
  });
}

interface Fit {
  perRow: number; rowLength: number; across: number; tiers: number;
  unitLength: number; unitWidth: number; unitHeight: number;
  layersPerDeck: number; strengthLimited: boolean; plate?: boolean;
}

function fit(g: CargoGroup, breadth: number, height: number, strength: number, op: Operation): Fit | null {
  if (g.family === 'rulo') {
    if (!(g.diameter > 0) || !(g.coilWidth > 0) || g.diameter > height) return null;
    // Rulolar gözü gemi boyuna bakacak şekilde, enine diziler halinde istiflenir.
    const across = Math.floor(breadth / g.diameter);
    const byHeight = 1 + Math.floor((height - g.diameter) / (NEST * g.diameter));
    const byStrength = Math.floor((strength * g.diameter * g.coilWidth) / g.unit);
    const tiers = Math.min(MAX_COIL_TIERS, byHeight, byStrength, across);
    if (tiers < 1) return null;
    let perRow = 0;
    for (let t = 0; t < tiers; t++) perRow += across - t;
    return { across, rowLength: g.coilWidth, perRow, tiers, unitLength: g.coilWidth, unitWidth: g.diameter, unitHeight: g.diameter, layersPerDeck: 0,
      strengthLimited: byStrength < Math.min(MAX_COIL_TIERS, byHeight) };
  }
  if (g.family === 'cubuk') {
    if (!(op.bundleWidth > 0) || !(op.bundleHeight > 0) || !(g.barLength > 0)) return null;
    const across = Math.floor(breadth / op.bundleWidth + 1e-9);
    let layersPerDeck = 0;
    let tiers: number;
    if (op.forklift) {
      layersPerDeck = Math.max(1, Math.floor(op.forkliftHeight / op.bundleHeight + 1e-9));
      tiers = Math.floor(height / (layersPerDeck * op.bundleHeight) + 1e-9) * layersPerDeck;
    } else tiers = Math.floor(height / op.bundleHeight + 1e-9);
    tiers = Math.min(tiers, Math.floor((strength * g.barLength * op.bundleWidth) / g.unit));
    if (across < 1 || tiers < 1) return null;
    return { perRow: across * tiers, rowLength: g.barLength + BLOCK_GAP, across, tiers, unitLength: g.barLength,
      unitWidth: op.bundleWidth, unitHeight: op.bundleHeight, layersPerDeck, strengthLimited: false };
  }
  if (!(g.plateLength > 0) || !(breadth > 0)) return null;
  const stack = Math.min(op.plateStack, height);
  const tiers = Math.max(1, Math.floor(stack / (op.platePack || 0.3) + 1e-9));
  return { plate: true, perRow: 0, rowLength: Math.max(g.plateLength, g.plateArea / tiers / breadth), across: 1, tiers,
    unitLength: g.plateLength, unitWidth: breadth, unitHeight: op.platePack || 0.3, layersPerDeck: 0, strengthLimited: false };
}

export function planStowage(vessel: Vessel, groups: CargoGroup[], ports: Port[], op: Operation): StowagePlan {
  const order = new Map(ports.map((p, i) => [p.id, i]));
  const rank = (id: number) => order.get(id) ?? -1;
  // Yağmurdan etkilenen levha en sona kalır; diğerlerinde son tahliye limanının yükü önce girer.
  const queue = groups.map(g => ({ g, left: g.count })).sort((a, b) =>
    (a.g.family === 'levha' ? 1 : 0) - (b.g.family === 'levha' ? 1 : 0) || rank(b.g.portId) - rank(a.g.portId));
  const warnings = new Set<string>();

  const holds: HoldPlan[] = vessel.holds.map(hold => {
    let x = 0, floorArea = 0, usableLength = 0;
    const spans: HoldSpan[] = hold.sections.map(section => {
      const length = Math.max(0, section.length || 0);
      const end = section.endBreadth || hold.breadth;
      const span = { x, length, free: section.blocked ? 0 : length, section, breadth: Math.min(hold.breadth, end) };
      if (!section.blocked) { floorArea += length * (hold.breadth + end) / 2; usableLength += length; }
      x += length;
      return span;
    });
    return { hold, length: x, spans, segments: [], tonnage: 0, floorArea, usedLength: 0, usableLength };
  });

  for (const q of queue) {
    const g = q.g;
    for (const H of holds) for (const span of H.spans) {
      if (q.left <= 0 || span.section.blocked) continue;
      const breadth = span.breadth - SIDE_CLEARANCE;
      const f = fit(g, breadth, H.hold.height, H.hold.strength, op);
      if (!f) { warnings.add(`${g.label}, ${H.hold.name} "${span.section.name}" bölümüne ölçü veya zemin dayanımı nedeniyle sığmıyor.`); continue; }
      let count: number, length: number, rows: number;
      if (f.plate) {
        if (span.free + 1e-9 < g.plateLength) continue;
        const needed = Math.max(g.plateLength, f.rowLength * (q.left / g.count));
        const ratio = Math.min(1, span.free / needed);
        count = ratio >= 1 ? q.left : Math.floor(q.left * ratio);
        length = Math.min(needed, span.free);
        rows = 1;
      } else {
        const maxRows = Math.floor(span.free / f.rowLength + 1e-9);
        rows = Math.min(maxRows, Math.ceil(q.left / f.perRow));
        count = Math.min(q.left, rows * f.perRow);
        length = rows * f.rowLength;
      }
      if (count < 1) continue;
      const tonnage = count * g.unit;
      if ((H.tonnage + tonnage) / H.floorArea > H.hold.strength) {
        warnings.add(`${H.hold.name} zemin yükü sınırında; ${g.label} bu ambara alınmadı.`); continue;
      }
      const seg: Segment = {
        no: 0, x: span.x + span.length - span.free, length, breadth, key: g.key, label: g.label, family: g.family,
        portId: g.portId, rainOk: g.rainOk, tapered: !!span.section.endBreadth, count, tonnage, rows, across: f.across,
        tiers: f.tiers, unitLength: f.unitLength, unitWidth: f.unitWidth, unitHeight: f.unitHeight,
        layersPerDeck: f.layersPerDeck, strengthLimited: f.strengthLimited, arrangement: '',
      };
      const used = rowFill(seg)[0].length;
      seg.arrangement = g.family === 'rulo' ? `${rows} dizi, ${used} sıra` : `${rows} blok, ${used} kat`;
      H.segments.push(seg);
      H.tonnage += tonnage; H.usedLength += length;
      span.free -= length; q.left -= count;
    }
  }

  let no = 0;
  for (const H of holds) H.segments.sort((a, b) => a.x - b.x).forEach(s => (s.no = ++no));
  const leftovers = queue.filter(q => q.left > 0).map(q => ({
    key: q.g.key, label: q.g.label, portId: q.g.portId, count: q.left, tonnage: q.left * q.g.unit,
    reason: 'Uygun boyda boş bölüm kalmadı',
  }));
  return { holds, leftovers, warnings: [...warnings], planned: holds.reduce((s, h) => s + h.tonnage, 0),
    left: leftovers.reduce((s, l) => s + l.tonnage, 0) };
}

export function trackItems(plan: StowagePlan, groups: CargoGroup[]): Tracking[] {
  const placed = new Map<string, number>();
  for (const h of plan.holds) for (const s of h.segments) placed.set(s.key, (placed.get(s.key) ?? 0) + s.count);
  const rows: Tracking[] = [];
  for (const g of groups) {
    let left = placed.get(g.key) ?? 0;
    for (const { item } of g.items) {
      const take = Math.min(item.count, left);
      left -= take;
      const planned = take * (item.tonnage / item.count);
      rows.push({ item, planned, remaining: item.tonnage - planned,
        status: planned + 1e-6 < item.min ? 'Alt sınırın altında' : item.max > 0 && planned > item.max + 1e-6 ? 'Üst sınırın üstünde' : 'Aralıkta' });
    }
  }
  return rows.sort((a, b) => a.item.line - b.item.line);
}
