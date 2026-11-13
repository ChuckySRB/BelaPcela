import { useState } from 'react';
import { Modal } from '../../components/Modal';
import type { FamilyArchive } from '../../domain/model';
import { personLabel } from '../../domain/people';
import { personDeletionImpact, personDeletionVersion } from '../../domain/personDeletion';
import type { ArchiveCommand } from '../../services/commands';

export function DeletePersonDialog({ archive, personId, onSave, onClose, onReload }: { archive: FamilyArchive; personId: string; onSave: (command: ArchiveCommand) => Promise<void>; onClose: () => void; onReload: () => Promise<void> }) {
  const [confirmed, setConfirmed] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (!archive.people.some(p => p.id === personId)) return <Modal title="Обриши особу" onClose={onClose}><p>Особа више није у збирци.</p></Modal>;
  const impact = personDeletionImpact(archive, personId); const version = personDeletionVersion(archive, personId);
  return <Modal title="Обриши особу" onClose={() => { if (!busy) onClose(); }}>
    <h3>{personLabel(impact.person)}</h3><p>Биће обрисани профил и {impact.parents.length + impact.partners.length + impact.assertions.length} породичних веза ове особе.</p>
    <p>Бришу се њени догађаји рођења и смрти ({impact.removedEvents.length}). Из осталих догађаја уклања се само њено учешће. Друге особе, места, извори и све оригиналне датотеке остају сачувани.</p>
    <p>Повезани описи датотека ({impact.media.length}) остају у Архиву; уклањају се везе ка обрисаним записима. Брисање можете поништити у овој сесији.</p>
    <label className="checkbox-field"><input type="checkbox" disabled={busy} checked={confirmed === version} onChange={e => setConfirmed(e.target.checked ? version : null)} />Прегледао/ла сам последице и потврђујем брисање особе.</label>
    {error && <p role="alert" className="form-error">{error}</p>}{error && <button className="text-button" disabled={busy} onClick={async () => { setConfirmed(null); setBusy(true); try { await onReload(); setError(''); } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); } }}>Освежи збирку и поново прегледај</button>}
    <div className="editor-actions"><button className="button" disabled={busy} onClick={onClose}>Одустани</button><button className="button button--danger" disabled={busy || confirmed !== version} onClick={async () => { setBusy(true); setError(''); try { await onSave({ type: 'deletePerson', personId, expectedVersion: version }); } catch (cause) { setError((cause as Error).message); setBusy(false); } }}>Потврди брисање особе</button></div>
  </Modal>;
}
