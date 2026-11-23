/// <reference types="node" />
import 'fake-indexeddb/auto';
import { Blob as NativeBlob } from 'node:buffer';
import type Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FamilyArchive } from '../domain/model';
import { createEmptyArchive } from '../domain/archive';
import { kinshipFromFocus, siblingRelation } from '../domain/kinship';
import { personDeletionVersion } from '../domain/personDeletion';
import { applyCommand } from '../services/commands';
import { CommandDispatcher } from '../services/CommandDispatcher';
import { ArchiveRepository } from '../storage/ArchiveRepository';
import { createFamilyDatabase } from '../storage/database';
import { GraphProjectionService } from '../graph/GraphProjectionService';
import { familyTreeLayout } from '../graph/familyTreeLayout';
import { demoArchive } from '../domain/fixtures';

function family(): FamilyArchive {
  const archive = createEmptyArchive('Test');
  const genders = { me: 'male', dad: 'male', mom: 'female', grandpa: 'male', grandma: 'female', brother: 'male', sister: 'female', half: 'female', other: 'female', uncle: 'male', cousin: 'female', nephew: 'male', niece: 'female', wife: 'female', fatherInLaw: 'male', sisterInLaw: 'female', outsider: 'male', son: 'male', auntInLaw: 'female' } as const;
  archive.people = Object.entries(genders).map(([id, gender]) => ({ id, gender }));
  archive.parentChildRelationships = [['grandpa','dad'],['grandma','dad'],['grandpa','uncle'],['grandma','uncle'],['dad','me'],['mom','me'],['dad','brother'],['mom','brother'],['dad','sister'],['mom','sister'],['dad','half'],['other','half'],['uncle','cousin'],['brother','nephew'],['sister','niece'],['me','son'],['wife','son'],['fatherInLaw','wife'],['fatherInLaw','sisterInLaw']].map(([parentId,childId]) => ({ id: `${parentId}-${childId}`, parentId, childId, kind: 'biological' }));
  archive.partnerships = [{ id: 'marriage', personIds: ['me','wife'], kind: 'married' }, { id: 'uncle-wife', personIds: ['uncle','auntInLaw'], kind: 'married' }];
  return archive;
}
const databases: Dexie[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const db of databases.splice(0)) { db.close(); await db.delete(); } });

describe('relative to the focused person', () => {
  it('names direct, collateral and marital relatives without treating in-laws as ancestry', () => {
    const map = kinshipFromFocus(family(), 'me');
    for (const [id, label] of Object.entries({ dad:'Отац', mom:'Мајка', grandpa:'Деда', brother:'Брат', sister:'Сестра', half:'Полусестра', son:'Син', uncle:'Стриц', cousin:'Сестра од стрица', nephew:'Братанац', niece:'Сестричина', wife:'Супруга', fatherInLaw:'Таст', sisterInLaw:'Свастика', auntInLaw:'Стрина' })) expect(map.get(id)?.label, id).toBe(label);
    expect(map.get('grandpa')?.category).toBe('direct');
    expect(map.get('uncle')?.category).toBe('relative');
    expect(map.get('fatherInLaw')?.category).toBe('affinal');
    expect(map.get('other')?.category).toBe('unrelated');
    expect(map.get('outsider')?.category).toBe('unrelated');
  });
  it('recalculates maternal terms, uses neutral unknown gender and explains adoption/partial parentage', () => {
    const archive = family(); archive.people.find(p => p.id === 'dad')!.gender = 'female';
    expect(kinshipFromFocus(archive, 'me').get('uncle')?.label).toBe('Ујак');
    delete archive.people.find(p => p.id === 'uncle')!.gender;
    expect(kinshipFromFocus(archive, 'me').get('uncle')?.label).toContain('Тетка');
    archive.parentChildRelationships = archive.parentChildRelationships.filter(r => r.id !== 'other-half');
    expect(siblingRelation(archive, 'me', 'half')?.label).toBe('Сестра');
    archive.parentChildRelationships.find(r => r.id === 'dad-half')!.kind = 'adoptive';
    expect(siblingRelation(archive, 'me','half')?.label).toContain('породична веза');
    expect(kinshipFromFocus(archive, 'son').get('me')?.label).toBe('Отац');
  });
  it('ignores lateral assertion edges in layout and suppresses redundant sibling overlays', () => {
    const archive = family(); const projection = new GraphProjectionService();
    const view = { mode: 'whole' as const, focusPersonId: 'me', collapsedBranches: [] };
    const before = familyTreeLayout(projection.project(archive, view));
    archive.kinshipAssertions.push({ id:'extra', personIds:['me','brother'], label:'Брат / сестра' });
    expect(projection.project(archive, view).edges.some(e => e.id === 'assertion:extra')).toBe(false);
    expect(familyTreeLayout(projection.project(archive, view))).toEqual(before);
    archive.kinshipAssertions.push({ id:'unknown', personIds:['me','outsider'], label:'Брат / сестра' });
    expect(projection.project(archive, view).edges.some(e => e.id === 'assertion:unknown')).toBe(true);
    expect(familyTreeLayout(projection.project(archive, view))).toEqual(before);
    expect(() => applyCommand(archive, {type:'addRelative', anchorId:'me', relationship:'sibling',target:{existingPersonId:'brother'}})).toThrow('заједничких родитеља');
  });
  it('keeps distant generation calculations iterative and gives explicit generation numbers', () => {
    const archive = createEmptyArchive('Long line');
    archive.people = Array.from({length:1001},(_,i)=>({id:String(i), gender:'male'}));
    archive.parentChildRelationships=archive.people.slice(1).map((p,i)=>({id:p.id,parentId:String(i),childId:p.id,kind:'biological'}));
    const map=kinshipFromFocus(archive,'1000');
    expect(map.get('0')?.label).toBe('Предак · 1000. колено');
    expect(map.get('0')?.category).toBe('direct');
  });
});

