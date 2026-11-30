import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Background, BackgroundVariant, MiniMap, Panel, ReactFlow, ReactFlowProvider, useReactFlow, useStore, type Node, type Viewport } from '@xyflow/react';
import { Crosshair, Expand, Map as MapIcon, Minus, Plus, RotateCcw, GitBranch, MousePointer2, UserRound } from 'lucide-react';
import type { FamilyArchive } from '../../domain/model';
import type { UiState, UiAction } from '../../app/uiState';
import { personLabel } from '../../domain/people';
import { GraphProjectionService } from '../../graph/GraphProjectionService';
import { FamilyTreeLayoutService } from '../../graph/FamilyTreeLayoutService';
import { GraphActionsContext } from '../../graph/GraphActions';
import { PortraitPersonNode, type AppearanceLink, type PersonFlowNode } from '../../graph/PortraitPersonNode';
import { FamilyHexHub, type FamilyFlowNode } from '../../graph/FamilyHexHub';
import { RelationshipEdge, type RelationshipFlowEdge } from '../../graph/RelationshipEdge';
import type { FamilyTreeLayout, PositionedNode } from '../../graph/types';
import { PersonInspector, type PersonActions } from './PersonDetails';
import { kinshipFromFocus, type Kinship } from '../../domain/kinship';
import { FamilyInspector } from './FamilyInspector';

const projectionService = new GraphProjectionService();
const nodeTypes = { person: PortraitPersonNode, family: FamilyHexHub };
const edgeTypes = { relationship: RelationshipEdge };
type FlowNode = PersonFlowNode | FamilyFlowNode;
type WorkspaceProps = { archive: FamilyArchive; ui: UiState; dispatch: (action: UiAction) => void; actions: PersonActions; active: boolean };

