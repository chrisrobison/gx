// The browser half of the ocean module: picks the quality tier this device can run and
// registers the renderer, view and controller.

import { OceanRenderer } from './render/OceanRenderer.js';
import { LiteOceanRenderer } from './render/LiteOceanRenderer.js';
import { OceanView } from './render/OceanView.js';
import { OceanController } from './OceanController.js';
import { chooseTier, probeCapabilities, oceanOverride } from './render/capabilities.js';

export function install(registries) {
  registries.views.register('ocean', OceanView);
  registries.controllers.register('ocean', OceanController);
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
