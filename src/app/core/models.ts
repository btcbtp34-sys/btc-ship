export type Family = 'rulo' | 'levha' | 'cubuk' | 'bilinmiyor';
export type Handling = 'Vinç' | 'Forklift' | 'Vinç + forklift';

export interface Port { id: number; name: string; handling: Handling; maxUnit: number; }

export interface HoldSection {
  name: string;
  length: number;
  /** Yük konulamayan bölge (perde, kiriş vb.) */
  blocked?: boolean;
  /** Daralan bölümün baş tarafındaki genişliği */
  endBreadth?: number | null;
}

/** Ambarlar kıçtan başa doğru sıralıdır. */
export interface Hold {
  name: string; breadth: number; height: number; strength: number;
  type: 'Box' | 'Standart'; sections: HoldSection[];
}

export interface Vessel { name: string; note: string; holds: Hold[]; }

export interface Voyage {
  loadPort: string; number: string; stowageFactor: string; dockDensity: string;
  lastCargo: string; draftAft: number; draftMid: number; draftFore: number;
}

export interface Operation {
  forklift: boolean; forkliftHeight: number; bundleWidth: number; bundleHeight: number;
  plateStack: number; platePack: number; trimNotice: number;
}

export interface CargoItem {
  id: number; line: number; code: string; description: string; portId: number;
  min: number; max: number; count: number; tonnage: number; rainOk: boolean;
}

export interface ParsedCargo {
  family: Family; grade: string; thickness: number; width: number; length: number;
}

export interface CargoGroup {
  key: string; label: string; family: Family; portId: number; rainOk: boolean;
  count: number; tonnage: number; unit: number;
  items: { item: CargoItem; parsed: ParsedCargo }[];
  coilWidth: number; diameter: number; barLength: number; plateArea: number; plateLength: number;
}

export interface Segment {
  no: number; x: number; length: number; breadth: number;
  key: string; label: string; family: Family; portId: number; rainOk: boolean; tapered: boolean;
  count: number; tonnage: number;
  /** Boyuna dizi sayısı ve dizide yan yana gelen birim */
  rows: number; across: number; tiers: number;
  unitLength: number; unitWidth: number; unitHeight: number;
  layersPerDeck: number;
  strengthLimited: boolean;
  arrangement: string;
}

export interface HoldSpan { x: number; length: number; free: number; breadth: number; section: HoldSection; }

export interface HoldPlan {
  hold: Hold; length: number; spans: HoldSpan[]; segments: Segment[];
  tonnage: number; floorArea: number; usedLength: number; usableLength: number;
}

export interface Leftover { key: string; label: string; portId: number; count: number; tonnage: number; reason: string; }
export interface StowagePlan { holds: HoldPlan[]; leftovers: Leftover[]; warnings: string[]; planned: number; left: number; }

export interface Tracking {
  item: CargoItem; planned: number; remaining: number; status: 'Alt sınırın altında' | 'Üst sınırın üstünde' | 'Aralıkta';
}
export interface Check { title: string; ok: boolean; detail: string; }