describe('gender and person deletion persistence', () => {
  async function setup(archive = demoArchive) {
    const db=createFamilyDatabase(`orientation-${crypto.randomUUID()}`); databases.push(db);
    const repository=new ArchiveRepository(db); const initial=await repository.initialize(archive);
    return {db,repository,dispatcher:new CommandDispatcher(repository,initial)};
  }
  it('saves, reloads and undoes gender, including an explicit unspecified choice', async () => {
    const legacy = structuredClone(demoArchive); delete legacy.people.find(p => p.id === 'nikola')!.gender;
    const {repository,dispatcher}=await setup(legacy);
    await dispatcher.execute({type:'updatePerson',personId:'nikola',changes:{gender:'male'}});
    expect((await repository.load()).archive.people.find(p=>p.id==='nikola')?.gender).toBe('male');
    await dispatcher.undo(); expect(dispatcher.current.archive.people.find(p=>p.id==='nikola')?.gender).toBeUndefined();
    await dispatcher.redo(); await dispatcher.execute({type:'updatePerson',personId:'nikola',changes:{gender:'unknown'}});
    expect((await repository.load()).archive.people.find(p=>p.id==='nikola')?.gender).toBe('unknown');
  });
  it('deletes references atomically, retains originals and shared events, then undoes/redoes', async () => {
    const {repository,dispatcher}=await setup();
    await dispatcher.execute({type:'saveEvent',details:{type:'marriage',participants:[{personId:'nikola',role:'spouse'},{personId:'ana',role:'spouse'}]}});
    const original=new NativeBlob(['letter'],{type:'text/plain'}) as Blob;
    await dispatcher.execute({type:'addMedia',items:[{id:'file',alt:'Letter',originalFilename:'letter.txt',mimeType:'text/plain',size:6,links:[{entityType:'person',entityId:'nikola'},{entityType:'person',entityId:'ana'},{entityType:'event',entityId:'b-n'}]}]},[{id:'file',original}]);
    const before=dispatcher.current.archive;
    await dispatcher.execute({type:'deletePerson',personId:'nikola',expectedVersion:personDeletionVersion(before,'nikola')});
    const after=(await repository.load()).archive;
    expect(after.people).toHaveLength(before.people.length-1);
    expect(after.parentChildRelationships.some(r=>r.parentId==='nikola'||r.childId==='nikola')).toBe(false);
    expect(after.events.some(e=>e.id==='b-n')).toBe(false);
    expect(after.events.find(e=>e.type==='marriage')?.participants).toEqual([{personId:'ana',role:'spouse'}]);
    expect(after.media[0].links).toEqual([{entityType:'person',entityId:'ana'}]);
    expect(await (await repository.getMediaBlob(after.id,'file','original'))?.text()).toBe('letter');
    await dispatcher.undo(); expect(dispatcher.current.archive.people.map(p=>p.id)).toEqual(before.people.map(p=>p.id));
    expect(dispatcher.current.archive.media[0].links).toEqual(before.media[0].links);
    await dispatcher.redo(); expect(dispatcher.current.archive.people.some(p=>p.id==='nikola')).toBe(false);
  });
  it('rejects an old confirmation and rolls back a failed delete without affecting history', async () => {
    const {db,repository,dispatcher}=await setup(); const version=personDeletionVersion(dispatcher.current.archive,'nikola');
    await dispatcher.execute({type:'updatePerson',personId:'nikola',changes:{nickname:'New'}});
    await expect(dispatcher.execute({type:'deletePerson',personId:'nikola',expectedVersion:version})).rejects.toThrow('промењени');
    const before=await repository.load();
    vi.spyOn(db.table('people'),'bulkDelete').mockRejectedValueOnce(new Error('Quota'));
    await expect(dispatcher.execute({type:'deletePerson',personId:'nikola',expectedVersion:personDeletionVersion(before.archive,'nikola')})).rejects.toThrow('Quota');
    expect(await repository.load()).toEqual(before); expect(dispatcher.undoLabel).toBe('Измена особе');
  });
});
