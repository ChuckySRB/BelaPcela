import type { FamilyArchive, Person, ParentChildRelationship } from './model';

export const genderLabels = { male: 'Мушки', female: 'Женски', unknown: 'Није наведено' };
export const gendered = (person: Person | undefined, male: string, female: string, neutral = `${male} / ${female}`) => person?.gender === 'male' ? male : person?.gender === 'female' ? female : neutral;
export type Kinship = { label: string; detail: string; category: 'self' | 'direct' | 'relative' | 'partner' | 'affinal' | 'unrelated' | 'asserted' };

export function sharedParents(archive: FamilyArchive, a: string, b: string) {
  const parents = new Set(archive.parentChildRelationships.filter(r => r.childId === a).map(r => r.parentId));
  return archive.parentChildRelationships.filter(r => r.childId === b && parents.has(r.parentId)).map(r => r.parentId);
}
export function siblingRelation(archive: FamilyArchive, a: string, b: string): Kinship | undefined {
  if (a === b) return;
  const shared = sharedParents(archive, a, b);
  if (!shared.length) return;
  const person = archive.people.find(p => p.id === b);
  const nonBiological = archive.parentChildRelationships.some(r => shared.includes(r.parentId) && [a, b].includes(r.childId) && r.kind !== 'biological');
  const sibling = gendered(person, 'Брат', 'Сестра');
  if (nonBiological) return { category: 'direct', label: sibling + ' · породична веза', detail: 'Заједничко усвојитељско или друго родитељство.' };
  if (shared.length > 1) return { category: 'direct', label: sibling, detail: 'Најмање два заједничка уписана родитеља.' };
  const hasOtherParent = (id: string) => archive.parentChildRelationships.some(r => r.childId === id && r.kind === 'biological' && r.parentId !== shared[0]);
  if (hasOtherParent(a) && hasOtherParent(b)) return { category: 'direct', label: gendered(person, 'Полубрат', 'Полусестра'), detail: 'Један заједнички биолошки родитељ и два различита друга родитеља.' };
  return { category: 'direct', label: sibling, detail: 'Један заједнички уписан родитељ. Други родитељ није познат за обе особе.' };
}

type Step = { distance: number; first?: string; nonBiological: boolean };
function ancestors(id: string, parents: Map<string, ParentChildRelationship[]>) {
  const found = new Map<string, Step>([[id, { distance: 0, nonBiological: false }]]);
  const queue = [id];
  for (let i = 0; i < queue.length; i++) {
    const step = found.get(queue[i])!;
    for (const edge of parents.get(queue[i]) || []) if (!found.has(edge.parentId)) {
      found.set(edge.parentId, { distance: step.distance + 1, first: step.first || edge.parentId, nonBiological: step.nonBiological || edge.kind !== 'biological' }); queue.push(edge.parentId);
    }
  }
  return found;
}
function lineLabel(person: Person, distance: number, up: boolean) {
  const terms = up ? [['Отац', 'Мајка'], ['Деда', 'Баба'], ['Прадеда', 'Прабаба'], ['Чукундеда', 'Чукунбаба']] : [['Син', 'Ћерка'], ['Унук', 'Унука'], ['Праунук', 'Праунука'], ['Чукунунук', 'Чукунунука']];
  const pair = terms[distance - 1];
  return pair ? gendered(person, pair[0], pair[1]) : `${up ? 'Предак' : 'Потомак'} · ${distance}. колено`;
}

/** Derived from recorded parentage, never traversing a partner to claim blood kinship.
 * Common-ancestor distances are iterative and have no generation cap.
 * Terminology: https://sr.wikipedia.org/wiki/Српски_сроднички_изрази
 */
