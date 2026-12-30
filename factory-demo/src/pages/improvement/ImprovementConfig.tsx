// Self-improvement configuration (/factory/:alias/self-improvement/config). View-only form with Cancel and Save.
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui'
import { factory, runners } from '@/data/factory'
import { Page } from '@/shell/Page'
import { paths } from '@/shell/paths'
import { DefaultBadge, FakeInput, FakeSelect, Field, SettingsCard, Tags, fieldHelp } from '@/pages/factorySettings/fields'
import { RichText } from '@/pages/workers/RichText'

const instructions = `Focus on changes to worker prompts and skills. Do not suggest changes to the blueprint itself.

- Prefer **one small change** over several at once.
- Quote at least two failed runs as evidence in the suggestion.
- Never suggest turning off a scorer or lowering a threshold.`

export default function ImprovementConfig() {
  const navigate = useNavigate()
  return (
    <Page title="Configure self-improvement" crumbs={[{ label: 'Self-improvement', to: paths.selfImprovement }, { label: 'Configure' }]} actions={
      <>
        <Button onPress={() => navigate(paths.selfImprovement)}>Cancel</Button>
        <Button viewOnly variant="primary">Save</Button>
      </>
    }>
      <div className="mx-auto w-full max-w-[720px] space-y-4 px-6 pt-4 pb-16">
        <SettingsCard title="Analysis" description="The worker that studies failed runs and writes suggestions.">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Model" help={fieldHelp.model}><FakeSelect value={factory.default_model} badge={<DefaultBadge />} /></Field>
            <Field label="Runner" help={fieldHelp.runner}><FakeSelect value={runners[0].name} badge={<DefaultBadge />} /></Field>
            <Field label="Secrets" help={fieldHelp.secrets}><Tags label="secret" items={[]} /></Field>
            <Field label="MCPs" help={fieldHelp.mcps}><Tags label="MCP" items={[]} /></Field>
          </div>
        </SettingsCard>
        <SettingsCard title="When to suggest a change">
          <div className="space-y-4">
            <Field label="Threshold" help="How many failed scores the same target needs before an analysis runs." hint="Failures per target. Allowed values: 1–50.">
              <FakeInput value="3" className="w-24" />
            </Field>
            <Field label="Reviewers" help="Who is asked to approve or reject a suggestion."><FakeSelect value="Team admins" /></Field>
            <Field label="Scorers" help="Only failures from these scorers are analyzed.">
              <Tags label="scorer" items={['pr-quality', 'tests-run'].map((s) => ({ key: s, name: <span className="font-mono text-xs">{s}</span> }))} />
            </Field>
          </div>
        </SettingsCard>
        <SettingsCard title="Custom instructions" description="Extra guidance for the analysis, added to its own prompt.">
          <RichText label="Custom instructions" source={instructions} minHeight={180} />
        </SettingsCard>
      </div>
    </Page>
  )
}
