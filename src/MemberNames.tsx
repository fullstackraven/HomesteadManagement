import { DisclosureSummary } from './DisclosureSummary'
import { Field } from './ui'

export function MemberNames({ base, change, names, overrides, customize }: {
  base: string
  change: (value: string) => void
  names: string[]
  overrides: Record<number, string>
  customize: (values: Record<number, string>) => void
}) {
  const first = overrides[0] ?? names[0]
  const last = overrides[names.length - 1] ?? names.at(-1)
  return <>
    <Field label="Member name"><input required={names.length > 0} value={base} onChange={event => change(event.target.value)} /></Field>
    {!!names.length && <div className="member-preview">
      <strong aria-live="polite">{names.length === 1 ? first : first + ' – ' + last}</strong>
      <details><DisclosureSummary>View names</DisclosureSummary>
        {names.map((name, index) => <Field key={index} label={'Member ' + (index + 1) + ' name'}>
          <input value={overrides[index] ?? name} onChange={event => customize({ ...overrides, [index]: event.target.value })} />
        </Field>)}
      </details>
    </div>}
  </>
}
