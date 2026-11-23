import { describe, expect, it } from 'vitest';
import { demoArchive } from '../domain/fixtures';
import type { FamilyArchive } from '../domain/model';
import { GraphProjectionService } from '../graph/GraphProjectionService';
import { familyTreeLayout } from '../graph/familyTreeLayout';

const service = new GraphProjectionService();
const whole = { mode: 'whole' as const, focusPersonId: 'nikola', collapsedBranches: [] };

describe('genealogy projection', () => {
  it('collapses recorded descendants with unique counts and no canonical changes', () => {
    const before = JSON.stringify(demoArchive);
    const id = 'family:["ana","nikola"]';
    const collapsed = service.project(demoArchive, { ...whole, collapsedBranches: [id] });
    expect(collapsed.visiblePersonIds).toHaveLength(9);
    expect(collapsed.hiddenPersonIds).toEqual(['luka', 'sara']);
    expect(collapsed.branches[id]).toEqual({ collapsed: true, descendantCount: 2, hiddenCount: 2 });
    expect(collapsed.visiblePersonIds).toContain('mia');
    expect(collapsed.visiblePersonIds).toContain('danica');
    const nodeIds = new Set(collapsed.nodes.map(node => node.id));
    expect(collapsed.edges.every(edge => nodeIds.has(edge.source) && nodeIds.has(edge.target))).toBe(true);
    expect(JSON.stringify(demoArchive)).toBe(before);
    expect(service.project(demoArchive, whole).visiblePersonIds).toHaveLength(11);
  });
  it('retains focused ancestry and nested collapse state without counting people twice', () => {
    const inner = 'family:["ana","nikola"]';
    const outer = 'family:["jovan","milena"]';
    const state = { ...whole, collapsedBranches: [inner, outer] };
    const result = service.project(demoArchive, state);
    expect(result.hiddenPersonIds).toHaveLength(5);
    expect(result.visiblePersonIds).toEqual(expect.arrayContaining(['nikola', 'jovan', 'milena']));
    expect(result.branches[inner].hiddenCount).toBe(2);
    expect(result.branches[outer].hiddenCount).toBe(5);
    const refocused = service.project(demoArchive, { ...state, mode: 'focused', focusPersonId: 'luka' });
    expect(refocused.visiblePersonIds).toEqual(expect.arrayContaining(['luka', 'nikola', 'ana', 'jovan', 'milena']));
    expect(refocused.branches[inner].collapsed).toBe(true);
    expect(refocused.hiddenPersonIds).not.toContain('luka');
  });
  it('collapses arbitrarily deep descendant branches using iterative traversal', () => {
    const archive: FamilyArchive = { ...demoArchive,
      people: Array.from({ length: 1000 }, (_, i) => ({ id: `p${i}` })),
      parentChildRelationships: Array.from({ length: 999 }, (_, i) => ({ id: `r${i}`, parentId: `p${i}`, childId: `p${i + 1}`, kind: 'biological' })),
      partnerships: [], kinshipAssertions: [],
    };
    const result = service.project(archive, { mode: 'focused', focusPersonId: 'p0', collapsedBranches: ['family:["p0"]'] });
    expect(result.visiblePersonIds).toEqual(['p0']);
    expect(result.branches['family:["p0"]'].hiddenCount).toBe(999);
  });
  it('includes disconnected people and keeps virtual hubs out of canonical people', () => {
    const projection = service.project(demoArchive, whole);
    expect(projection.visiblePersonIds).toHaveLength(11);
    expect(projection.disconnectedPersonIds).toEqual(['danica']);
    expect(projection.nodes.filter(node => node.kind === 'person')).toHaveLength(demoArchive.people.length);
    expect(projection.nodes.filter(node => node.kind === 'family')).toHaveLength(4);
    expect(new Set(projection.nodes.map(node => node.id)).size).toBe(projection.nodes.length);
    expect(demoArchive.people.every(person => !person.id.startsWith('family:'))).toBe(true);
  });

  it('groups children by explicit parents across multiple partnerships', () => {
    const { groups } = service.project(demoArchive, whole);
    expect(groups.find(group => group.parentIds.join(',') === 'ana,nikola')?.childIds).toEqual(['luka', 'sara']);
    expect(groups.find(group => group.parentIds.join(',') === 'jelena,nikola')?.childIds).toEqual(['mia']);
    const unknownParent = groups.find(group => group.parentIds.join(',') === 'vera')!;
    expect(unknownParent.childIds).toEqual(['iva']);
    expect(unknownParent.partnershipIds).toEqual([]);
  });

  it('does not infer marriage or assign a child to another partner', () => {
    const archive: FamilyArchive = {
      ...demoArchive,
      people: [{ id: 'a' }, { id: 'b' }, { id: 'partner' }, { id: 'child' }],
      partnerships: [{ id: 'p', personIds: ['a', 'partner'], kind: 'partners' }],
      parentChildRelationships: [
        { id: 'r1', parentId: 'a', childId: 'child', kind: 'biological' },
        { id: 'r2', parentId: 'b', childId: 'child', kind: 'biological' },
      ],
    };
    const { groups } = service.project(archive, whole);
    expect(groups.find(group => group.childIds.includes('child'))).toMatchObject({ parentIds: ['a', 'b'], partnershipIds: [] });
    expect(groups.find(group => group.partnershipIds.includes('p'))?.childIds).toEqual([]);
  });

  it('distinguishes adoptive parentage by a kind and a textual label', () => {
    const projection = service.project(demoArchive, whole);
    expect(projection.edges.find(edge => edge.target === 'person:sara')).toMatchObject({ kind: 'adoptive', label: 'Усвојитељско родитељство', relationshipIds: ['n-s', 'a-s'] });
  });

  it('traverses all connected generations, partners, and direct kinship assertions', () => {
    const archive: FamilyArchive = {
      ...demoArchive,
      people: [...Array.from({ length: 30 }, (_, i) => ({ id: `p${i}` })), { id: 'partner' }, { id: 'sibling' }, { id: 'unrelated' }],
      parentChildRelationships: Array.from({ length: 29 }, (_, i) => ({ id: `r${i}`, parentId: `p${i}`, childId: `p${i + 1}`, kind: 'biological' })),
      partnerships: [{ id: 'partnership', personIds: ['p15', 'partner'], kind: 'partners' }],
      kinshipAssertions: [{ id: 'sibling-assertion', personIds: ['p29', 'sibling'], label: 'Сродство' }],
    };
    const result = service.project(archive, { ...whole, mode: 'focused', focusPersonId: 'p15' });
    expect(result.visiblePersonIds).toHaveLength(32);
    expect(result.visiblePersonIds).toContain('p0');
    expect(result.visiblePersonIds).toContain('p29');
    expect(result.visiblePersonIds).toContain('partner');
    expect(result.visiblePersonIds).toContain('sibling');
    expect(result.visiblePersonIds).not.toContain('unrelated');
    expect(service.connectedPeople(archive, 'missing').size).toBe(0);
  });

  it('shows a disconnected focused person as a valid one-person graph', () => {
    const projection = service.project(demoArchive, { ...whole, mode: 'focused', focusPersonId: 'danica' });
    expect(projection.visiblePersonIds).toEqual(['danica']);
    expect(projection.edges).toEqual([]);
  });
});

