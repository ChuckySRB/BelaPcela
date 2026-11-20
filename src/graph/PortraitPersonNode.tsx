import { memo, useEffect, useRef } from 'react';
import { Handle, NodeToolbar, Position, useStore, type Node, type NodeProps } from '@xyflow/react';
import { Crosshair, Plus, ArrowUpRight, Eye, ArrowLeft, ArrowRight } from 'lucide-react';
import { HexBadge } from '../components/HexBadge';
import { Portrait } from '../components/Portrait';
import { lifeYears, personLabel } from '../domain/people';
import { useGraphActions } from './GraphActions';
import { detailLevel, shortName } from './semanticZoom';
import { PersonHoverCard, usePersonPreview } from './PersonHoverCard';

export type AppearanceLink = { id: string; left: boolean };
export type PersonFlowNode = Node<{
  personId: string; focused: boolean; reference?: boolean; hasChildren?: boolean;
  otherAppearance?: AppearanceLink; keyboardTarget?: boolean;
}, 'person'>;

export const PortraitPersonNode = memo(function PortraitPersonNode({ data, selected }: NodeProps<PersonFlowNode>) {
  const { archive, kinships, selectPerson, jumpToAppearance, completeAppearanceFocus, focusPerson, openProfile, addRelative } = useGraphActions();
  const trigger = useRef<HTMLButtonElement>(null);
  const branchButton = useRef<HTMLButtonElement>(null);
  const preview = usePersonPreview(trigger);
  const zoomDetail = useStore(state => detailLevel(state.transform[2]));
  const detail = selected || data.focused ? 'near' : zoomDetail;
  const link = data.otherAppearance;
  useEffect(() => {
    if (data.keyboardTarget && branchButton.current) {
      branchButton.current.focus({ preventScroll: true });
      completeAppearanceFocus();
    }
  }, [data.keyboardTarget, completeAppearanceFocus]);
  const person = archive.people.find(person => person.id === data.personId)!;
  if (!person) return null;
  const name = personLabel(person);
  const kinship = kinships?.get(person.id);
  const years = lifeYears(archive, person.id);
  return <>
    {!data.reference && <Handle type="target" position={Position.Top} isConnectable={false} />}
    <Handle type="source" position={Position.Bottom} isConnectable={false} />
    {selected && zoomDetail !== 'far' && <NodeToolbar isVisible position={data.hasChildren ? Position.Top : Position.Bottom} offset={12}>
      <div className="node-toolbar nodrag nopan">
        <button className="icon-button" aria-label={`Додај сродника: ${name}`} title="Додај сродника" onClick={() => addRelative(person.id)}><Plus size={18} /></button>
        <button className="icon-button" aria-label={`Фокусирај: ${name}`} title="Фокусирај (F)" onClick={() => focusPerson(person.id)}><Crosshair size={18} /></button>
        <button className="icon-button" aria-label={`Отвори профил: ${name}`} title="Отвори профил" onClick={() => openProfile(person.id)}><ArrowUpRight size={18} /></button>
        <button className="icon-button" aria-label={`Кратак преглед: ${name}`} title="Кратак преглед" onClick={preview.openKeyboard}><Eye size={18} /></button>
      </div>
    </NodeToolbar>}
    <div className="person-appearance" data-person-id={person.id} data-detail={detail}>
      <button data-gender={person.gender || 'unknown'} data-kinship={kinship?.category}
        title={kinship ? `${kinship.label} · ${kinship.detail}` : undefined}
        ref={trigger} {...(data.reference ? {} : preview.triggerEvents)} data-detail={detail}
        className={`person-card ${data.reference ? 'person-reference' : 'person-node'} nodrag ${link ? 'person-card--linked' : ''} ${selected ? 'is-selected' : ''} ${data.focused ? 'is-focused' : ''}`}
        aria-label={`${name}${years ? `, ${years}` : ''}${data.focused ? ', централна особа' : ''}${kinship ? `, ${kinship.label}` : ''}${data.reference ? ', приказ у другој грани' : ''}${person.identityNote ? ', идентитет захтева проверу' : ''}`}
        aria-pressed={data.reference ? undefined : selected || false}
        onClick={() => { preview.close(); selectPerson(person.id); }} onDoubleClick={() => openProfile(person.id)}>
        {data.focused && <HexBadge variant="brass" label="Централна особа" className="person-focus-badge"><Crosshair size={13} /></HexBadge>}
        {person.identityNote && <span className="identity-marker" title={`Идентитет захтева проверу: ${person.identityNote}`} aria-hidden="true">?</span>}
        <Portrait person={person} archive={archive} />
        <span className="person-node-name"><span className="full-person-name">{name}</span><span className="short-person-name" aria-hidden="true">{shortName(name)}</span></span>
        {kinship && <span className="person-kinship-label">{kinship.label}</span>}
        {years && <span className="person-node-years">{years}</span>}
      </button>
      {link && <button type="button" ref={branchButton} className="appearance-jump nodrag nopan"
        aria-label={`Друга грана: ${name}`} title={`Прикажи ${name} у другој грани`}
        onClick={event => { preview.close(); jumpToAppearance(link.id, event.detail === 0); }}>
        {link.left && <ArrowLeft size={19} aria-hidden="true" />}<span>Друга грана</span>{!link.left && <ArrowRight size={19} aria-hidden="true" />}
      </button>}
    </div>
    {preview.preview && <PersonHoverCard person={person} archive={archive} trigger={trigger} keyboard={preview.preview === 'keyboard'} onClose={preview.close} onEnter={preview.keepOpen} onLeave={preview.leave}
      selectPerson={() => { preview.close(); selectPerson(person.id); }} openProfile={() => { preview.close(); openProfile(person.id); }} />}
  </>;
});
