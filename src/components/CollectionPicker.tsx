import { useEffect, useState } from 'react';
import type { ArchiveStore } from '../app/useArchive';
import { historicalExample } from '../domain/historicalExample';

export function CollectionPicker({ store, create }: { store: ArchiveStore; create: () => void }) {
  const current = store.archive!;
  const [opening, setOpening] = useState<string>();
  const [items, setItems] = useState([{ id: current.id, name: current.name }]);
  useEffect(() => {
    let active = true;
    void store.listArchives().then(list => { if (active) setItems(list); }).catch(() => {});
    return () => { active = false; };
  }, [store.listArchives, current.id, current.name]);

  async function select(id: string) {
    if (id === '+') return create();
    setOpening(id);
    try {
      await store.selectArchive(id);
      window.location.hash = '/tree';
    } catch {
      // The archive store displays the error and keeps the current tree open.
    } finally {
      setOpening(undefined);
    }
  }

  return <label className="collection-picker">Изабрана збирка
    <select value={opening ?? current.id} disabled={store.status === 'saving'} onChange={event => void select(event.target.value)}>
      {items.map(item => <option key={item.id} value={item.id}>
        {opening === historicalExample.id && item.id === opening ? 'Учитавање Немањића…' : item.name}
      </option>)}
      <option value="+">＋ Нова збирка…</option>
    </select>
  </label>;
}