describe('generation tree layout', () => {
  it('aligns linked co-parents across branches with different numbers of recorded ancestors', () => {
    const archive: FamilyArchive = { ...demoArchive,
      people: ['great-grandparent', 'grandparent', 'parent', 'other-grandparent', 'other-parent', 'sibling', 'child'].map(id => ({ id })),
      parentChildRelationships: [
        ['great-grandparent', 'grandparent'], ['grandparent', 'parent'],
        ['other-grandparent', 'other-parent'], ['other-grandparent', 'sibling'],
        ['parent', 'child'], ['other-parent', 'child'],
      ].map(([parentId, childId], i) => ({ id: `rel${i}`, parentId, childId, kind: 'biological' })),
      partnerships: [], kinshipAssertions: [],
    };
    const { nodes } = familyTreeLayout(service.project(archive, whole));
    const y = (id: string) => nodes.find(node => node.id === `person:${id}`)!.y;
    const otherParent = nodes.filter(node => node.personId === 'other-parent');
    expect(otherParent).toHaveLength(2);
    expect(otherParent.map(node => node.y)).toEqual([y('parent'), y('parent')]);
    expect(y('sibling')).toBe(y('parent'));
    expect(y('grandparent')).toBe(y('other-grandparent'));
    expect(y('child') - y('parent')).toBe(y('parent') - y('grandparent'));
  });

  it('keeps a partner on one row when marriages connect lines of unequal length', () => {
    const archive: FamilyArchive = { ...demoArchive,
      people: ['root', 'left', 'right', 'grandchild', 'spouse'].map(id => ({ id })),
      parentChildRelationships: [['root', 'left'], ['root', 'right'], ['right', 'grandchild']]
        .map(([parentId, childId]) => ({ id: parentId + childId, parentId, childId, kind: 'biological' })),
      partnerships: ['left', 'grandchild'].map(id => ({ id, personIds: [id, 'spouse'], kind: 'married' })),
      kinshipAssertions: [],
    };
    const { nodes } = familyTreeLayout(service.project(archive, whole));
    const row = (id: string) => nodes.find(n => n.personId === id)!.y;
    expect(row('left')).toBe(row('grandchild'));
    expect(row('right')).toBeLessThan(row('grandchild'));
    expect(nodes.filter(n => n.personId === 'spouse').every(n => n.y === row('left'))).toBe(true);
  });

  it('keeps parentage downward when recorded paths require incompatible generation rows', () => {
    const archive: FamilyArchive = { ...demoArchive,
      people: ['a', 'b', 'c'].map(id => ({ id })),
      parentChildRelationships: [['a', 'b'], ['b', 'c'], ['a', 'c']].map(([parentId, childId], i) => ({ id: `rel${i}`, parentId, childId, kind: 'biological' })),
      partnerships: [], kinshipAssertions: [],
    };
    const projection = service.project(archive, whole);
    const { nodes, parentCards } = familyTreeLayout(projection);
    const positions = new Map(nodes.map(node => [node.id, node.y]));
    const group = projection.groups.find(group => group.childIds.includes('c'))!;
    const parents = Object.values(parentCards[group.id]).map(id => positions.get(id)!);
    expect(parents[0]).toBe(parents[1]);
    expect(positions.get('person:a')).toBeLessThan(positions.get('person:b')!);
    expect(positions.get('person:b')).toBeLessThan(positions.get('person:c')!);
  });

  it('keeps each set of parents together and puts their children in the next row', () => {
    const projection = service.project(demoArchive, whole);
    const { nodes, parentCards } = familyTreeLayout(projection);
    const byId = new Map(nodes.map(node => [node.id, node]));
    for (const group of projection.groups) {
      const parents = group.parentIds.map(id => byId.get(parentCards[group.id][id])!);
      expect(parents.map(node => node.personId)).toEqual(group.parentIds);
      expect(new Set(parents.map(node => node.y)).size).toBe(1);
      const children = group.childIds.map(id => byId.get(`person:${id}`)!);
      if (!children.length) continue;
      expect(new Set(children.map(node => node.y)).size).toBe(1);
      const hub = byId.get(group.id)!;
      expect(parents[0].y + parents[0].height).toBeLessThan(hub.y);
      expect(hub.y + hub.height).toBeLessThan(children[0].y);
      const centers = children.map(node => node.x + node.width / 2);
      expect(hub.x + hub.width / 2).toBe((Math.min(...centers) + Math.max(...centers)) / 2);
    }
    // Nikola appears beside each co-parent while retaining a single home card.
    const nikola = nodes.filter(node => node.personId === 'nikola');
    expect(nikola.map(node => !!node.reference).sort()).toEqual([false, true]);
    expect(new Set(nikola.map(node => node.y)).size).toBe(1);
  });

  it('places all portraits without overlap and without mutating the projection', () => {
    const projection = service.project(demoArchive, whole);
    const before = JSON.stringify(projection);
    const { nodes: layout } = familyTreeLayout(projection);
    expect(JSON.stringify(projection)).toBe(before);
    expect(layout.filter(node => !node.reference)).toHaveLength(projection.nodes.length);
    layout.forEach(node => { expect(Number.isFinite(node.x)).toBe(true); expect(Number.isFinite(node.y)).toBe(true); });
    const people = layout.filter(node => node.kind === 'person');
    for (const a of people) for (const b of people) {
      if (a.id >= b.id) continue;
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
  });

  it('lays out a deep single line without recursion or spreading it sideways', () => {
    const archive: FamilyArchive = { ...demoArchive,
      people: Array.from({ length: 1001 }, (_, i) => ({ id: `p${i}` })),
      parentChildRelationships: Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, parentId: `p${i}`, childId: `p${i + 1}`, kind: 'biological' })),
      partnerships: [], kinshipAssertions: [],
    };
    const { nodes } = familyTreeLayout(service.project(archive, whole));
    const people = nodes.filter(node => node.kind === 'person');
    expect(people).toHaveLength(1001);
    expect(new Set(people.map(node => node.x)).size).toBe(1);
    expect(new Set(people.map(node => node.y)).size).toBe(1001);
  });
});