export function kinshipFromFocus(archive: FamilyArchive, focusId: string): Map<string, Kinship> {
  const result = new Map<string, Kinship>();
  const people = new Map(archive.people.map(p => [p.id, p]));
  const focus = people.get(focusId); if (!focus) return result;
  const parents = new Map<string, ParentChildRelationship[]>();
  for (const r of archive.parentChildRelationships) { const list = parents.get(r.childId) || []; list.push(r); parents.set(r.childId, list); }
  const from = ancestors(focusId, parents);
  for (const target of archive.people) {
    if (target.id === focusId) { result.set(target.id, { category: 'self', label: 'Централна особа', detail: 'Сродство је израчунато у односу на ову особу.' }); continue; }
    const to = ancestors(target.id, parents);
    let best: { up: Step; down: Step; ancestor: string } | undefined;
    for (const [id, down] of to) {
      const up = from.get(id); if (!up) continue;
      if (!best || up.distance + down.distance < best.up.distance + best.down.distance || up.distance + down.distance === best.up.distance + best.down.distance && Number(up.nonBiological || down.nonBiological) < Number(best.up.nonBiological || best.down.nonBiological)) best = { up, down, ancestor: id };
    }
    if (!best) continue;
    const u = best.up.distance, d = best.down.distance;
    let label: string; let category: Kinship['category'] = 'relative';
    const sibling = siblingRelation(archive, focusId, target.id);
    if (!d) { label = lineLabel(target, u, true); category = 'direct'; }
    else if (!u) { label = lineLabel(target, d, false); category = 'direct'; }
    else if (u === 1 && d === 1 && sibling) { result.set(target.id, sibling); continue; }
    else if (u === 2 && d === 1) label = gendered(target, people.get(best.up.first!)?.gender === 'male' ? 'Стриц' : people.get(best.up.first!)?.gender === 'female' ? 'Ујак' : 'Стриц / ујак', 'Тетка');
    else if (u === 1 && d === 2) label = people.get(best.down.first!)?.gender === 'female' ? gendered(target, 'Сестрић', 'Сестричина') : people.get(best.down.first!)?.gender === 'male' ? gendered(target, 'Братанац', 'Братаница') : gendered(target, 'Нећак', 'Нећака');
    else if (u === 2 && d === 2) {
      const branch = people.get(best.down.first!); const parent = people.get(best.up.first!);
      const side = branch?.gender === 'female' ? 'тетке' : branch?.gender === 'male' ? parent?.gender === 'male' ? 'стрица' : parent?.gender === 'female' ? 'ујака' : 'стрица / ујака' : 'сродника родитеља';
      label = `${gendered(target, 'Брат', 'Сестра')} од ${side}`;
    } else label = `${gendered(target, 'Рођак', 'Рођака')} · ${u + d}. степен`;
    const nonBiological = best.up.nonBiological || best.down.nonBiological;
    result.set(target.id, { category, label: label + (nonBiological ? ' · породична линија' : ''), detail: `${u} корака навише и ${d} наниже преко ${people.get(best.ancestor)?.name || 'заједничког претка'}. ${nonBiological ? 'Линија укључује усвојење или друго родитељство.' : 'Према уписаним родитељима.'}` });
  }
  // Direct assertions remain useful when parents are unknown; do not invent ancestry.
  for (const r of archive.kinshipAssertions) if (r.personIds.includes(focusId)) {
    const id = r.personIds.find(id => id !== focusId)!;
    if (!result.has(id)) result.set(id, { category: 'asserted', label: r.label, detail: 'Непосредно забележено сродство, без изведене линије предака.' });
  }
  for (const r of archive.partnerships) if (r.personIds.includes(focusId)) {
    const id = r.personIds.find(id => id !== focusId)!;
    const old = result.get(id);
    result.set(id, { category: 'partner', label: r.kind === 'married' ? gendered(people.get(id), 'Супруг', 'Супруга') : gendered(people.get(id), 'Партнер', 'Партнерка'), detail: old ? `Забележена партнерска веза. Такође: ${old.label}. ${old.detail}` : 'Забележена партнерска веза са централном особом.' });
    for (const person of archive.people) if (!result.has(person.id)) {
      const parent = (parents.get(id) || []).some(edge => edge.parentId === person.id);
      const sibling = siblingRelation(archive, id, person.id);
      if (!parent && !sibling) continue;
      const spouse = people.get(id);
      const label = r.kind !== 'married' || !spouse?.gender || spouse.gender === 'unknown'
        ? parent ? 'Родитељ партнера' : 'Брат / сестра партнера'
        : parent ? spouse.gender === 'male' ? gendered(person, 'Свекар', 'Свекрва') : gendered(person, 'Таст', 'Ташта')
          : spouse.gender === 'male' ? gendered(person, 'Девер', 'Заова') : gendered(person, 'Шурак', 'Свастика');
      result.set(person.id, { category: 'affinal', label, detail: `Преко партнерске везе са ${spouse?.name || 'партнером'}. ${sibling?.detail || ''}` });
    }
  }
  // In-laws receive a descriptive label but remain visually secondary. Only one
  // partner step is allowed; partners of partners do not become family by inference.
  for (const r of archive.partnerships) for (const [a, b] of [r.personIds, [...r.personIds].reverse()]) {
    const kin = result.get(a);
    if (kin && ['direct', 'relative', 'asserted'].includes(kin.category) && !result.has(b)) {
      let label = `${gendered(people.get(b), 'Партнер', 'Партнерка')} сродника`;
      if (r.kind === 'married') {
        if (kin.label === 'Стриц' && people.get(b)?.gender === 'female') label = 'Стрина';
        if (kin.label === 'Ујак' && people.get(b)?.gender === 'female') label = 'Ујна';
        if (kin.label === 'Тетка' && people.get(b)?.gender === 'male') label = 'Теча';
        if (['Син', 'Брат', 'Полубрат'].includes(kin.label) && people.get(b)?.gender === 'female') label = 'Снаја';
        if (['Ћерка', 'Сестра', 'Полусестра'].includes(kin.label) && people.get(b)?.gender === 'male') label = 'Зет';
      }
      result.set(b, { category: 'affinal', label, detail: `Партнерска веза са ${people.get(a)?.name || 'сродником'} (${kin.label.toLocaleLowerCase('sr')}).` });
    }
  }
  for (const person of archive.people) if (!result.has(person.id)) result.set(person.id, { category: 'unrelated', label: 'Без утврђеног сродства', detail: 'У збирци нема забележене линије сродства са централном особом.' });
  return result;
}
