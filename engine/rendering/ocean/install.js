// Loaded only by games whose presentation asks for the ocean renderer: picks the quality tier
// this device can run and registers the renderer, view and controller.

import { OceanRenderer } from './OceanRenderer.js';
import { LiteOceanRenderer } from './LiteOceanRenderer.js';
import { OceanView } from './OceanView.js';
import { OceanController } from '../../input/OceanController.js';
import { chooseTier, probeCapabilities, oceanOverride } from './capabilities.js';

export function install(registries) {
  if (!registries.views.has('ocean')) registries.views.register('ocean', OceanView);
  if (!registries.controllers.has('ocean')) registries.controllers.register('ocean', OceanController);
  if (registries.renderers.has('ocean')) return;
  registries.renderers.register('ocean', (canvas, pres) => {
    const q = chooseTier(probeCapabilities(), oceanOverride());
    if (q.tier === 'full') {
      try { return new OceanRenderer(canvas, pres, { fft: q.fft, meshSegments: q.meshSegments, samples: q.samples, shafts: q.shafts }); }
      catch (error) {
        console.warn('Falling back to the simple ocean:', error.message);
        const fresh = canvas.cloneNode(); canvas.replaceWith(fresh);   // a canvas keeps its context type
        return Object.assign(new LiteOceanRenderer(fresh, pres), { replacedCanvas: fresh });
      }
    }
    console.info('Simple ocean: ' + q.reason);
    return new LiteOceanRenderer(canvas, pres);
  });
}
