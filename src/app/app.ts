import { Component, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NumPipe } from './core/format';
import { Page, PlanStore } from './core/plan-store';
import { PRODUCT_NAME } from './core/sample-data';
import { CargoPage } from './pages/cargo-page';
import { FleetPage } from './pages/fleet-page';
import { PlanPage } from './pages/plan-page';
import { VesselPage } from './pages/vessel-page';
import { VoyagePage } from './pages/voyage-page';

@Component({
  selector: 'app-root',
  imports: [PlanPage, VoyagePage, VesselPage, CargoPage, FleetPage, NumPipe, FormsModule],
  templateUrl: './app.html',
})
export class App {
  readonly store = inject(PlanStore);
  readonly product = PRODUCT_NAME;
  readonly pages: { id: Page; title: string; icon: string }[] = [
    { id: 'plan', title: 'Yerleşim planı', icon: 'M5 4h5v7H5zM14 4h5v4h-5zM14 12h5v8h-5zM5 15h5v5H5z' }, { id: 'yuk', title: 'Yük listesi', icon: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01' }, { id: 'sefer', title: 'Sefer ve rota', icon: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.400-6.500 11-6.500 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
    { id: 'gemi', title: 'Gemi ve ambarlar', icon: 'M3 14h18l-2.500 5.500h-13zM7 14V8h6v6M10 8V4' }, { id: 'filo', title: 'Gemi karşılaştırma', icon: 'M4 8h14M15 4.500L18.500 8 15 11.500M20 16H6M9 12.500L5.500 16 9 19.500' },
  ];
  constructor() { effect(() => { this.store.page(); scrollTo(0, 0); }); }
  open(page: Page) { this.store.page.set(page); }
  title() { return this.pages.find(p => p.id === this.store.page())!.title; }
  print() { window.print(); }
}
