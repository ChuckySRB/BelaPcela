import { familyTreeLayout } from './familyTreeLayout';
import type { FamilyTreeLayout, GraphProjection, LayoutService } from './types';

export class FamilyTreeLayoutService implements LayoutService {
  private cancel?: () => void;

  async layout(projection: GraphProjection): Promise<FamilyTreeLayout> {
    this.cancel?.();
    if (typeof Worker === 'undefined' || projection.nodes.length < 250) return familyTreeLayout(projection);

    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });
      const finish = () => {
        clearTimeout(timer);
        worker.terminate();
        if (this.cancel === cancel) this.cancel = undefined;
      };
      const fail = (message: string) => { finish(); reject(new Error(message)); };
      const cancel = () => fail('Layout superseded.');
      const timer = setTimeout(() => fail('Layout timed out.'), 60_000);
      this.cancel = cancel;
      worker.onmessage = (event: MessageEvent<{ result?: FamilyTreeLayout }>) => {
        if (event.data.result) { finish(); resolve(event.data.result); }
        else fail('Layout failed.');
      };
      worker.onerror = () => fail('Layout worker failed.');
      worker.postMessage(projection);
    });
  }
}
