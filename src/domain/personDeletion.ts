import type { FamilyArchive } from './model';
import { DomainError } from './validation';

export function personDeletionImpact(archive: FamilyArchive, personId: string) {
  const person = archive.people.find(p => p.id === personId);
  if (!person) throw new DomainError('Особа више није у збирци.');
  const parents = archive.parentChildRelationships.filter(r => r.parentId === personId || r.childId === personId);
  const partners = archive.partnerships.filter(r => r.personIds.includes(personId));
  const assertions = archive.kinshipAssertions.filter(r => r.personIds.includes(personId));
  const events = archive.events.filter(e => e.participants.some(p => p.personId === personId));
  const removedEvents = events.filter(e => ['birth', 'death'].includes(e.type) && e.participants.some(p => p.personId === personId && p.role === 'subject'));
  const removedIds = new Set(removedEvents.map(e => e.id));
  const media = archive.media.filter(m => m.links?.some(l => l.entityType === 'person' && l.entityId === personId || l.entityType === 'event' && removedIds.has(l.entityId)));
  return { person, parents, partners, assertions, events, removedEvents, media };
}
export const personDeletionVersion = (archive: FamilyArchive, id: string) => JSON.stringify(personDeletionImpact(archive, id));

/** Remove references atomically; retain other people, shared events and all originals. */
export function deletePerson(archive: FamilyArchive, id: string, expectedVersion: string) {
  if (personDeletionVersion(archive, id) !== expectedVersion) throw new DomainError('Особа или повезани записи су промењени. Поново прегледајте брисање.');
  const removedEvents = new Set(personDeletionImpact(archive, id).removedEvents.map(e => e.id));
  archive.people = archive.people.filter(p => p.id !== id);
  archive.parentChildRelationships = archive.parentChildRelationships.filter(r => r.parentId !== id && r.childId !== id);
  archive.partnerships = archive.partnerships.filter(r => !r.personIds.includes(id));
  archive.kinshipAssertions = archive.kinshipAssertions.filter(r => !r.personIds.includes(id));
  archive.events = archive.events.filter(e => !removedEvents.has(e.id)).map(e => ({ ...e, participants: e.participants.filter(p => p.personId !== id) }));
  archive.media = archive.media.map(m => ({ ...m, ...(m.links ? { links: m.links.filter(l => !(l.entityType === 'person' && l.entityId === id || l.entityType === 'event' && removedEvents.has(l.entityId))) } : {}) }));
}