function Canvas({ archive, ui, dispatch, actions, active, kinships }: WorkspaceProps & { kinships: Map<string, Kinship> }) {
  const flow = useReactFlow<FlowNode, RelationshipFlowEdge>();
  const canvasWidth = useStore(state => state.width);
  const canvasHeight = useStore(state => state.height);
  const [layoutService] = useState(() => new FamilyTreeLayoutService());
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 0.72 });
  const [layout, setLayout] = useState<FamilyTreeLayout>({ nodes: [], parentCards: {} });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [minimap, setMinimap] = useState(false);
  const [keyboardTarget, setKeyboardTarget] = useState<string>();
  const [layoutVersion, setLayoutVersion] = useState(0);
  const fittedVersion = useRef(0);
  const defaultView = useRef<Viewport | null>(null);
  const layoutContext = useRef({ nodes: layout.nodes, viewport, selectedId: ui.selectedPersonId, focusId: ui.focusPersonId });
  layoutContext.current = { nodes: layout.nodes, viewport, selectedId: ui.selectedPersonId, focusId: ui.focusPersonId };
  const lastViewKey = useRef('');
  const pendingViewport = useRef<Viewport | null>(null);
  const initialLayout = useRef(true);
  const handledLocation = useRef<UiState['locationRequest']>(undefined);
  const graphState = useMemo(() => ({ mode: ui.mode, focusPersonId: ui.focusPersonId, collapsedBranches: ui.collapsedBranches }), [ui.mode, ui.focusPersonId, ui.collapsedBranches]);
  const projection = useMemo(() => projectionService.project(archive, graphState), [archive, graphState]);
  const layoutProjection = useMemo(() => projectionService.project(archive, { ...graphState, collapsedBranches: [] }), [archive, graphState.mode, graphState.focusPersonId]);
  const viewKey = `${ui.mode}:${ui.focusPersonId}`;
  const layoutSignature = JSON.stringify({ viewKey, people: layoutProjection.visiblePersonIds,
    groups: layoutProjection.groups.map(group => [group.id, group.childIds]) });

  useEffect(() => {
    let cancelled = false;
    const context = layoutContext.current;
    const explicitViewChange = lastViewKey.current !== viewKey;
    lastViewKey.current = viewKey;
    setStatus('loading');
    layoutService.layout(layoutProjection).then(nextLayout => {
      if (cancelled) return;
      const anchorId = context.nodes.some(node => node.personId === context.selectedId) ? context.selectedId : context.focusId;
      const previousAnchor = context.nodes.find(node => node.personId === anchorId && !node.reference);
      const nextAnchor = nextLayout.nodes.find(node => node.personId === anchorId && !node.reference);
      pendingViewport.current = !explicitViewChange && previousAnchor && nextAnchor ? {
        ...context.viewport,
        x: context.viewport.x + (previousAnchor.x - nextAnchor.x) * context.viewport.zoom,
        y: context.viewport.y + (previousAnchor.y - nextAnchor.y) * context.viewport.zoom,
      } : null;
      setLayout(nextLayout); setStatus('ready'); setLayoutVersion(version => version + 1);
    }).catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, [layoutSignature, retry]);

  const nodes = useMemo<FlowNode[]>(() => {
    const visiblePeople = new Set(projection.visiblePersonIds);
    const visibleFamilies = new Set(projection.nodes.filter(node => node.kind === 'family').map(node => node.id));
    const visibleReferences = new Set([...visibleFamilies].flatMap(id => Object.values(layout.parentCards[id] ?? {})));
    const groups = new Map(projection.groups.map(group => [group.id, group]));
    const parents = new Set(projection.groups.filter(group => group.childIds.some(id => visiblePeople.has(id))).flatMap(group => group.parentIds));
    const visibleNodes = layout.nodes.filter(node => node.kind === 'family' ? visibleFamilies.has(node.id)
      : visiblePeople.has(node.personId!) && (!node.reference || visibleReferences.has(node.id)));
    const appearances = new Map<string, PositionedNode[]>();
    for (const node of visibleNodes) if (node.personId) {
      const group = appearances.get(node.personId) ?? [];
      group.push(node);
      appearances.set(node.personId, group);
    }
    const links = new Map<string, AppearanceLink>();
    for (const group of appearances.values()) {
      if (group.length < 2) continue;
      // Two cards link to each other. With more households, visit each in order.
      group.sort((a, b) => a.x - b.x);
      group.forEach((node, i) => {
        const target = group[(i + 1) % group.length];
        links.set(node.id, { id: target.id, left: target.x < node.x });
      });
    }
    return visibleNodes.map(node => ({
    id: node.id, type: node.kind, position: { x: node.x, y: node.y },
    width: node.width, height: node.height,
    data: node.kind === 'person' ? { personId: node.personId!, focused: !node.reference && node.personId === ui.focusPersonId,
      reference: node.reference, hasChildren: parents.has(node.personId!), otherAppearance: links.get(node.id),
      keyboardTarget: keyboardTarget === node.id } : { group: groups.get(node.id)!, branch: projection.branches[node.id] },
    selected: node.kind === 'person' && !node.reference && node.personId === ui.selectedPersonId,
    draggable: false, selectable: false, focusable: false,
    // Native child buttons own interaction inside an otherwise inert Flow wrapper.
    style: { pointerEvents: 'all' },
  } as FlowNode)); }, [layout, projection, ui.focusPersonId, ui.selectedPersonId, keyboardTarget]);
  const edges = useMemo<RelationshipFlowEdge[]>(() => {
    const visible = new Set(nodes.map(node => node.id));
    return projection.edges.flatMap(edge => {
      // Manual kinship records remain in the inspector. Only household lines are drawn here.
      if (edge.kind === 'assertion') return [];
      const source = edge.kind === 'connection' ? layout.parentCards[edge.target]?.[edge.source.slice(7)] : edge.source;
      if (!source || !visible.has(source) || !visible.has(edge.target)) return [];
      const kinship = kinships.get(edge.kind === 'connection' ? edge.source.slice(7) : edge.target.slice(7));
      const highlighted = kinship?.category === 'direct' || kinship?.category === 'self';
      return [{ ...edge, source, type: 'relationship', data: { relation: edge, highlighted },
        zIndex: highlighted ? 1 : 0, ariaLabel: edge.label || 'Породична веза', ariaRole: 'group', focusable: false, selectable: false }];
    });
  }, [projection, layout.parentCards, nodes, kinships]);

  const centerPerson = useCallback((person: PositionedNode) => {
    const narrow = canvasWidth < 480;
    const maxZoom = narrow ? 0.78 : 0.88;
    const sheet = ui.inspector && window.matchMedia('(max-width: 600px)').matches ? canvasHeight * 0.4 : 0;
    const height = canvasHeight - sheet;
    const origin = !person.reference && projection.groups.find(group => group.childIds.includes(person.personId!));
    const household = projection.groups.find(group => layout.parentCards[group.id]?.[person.personId!] === person.id);
    const visible = new Set(nodes.map(node => node.id));
    const localIds = new Set([person.id,
      ...Object.values(origin ? layout.parentCards[origin.id] ?? {} : {}),
      ...Object.values(household ? layout.parentCards[household.id] : {}),
      ...(household?.childIds.map(id => `person:${id}`) ?? []),
    ]);
    const local = layout.nodes.filter(node => localIds.has(node.id) && visible.has(node.id));
    const windows = [
      local,
      local.filter(node => node.y <= person.y),
      local.filter(node => node.y >= person.y),
      local.filter(node => node.y === person.y),
    ];
    // Leave more room below the family for the fixed zoom controls on a phone.
    const padding = narrow ? 72 : 80;
    const verticalOffset = sheet + (narrow && !sheet ? 48 : 0);
    for (const cards of windows) {
      if (cards.length < 2) continue;
      let left = person.x;
      let right = person.x + person.width;
      let top = person.y;
      let bottom = person.y + person.height;
      for (const node of cards) {
        left = Math.min(left, node.x);
        right = Math.max(right, node.x + node.width);
        top = Math.min(top, node.y);
        bottom = Math.max(bottom, node.y + node.height);
      }
      const zoom = Math.min(maxZoom, (canvasWidth - 48) / (right - left), (height - padding) / (bottom - top));
      if (zoom >= (narrow ? 0.45 : 0.55)) return flow.setCenter((left + right) / 2, (top + bottom) / 2 + verticalOffset / (2 * zoom), { zoom });
    }
    return flow.setCenter(person.x + person.width / 2, person.y + person.height / 2 + sheet / (2 * maxZoom), { zoom: maxZoom });
  }, [flow, canvasWidth, canvasHeight, ui.inspector, projection.groups, layout, nodes]);

  // Layout changes are explicit. Selection and inspector state never trigger fitView.
  useEffect(() => {
    if (!active || !canvasWidth || !canvasHeight || !layoutVersion || fittedVersion.current === layoutVersion || status !== 'ready') return;
    const frame = requestAnimationFrame(() => {
      const anchored = pendingViewport.current;
      pendingViewport.current = null;
      const focus = layout.nodes.find(node => node.personId === ui.focusPersonId && !node.reference);
      const readFromFocus = ui.mode === 'focused' || (initialLayout.current && layoutProjection.visiblePersonIds.length > 24);
      initialLayout.current = false;
      const move = anchored ? flow.setViewport(anchored, { duration: 0 })
        : focus && readFromFocus ? centerPerson(focus)
          : flow.fitView({ padding: 0.12, maxZoom: 0.88, duration: 0 });
      void move.then(() => {
        defaultView.current = flow.getViewport();
        fittedVersion.current = layoutVersion;
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [layoutVersion, flow, status, active, canvasWidth, canvasHeight, layout, ui.mode, ui.focusPersonId, layoutProjection.visiblePersonIds.length, centerPerson]);

  const locatePerson = useCallback((personId: string) => dispatch({ type: 'locate', personId }), [dispatch]);
  const jumpToAppearance = useCallback((id: string, keyboard: boolean) => {
    const target = layout.nodes.find(node => node.id === id);
    if (!target) return;
    void centerPerson(target);
    if (keyboard) setKeyboardTarget(id);
  }, [layout, centerPerson]);
  const completeAppearanceFocus = useCallback(() => setKeyboardTarget(undefined), []);
  useEffect(() => {
    const request = ui.locationRequest;
    if (!request || handledLocation.current === request || !active || status !== 'ready' || !canvasWidth || !canvasHeight) return;
    const { personId } = request;
    if (!layoutProjection.visiblePersonIds.includes(personId)) {
      if (ui.mode === 'focused' && archive.people.some(person => person.id === personId)) dispatch({ type: 'locate', personId, showWhole: true });
      return;
    }
    const expand = projection.hiddenBy.get(personId);
    if (expand?.length) {
      dispatch({ type: 'locate', personId, expand });
      return;
    }
    const target = layout.nodes.find(node => node.personId === personId && !node.reference);
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      handledLocation.current = request;
      void centerPerson(target);
    });
    return () => cancelAnimationFrame(frame);
  }, [ui.locationRequest, ui.mode, active, status, canvasWidth, canvasHeight, layoutProjection, projection.hiddenBy, layout, centerPerson, archive.people, dispatch]);

  const graphActions = useMemo(() => ({ ...actions, jumpToAppearance, completeAppearanceFocus, archive, kinships,
    inspectFamily: (id: string) => dispatch({ type: 'inspect-family', groupId: id }),
    toggleBranch: (id: string) => dispatch({ type: 'toggle-branch', groupId: id }),
  }), [actions, jumpToAppearance, completeAppearanceFocus, archive, kinships, dispatch]);
  const fit = () => void flow.fitView({ padding: 0.12, maxZoom: 0.88, duration: 0 });
  return <GraphActionsContext.Provider value={graphActions}>
    <div className="graph-area" data-testid="graph-canvas" data-focus-person={ui.focusPersonId} data-mode={ui.mode}
      style={{ '--bp-graph-zoom': viewport.zoom } as CSSProperties}
      data-viewport={`${viewport.x.toFixed(3)},${viewport.y.toFixed(3)},${viewport.zoom.toFixed(3)}`} aria-label="Породично стабло">
      {status === 'loading' && <div className="canvas-notice" role="status">Размештамо породичне приче…</div>}
      {status === 'error' && <div className="canvas-notice" role="alert">Стабло није могло да се прикаже.<button className="button" onClick={() => setRetry(value => value + 1)}>Покушај поново</button></div>}
      <ReactFlow<FlowNode, RelationshipFlowEdge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onlyRenderVisibleElements={archive.people.length > 250}
        viewport={viewport} onViewportChange={setViewport} nodesDraggable={false} nodesConnectable={false}
        elementsSelectable={false} nodesFocusable={false} edgesFocusable={false} deleteKeyCode={null}
        zoomOnDoubleClick={false} minZoom={0.005} maxZoom={1.6}
        ariaLabelConfig={{ 'minimap.ariaLabel': 'Мала мапа стабла', 'edge.a11yDescription.default': 'Притисните Enter за податке о вези.' }}>
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--bp-canvas-dot)" />
        <Panel position="top-left" className="canvas-context"><span className="tiny-status-dot" /><span>{projection.visiblePersonIds.length} особа у приказу</span><span className="canvas-context-divider">/</span><span>{ui.mode === 'whole' ? 'Цела збирка' : 'Повезана породица'}</span>{projection.hiddenPersonIds.length > 0 && <span>· скривено {projection.hiddenPersonIds.length}</span>}</Panel>
        <Panel position="bottom-right" className="canvas-controls"><button className="icon-button" aria-label="Увећај" onClick={() => void flow.zoomIn()}><Plus size={18} /></button><output aria-label="Увећање">{Math.round(viewport.zoom * 100)}%</output><button className="icon-button" aria-label="Умањи" onClick={() => void flow.zoomOut()}><Minus size={18} /></button><span className="control-divider" /><button className="icon-button" aria-label="Врати се на централну особу" title="Врати се на централну особу" onClick={() => locatePerson(ui.focusPersonId)}><Crosshair size={17} /></button><button className="icon-button" aria-label="Уклопи приказ" title="Уклопи приказ" onClick={fit}><Expand size={17} /></button><button className="icon-button" aria-label="Врати почетни поглед" title="Врати почетни поглед" onClick={() => { if (defaultView.current) void flow.setViewport(defaultView.current); }}><RotateCcw size={17} /></button><button className="icon-button" aria-label="Прикажи малу мапу" title="Мала мапа" aria-pressed={minimap} onClick={() => setMinimap(value => !value)}><MapIcon size={17} /></button></Panel>
        {minimap && <MiniMap position="top-right" pannable zoomable nodeColor={(node: Node) => node.data.personId === ui.focusPersonId ? '#ffbf24' : node.type === 'family' ? 'var(--bp-brass)' : 'var(--bp-sage)'} maskStrokeColor="var(--bp-forest)" maskStrokeWidth={3} maskColor="var(--bp-map-mask)" />}
      </ReactFlow>
      {!!projection.disconnectedPersonIds.length && <details className="unconnected-note">
        <summary aria-label={`Неповезане особе (${projection.disconnectedPersonIds.length})`}><UserRound size={15} /><span>Неповезане особе</span> ({projection.disconnectedPersonIds.length})</summary>
        <div>{projection.disconnectedPersonIds.map(id => <button key={id} onClick={event => {
          event.currentTarget.closest('details')!.open = false;
          locatePerson(id);
        }}>{personLabel(archive.people.find(person => person.id === id)!)}</button>)}</div>
      </details>}
    </div>
  </GraphActionsContext.Provider>;
}

export function TreeWorkspace(props: WorkspaceProps) {
  const { archive, ui, dispatch, actions } = props;
  const kinships = useMemo(() => kinshipFromFocus(archive, ui.focusPersonId), [archive, ui.focusPersonId]);
  // Inspector groups are independent of the currently filtered graph.
  const fullProjection = useMemo(() => projectionService.project(archive, { mode: 'whole', focusPersonId: ui.focusPersonId, collapsedBranches: ui.collapsedBranches }), [archive, ui.focusPersonId, ui.collapsedBranches]);
  const group = ui.inspector?.kind === 'family' ? fullProjection.groups.find(group => group.id === ui.inspector?.id) : undefined;
  const selectedId = ui.inspector?.kind === 'person' ? ui.inspector.id : ui.inspector?.kind === 'family' && !group ? ui.selectedPersonId : null;
  const selected = archive.people.find(person => person.id === selectedId);
  const focusName = personLabel(archive.people.find(person => person.id === ui.focusPersonId)!);
  const locate = (personId: string) => dispatch({ type: 'locate', personId });
  return <main className={`tree-workspace ${selected || group ? 'has-inspector' : ''}`} id="main-content">
    <section className="tree-main" aria-labelledby="tree-title">
      <h1 id="tree-title" className="sr-only" tabIndex={-1}>Породично стабло</h1>
      <div className="tree-toolbar"><div className="mode-switch" role="group" aria-label="Режим стабла"><button aria-pressed={ui.mode === 'whole'} onClick={() => dispatch({ type: 'mode', mode: 'whole' })}><GitBranch size={16} />Цело стабло</button><button aria-pressed={ui.mode === 'focused'} onClick={() => dispatch({ type: 'mode', mode: 'focused' })}><Crosshair size={16} />Фокусирано</button></div><button className="focus-context" aria-label={`Прикажи централну особу: ${focusName}`} title={focusName} onClick={() => locate(ui.focusPersonId)}><Crosshair size={14} /><span>{focusName}</span></button></div>
      <ReactFlowProvider><Canvas {...props} kinships={kinships} /></ReactFlowProvider>
      {ui.collapsedBranches.length > 0 && <div className="collapsed-branches-bar"><span>Склопљене гране: {ui.collapsedBranches.length}</span><button className="text-button" onClick={() => dispatch({ type: 'expand-all' })}>Прикажи све гране</button></div>}
      <footer className="canvas-footer"><div className="graph-legend" aria-label="Легенда веза"><span><i className="legend-line" />Родитељство</span><span><i className="legend-line legend-line--dashed" />Усвојење / друга веза</span></div><details className="kinship-legend"><summary>Боје и сродство</summary><div><p><strong><span style={{ color: 'var(--bp-male-accent)' }}>Плаво</span> / <span style={{ color: 'var(--bp-female-accent)' }}>ружичасто</span></strong> — мушки / женски пол.</p><p><strong style={{ color: 'var(--bp-forest)' }}>Наглашено</strong> — преци, потомци и браћа/сестре централне особе.</p><p><strong style={{ color: 'var(--bp-text-muted)', filter: 'saturate(.1)' }}>Пригушено</strong> — без утврђеног сродства или сродство преко партнера.</p><p><strong style={{ color: 'var(--bp-forest-deep)', backgroundColor: 'var(--bp-brass-light)' }}>Друга грана</strong> — иди до следећег приказа исте особе у стаблу.</p></div></details><span className="canvas-hint"><MousePointer2 size={13} />Превуци за померање · точкић за увећање</span></footer>
    </section>
    {selected && <PersonInspector kinship={kinships.get(selected.id)} focusName={focusName} person={selected} archive={archive} actions={{ ...actions, selectPerson: locate }} hiddenInBranch={fullProjection.hiddenPersonIds.includes(selected.id)} onReveal={() => dispatch({ type: 'expand-all' })} focused={selected.id === ui.focusPersonId} onClose={() => dispatch({ type: 'close-inspector' })} />}
    {group && <FamilyInspector group={group} archive={archive} branch={fullProjection.branches[group.id]} onToggleBranch={() => dispatch({ type: 'toggle-branch', groupId: group.id })} selectPerson={locate} editRelationship={actions.editRelationship} deleteRelationship={actions.deleteRelationship} onClose={() => dispatch({ type: 'close-inspector' })} />}
  </main>;
}
