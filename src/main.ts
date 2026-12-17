import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// Yazı tipi hazır olmadan sayfa açılırsa yazılar önce başka tiple gelip sonra kayar; en çok 1 sn beklenir.
const font = document.fonts.load('400 15px "Figtree Variable"', 'aşğİı').catch(() => []);
Promise.race([font, new Promise(done => setTimeout(done, 1000))])
  .then(() => bootstrapApplication(App, appConfig))
  .catch(err => console.error(err));
