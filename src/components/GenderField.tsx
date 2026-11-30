import type { Person } from '../domain/model';
type Gender = NonNullable<Person['gender']>;
export function GenderField({ value, change }: { value: Gender; change: (gender: Gender) => void }) {
  return <fieldset className="gender-field"><legend>Пол</legend><div className="mode-switch">
    {(['male','female'] as const).map(gender => <button key={gender} type="button" aria-pressed={value === gender} onClick={() => change(gender)}>{gender === 'male' ? 'Мушки' : 'Женски'}</button>)}
  </div><label><input type="checkbox" checked={value === 'unknown'} onChange={event => change(event.target.checked ? 'unknown' : 'male')} />Непознат пол</label></fieldset>;
}
