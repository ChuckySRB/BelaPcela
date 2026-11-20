import { familyTreeLayout } from './familyTreeLayout';
import type { GraphProjection } from './types';
self.onmessage = (event: MessageEvent<GraphProjection>) => {
  try { self.postMessage({ result: familyTreeLayout(event.data) }); }
  catch { self.postMessage({ error: true }); }
};
