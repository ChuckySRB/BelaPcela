import { useEffect, useState } from 'react';
import type { ArchiveStore } from '../app/useArchive';
export function CollectionPicker({ store, create }: { store: ArchiveStore; create: () => void }) {
  const current = store.archive!;
  const [items, setItems] = useState([{ id: current.id, name: current.name }]);
  useEffect(() => {
    let active = true;
    void store.listArchives().then(list => { if (active) setItems(list); }).catch(() => {});
    return () => { active = false; };
  }, [current.id, current.name]);
  return <label className="collection-picker">Изабрана збирка<select value={current.id} disabled={store.status === 'saving'} onChange={event => {
    const id = event.target.value;
    if (id === '+') create();
    else void store.selectArchive(id).then(() => { window.location.hash = '/tree'; }).catch(() => {});
  }}>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}<option value="+">＋ Нова збирка…</option></select></label>;
}
