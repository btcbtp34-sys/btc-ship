import { CargoItem, Operation, Port, Vessel, Voyage } from './models';

/** Sunum verisi. Gemi, liman, kalem ve tonajların tamamı kurgudur; sunuma göre buradan değiştirin. */
export const PRODUCT_NAME = 'İstif Planı';

export const VOYAGE: Voyage = {
  loadPort: 'İskenderun', number: '2027-014', stowageFactor: '0,62 m³/t', dockDensity: '1,021 t/m³',
  lastCargo: 'Dökme buğday', draftAft: 6.1, draftMid: 5.85, draftFore: 5.6,
};

export const PORTS: Port[] = [
  { id: 1, name: 'Valencia', handling: 'Vinç', maxUnit: 30 },
  { id: 2, name: 'Leixões', handling: 'Vinç + forklift', maxUnit: 18 },
  { id: 3, name: 'Bilbao', handling: 'Forklift', maxUnit: 10 },
];

export const OPERATION: Operation = {
  forklift: true, forkliftHeight: 2, bundleWidth: 0.55, bundleHeight: 0.5, plateStack: 2.5, platePack: 0.25, trimNotice: 300,
};

const item = (line: number, code: string, description: string, portId: number, count: number, tonnage: number, min: number, max: number): CargoItem =>
  ({ id: line, line, code, description, portId, count, tonnage, min, max, rainOk: !description.startsWith('Levha') });

export const CARGO: CargoItem[] = [
  item(1, 'RS-27', 'Rulo S275JR 2,50x1250', 1, 42, 520.8, 480, 540),
  item(2, 'RS-27', 'Rulo S275JR 3,00x1250', 1, 36, 457.2, 430, 480),
  item(3, 'RS-27', 'Rulo S275JR 5,00x1250', 1, 28, 364, 340, 385),
  item(4, 'RS-35', 'Rulo S355J2 4,00x1350', 2, 40, 576, 540, 600),
  item(5, 'RS-35', 'Rulo S355J2 6,00x1350', 2, 32, 473.6, 440, 490),
  item(6, 'RS-35', 'Rulo S355J2 9,00x1600', 2, 24, 420, 390, 440),
  item(7, 'CB-42', 'Çubuk B420C 12 m', 3, 320, 672, 620, 700),
  item(8, 'CB-42', 'Çubuk B420C 10 m', 3, 260, 455, 420, 480),
  item(9, 'CB-50', 'Çubuk B500B 12 m', 2, 280, 588, 550, 610),
  item(10, 'LV-35', 'Levha S355J2 10x2000x6000', 1, 22, 103.4, 95, 110),
  item(11, 'LV-35', 'Levha S355J2 15x1500x6000', 1, 18, 76.5, 70, 80),
  item(12, 'LV-35', 'Levha S275JR 8x2000x4000', 1, 16, 48, 44, 52),
];

/** İlk gemi planlamada kullanılan gemidir. Ambarlar kıçtan başa sıralıdır. */
export const VESSELS: Vessel[] = [
  { name: 'MV Poyraz Yıldızı', note: 'İki ambar, baş ambar daralıyor', holds: [
    { name: 'Ambar 2', breadth: 13.4, height: 8.2, strength: 18, type: 'Box', sections: [
      { name: 'Kıç perde payı', length: 1.2, blocked: true }, { name: 'Ana bölüm', length: 32.5 }] },
    { name: 'Ambar 1', breadth: 13.4, height: 8.2, strength: 18, type: 'Standart', sections: [
      { name: 'Ana bölüm', length: 18.2 }, { name: 'Ara kiriş', length: 1, blocked: true },
      { name: 'Baş bölüm', length: 9.5, endBreadth: 9.2 }] },
  ] },
  { name: 'MV Lodos Ticaret', note: 'Tek uzun ambar, arada bir kiriş', holds: [
    { name: 'Ambar 1', breadth: 14.2, height: 8.6, strength: 20, type: 'Box', sections: [
      { name: 'Kıç bölüm', length: 34 }, { name: 'Ara kiriş', length: 1.2, blocked: true },
      { name: 'Orta bölüm', length: 24 }, { name: 'Baş bölüm', length: 10, endBreadth: 10.4 }] },
  ] },
  { name: 'MV Karayel Umut', note: 'Üç kısa ambar', holds: [
    { name: 'Ambar 3', breadth: 12.6, height: 7.6, strength: 15, type: 'Standart', sections: [{ name: 'Ana bölüm', length: 19 }] },
    { name: 'Ambar 2', breadth: 12.6, height: 7.6, strength: 15, type: 'Standart', sections: [{ name: 'Ana bölüm', length: 19 }] },
    { name: 'Ambar 1', breadth: 12.6, height: 7.6, strength: 15, type: 'Standart', sections: [{ name: 'Ana bölüm', length: 16, endBreadth: 9.4 }] },
  ] },
];
