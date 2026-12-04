import { DisclosureSummary } from '../DisclosureSummary'
import { useFormDraft } from '../unsaved'
import { useInventory } from '../context'
import { db } from '../storage'
import { Field } from '../ui'
import { areas, periods, profiles, type SeasonalPreferences } from './model'
import { validFrostDay } from './timing'

export function SeasonalPreferencesForm() {
  const { data, run } = useInventory()
  const prefs = data.planner.preferences
  const draft = useFormDraft()
  return <details className="panel"><DisclosureSummary>Seasonal Preferences</DisclosureSummary>
    <form ref={draft.form} onSubmit={async event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const region = fields.get('region') as SeasonalPreferences['region']
      const spring = String(fields.get('spring') ?? '').trim()
      const fall = String(fields.get('fall') ?? '').trim()
      if (await run(() => {
        if ([spring, fall].some(value => value && !validFrostDay(value))) throw new Error('Use a valid month and day, such as 05-10.')
        return db.updatePlanner(planner => ({
          ...planner, preferences: { region, spring, fall, automatic: fields.has('automatic'),
            period: fields.get('period') as SeasonalPreferences['period'],
            enabled: areas.filter(area => fields.has('area:' + area)),
          },
        }))
      }, 'Seasonal preferences saved.')) draft.commit()
    }}>
      <p className="muted">Temperate Northern Hemisphere estimates. Check local conditions before acting.</p>
      <Field label="Growing region"><select name="region" defaultValue={prefs.region}>{Object.keys(profiles).map(value => <option key={value}>{value}</option>)}</select></Field>
      <div className="form-grid">
        <Field label="Typical last spring frost"><input name="spring" defaultValue={prefs.spring} placeholder="MM-DD" maxLength={5} /></Field>
        <Field label="Typical first fall frost"><input name="fall" defaultValue={prefs.fall} placeholder="MM-DD" maxLength={5} /></Field>
      </div>
      <label className="switch"><input name="automatic" type="checkbox" defaultChecked={prefs.automatic} /> Estimate current season automatically</label>
      <Field label="Manual seasonal period"><select name="period" defaultValue={prefs.period}>{periods.map(value => <option key={value}>{value}</option>)}</select></Field>
      <fieldset><legend>Enabled activity areas</legend>{areas.map(area => <label className="switch" key={area}>
        <input type="checkbox" name={'area:' + area} defaultChecked={prefs.enabled.includes(area)} /> {area}
      </label>)}</fieldset>
      <button className="primary">Save seasonal preferences</button>
    </form>
  </details>
}
