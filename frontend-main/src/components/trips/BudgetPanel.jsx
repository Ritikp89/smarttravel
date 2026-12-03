import { useState } from 'react'
import { Calculator, Pencil, RotateCcw, Check, X } from 'lucide-react'
import clsx from 'clsx'
import { budgetApi } from '../../services/api'
import { useLanguage } from '../../context/LanguageContext'
import { BUDGET_LABEL, Empty, ErrorBox, formatDate, money } from '../ui'

const LINE_META = {
  accommodation: { label: 'Accommodation', emoji: '🛏', color: 'bg-clay-400' },
  food: { label: 'Food & drink', emoji: '🍴', color: 'bg-butter' },
  activities: { label: 'Activities & tickets', emoji: '🎟', color: 'bg-moss-500' },
  transport: { label: 'Getting around', emoji: '🚇', color: 'bg-sky-500' },
  flights: { label: 'Flights', emoji: '✈', color: 'bg-ink' },
  misc: { label: 'Everything else', emoji: '🧾', color: 'bg-stone' },
}

const UNIT_LABELS = {
  person: 'person',
  group: 'group',
  'room-night': 'room-night',
  'vehicle-day': 'vehicle-day',
  ticket: 'ticket',
  day: 'day',
  activity: 'activity',
}

const detailStatus = (detail, t) => {
  if (detail.status === 'free') return t('Free entry; no admission charged')
  if (detail.status === 'unavailable') return t('Price unavailable; excluded from total')
  if (detail.status === 'included') return t('Covered by another allowance or package')
  if (detail.status === 'manual') return t('Entered by traveler')
  return detail.isEstimate ? t('Estimate; verify before booking') : t('Verified price')
}

export default function BudgetPanel({ trip, budget, insights, onChange }) {
  const { t, locale } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(null) // category
  const [draft, setDraft] = useState('')
  const [limit, setLimit] = useState(budget?.limit ?? '')
  const [selectedMode, setSelectedMode] = useState(null)
  const mode = selectedMode || budget?.mode || trip.budgetLevel || 'mid'

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try {
      const result = await fn()
      if (result.budget?.mode) setSelectedMode(result.budget.mode)
      if (result.budget) setLimit(result.budget.limit ?? '')
      onChange(result)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const estimate = () => run(() => budgetApi.estimate(trip._id, {
    budgetLevel: mode,
    limit: limit === '' ? null : Number(limit),
  }))
  const chooseMode = (nextMode) => {
    setSelectedMode(nextMode)
    if (budget) {
      run(() => budgetApi.estimate(trip._id, {
        budgetLevel: nextMode,
        limit: limit === '' ? null : Number(limit),
      }))
    }
  }

  const startEdit = (line) => {
    setEditing(line.category)
    setDraft(String(line.amount))
  }
  const commitEdit = () => {
    const amount = Number(draft)
    if (Number.isNaN(amount) || amount < 0) return setEditing(null)
    const cat = editing
    setEditing(null)
    run(() => budgetApi.update(trip._id, { lines: [{ category: cat, amount }] }))
  }
  const resetLine = (category) => run(() => budgetApi.resetLine(trip._id, category))
  const saveLimit = () => run(() => budgetApi.update(trip._id, { limit: limit === '' ? null : Number(limit) }))
  const modePicker = (
    <div>
      <p className="label">{t('Estimation mode')}</p>
      <div className="grid grid-cols-3 gap-2">
        {Object.entries(BUDGET_LABEL).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            disabled={busy}
            onClick={() => chooseMode(key)}
            className={clsx(
              'rounded-lg border px-2 py-2 text-sm font-medium transition',
              mode === key ? 'border-ink bg-ink text-paper' : 'border-sand bg-white/70 text-soot hover:border-ink/40'
            )}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-stone">{t('Prices are estimates, not live quotes. Check source, date and confidence in each breakdown.')}</p>
    </div>
  )

  if (!budget) {
    return (
      <Empty title="No budget yet" illustration="🧮">
        {t("We'll break down rooms, meals, tickets and transport for {count} people over {days} days. Unpriced activities won't be charged.", { count: trip.travelers, days: trip.days })}
        <div className="mt-5 text-left">{modePicker}</div>
        <div className="mt-5">
          <button onClick={estimate} disabled={busy} className="btn-primary">
            <Calculator size={16} /> {busy ? t('Adding it up…') : t('Estimate budget')}
          </button>
        </div>
        <ErrorBox error={error} className="mt-4 text-left" />
      </Empty>
    )
  }

  const subtotal = budget.lines.reduce((s, l) => s + l.amount, 0)
  const over = budget.limit != null && budget.total > budget.limit
  const currency = budget.currency
  const scenario = budget.scenarios?.find((item) => item.mode === (budget.mode || mode))
  const ceilingProgress = budget.limit > 0
    ? Math.min(100, (budget.total / budget.limit) * 100)
    : budget.total > 0
      ? 100
      : 0

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="lg:col-span-2">{modePicker}</div>
      <div>
        <ErrorBox error={error} className="mb-4" />

        {/* stacked bar */}
        <div className="mb-6 flex h-3 w-full overflow-hidden rounded-full bg-cream">
          {budget.lines.filter((l) => l.amount > 0).map((l) => (
            <span
              key={l.category}
              title={`${t(LINE_META[l.category]?.label || l.category)}: ${money(l.amount, currency, locale)}`}
              className={clsx('h-full transition-all', LINE_META[l.category]?.color)}
              style={{ width: `${(l.amount / subtotal) * 100}%` }}
            />
          ))}
        </div>

        <ul className={clsx('card divide-y divide-sand/50', busy && 'opacity-60')}>
          {budget.lines.map((line) => {
            const meta = LINE_META[line.category] || { label: line.category, emoji: '•', color: 'bg-stone' }
            const isEditing = editing === line.category
            return (
              <li key={line.category} className="group flex items-center gap-3 px-4 py-3.5">
                <span className={clsx('h-2.5 w-2.5 shrink-0 rounded-full', meta.color)} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {t(meta.label)}
                    {line.source === 'manual' && <span className="rounded bg-butter/50 px-1.5 py-px text-[10px] font-semibold uppercase text-ink">{t('yours')}</span>}
                    {line.source === 'fixed' && <span className="rounded bg-sky-100 px-1.5 py-px text-[10px] font-semibold uppercase text-sky-700">{t('planned')}</span>}
                  </p>
                  <p className="truncate text-xs text-stone">{t(line.label)}</p>
                  {line.details?.length > 0 && (
                    <details className="mt-1 text-xs text-stone">
                      <summary className="w-fit cursor-pointer hover:text-ink">
                        {t('Price details')} ({line.details.length})
                      </summary>
                      <ul className="mt-2 space-y-2 border-l border-sand pl-3">
                        {line.details.map((detail, index) => (
                          <li key={`${detail.label}-${index}`}>
                            <p className="font-medium text-soot">
                              {t(detail.label || 'Price item')}: {money(detail.amount, currency, locale)}
                            </p>
                            {detail.quantity > 0 && detail.unitPrice != null && (
                              <p>
                                {detail.quantity} × {money(detail.unitPrice, currency, locale)} / {t(UNIT_LABELS[detail.unitLabel] || detail.unitLabel || detail.unit)}
                              </p>
                            )}
                            <p>{detailStatus(detail, t)} · {t('Source')}: {t(detail.source || 'Unavailable')}</p>
                            <p>
                              {t('Price date')}: {detail.priceDate ? formatDate(detail.priceDate, 'd MMM yyyy', locale) : t('Unavailable')}
                              {' · '}{t('Confidence')}: {t(detail.confidence || 'low')}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>

                {isEditing ? (
                  <div className="flex items-center gap-1">
                    <input
                      autoFocus
                      type="number"
                      min={0}
                      className="input !w-28 !py-1 text-right"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitEdit()
                        if (e.key === 'Escape') setEditing(null)
                      }}
                    />
                    <button onClick={commitEdit} className="btn-ghost !p-1.5 text-moss-600"><Check size={14} /></button>
                    <button onClick={() => setEditing(null)} className="btn-ghost !p-1.5" aria-label={t('Cancel')} title={t('Cancel')}><X size={14} /></button>
                  </div>
                ) : (
                  <>
                    <span className="w-24 text-right font-semibold tabular-nums">{money(line.amount, currency, locale)}</span>
                    <div className="flex w-14 justify-end gap-0.5 opacity-0 transition group-hover:opacity-100">
                      <button onClick={() => startEdit(line)} title={t('Edit amount')} className="btn-ghost !p-1.5"><Pencil size={13} /></button>
                      {line.source === 'manual' && (
                        <button onClick={() => resetLine(line.category)} title={t('Back to our estimate')} className="btn-ghost !p-1.5"><RotateCcw size={13} /></button>
                      )}
                    </div>
                  </>
                )}
              </li>
            )
          })}
          <li className="flex items-center justify-between px-4 py-3 text-sm text-soot">
            <span>{t('Contingency ({percent}%) - because something always comes up', { percent: budget.contingencyPct })}</span>
            <span className="tabular-nums">{money(budget.total - subtotal, currency, locale)}</span>
          </li>
        </ul>

        <p className="mt-3 text-xs text-stone">
          {t('Hover a line to edit it. Anything you type in stays put when you re-estimate.')}
        </p>
      </div>

      <aside className="space-y-4">
        <div className={clsx('card p-5', over && 'border-clay-300')}>
          <p className="eyebrow mb-1">{t('Total')}</p>
          <p className="font-display text-4xl font-semibold tabular-nums">{money(budget.total, currency, locale)}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-cream/70 p-2.5">
              <p className="text-[11px] uppercase text-stone">{t('per person')}</p>
              <p className="font-semibold tabular-nums">{money(budget.perPerson, currency, locale)}</p>
            </div>
            <div className="rounded-lg bg-cream/70 p-2.5">
              <p className="text-[11px] uppercase text-stone">{t('per day')}</p>
              <p className="font-semibold tabular-nums">{money(budget.perDay, currency, locale)}</p>
            </div>
          </div>

          <div className="mt-4">
            <label className="label" htmlFor="limit">{t('Your ceiling')}</label>
            <div className="flex gap-2">
              <input
                id="limit"
                type="number"
                min={0}
                placeholder={t('No limit set')}
                className="input !py-1.5"
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && saveLimit()}
              />
              <button onClick={saveLimit} disabled={busy} className="btn-secondary !py-1.5">{t('Set')}</button>
            </div>
            <p className="mt-2 text-[11px] text-stone">
              {t('Your ceiling does not cap the estimate. The full estimate and any over-limit amount remain visible.')}
            </p>
            {budget.limit != null && (
              <div className="mt-2">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-cream">
                  <div className={clsx('h-full rounded-full', over ? 'bg-clay-500' : 'bg-moss-500')} style={{ width: `${ceilingProgress}%` }} />
                </div>
                <p className={clsx('mt-1 text-xs', over ? 'text-clay-600' : 'text-moss-600')}>
                  {budget.limit > 0
                    ? t('{percent}% of {amount}', { percent: Math.round((budget.total / budget.limit) * 100), amount: money(budget.limit, currency, locale) })
                    : `${over ? t('Over ceiling') : t('0% of')} ${money(budget.limit, currency, locale)}`}
                </p>
              </div>
            )}
          </div>
        </div>

        {scenario && (
          <div className="card p-4">
            <p className="eyebrow mb-3">{t('Estimated range')} · {t(BUDGET_LABEL[scenario.mode])}</p>
            <div className="grid grid-cols-3 gap-2">
              {['low', 'typical', 'high'].map((key) => (
                <div key={key} className={clsx('rounded-lg p-2', key === 'typical' ? 'bg-cream' : 'bg-white/60')}>
                  <p className="text-[11px] uppercase text-stone">{t(key)}</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">{money(scenario[key].total, currency, locale)}</p>
                  <p className="text-[10px] text-stone">{money(scenario[key].perPerson, currency, locale)} {t('per person')}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-stone">{t('Low and High vary unverified prices by -20% and +25%; contingency is added once.')}</p>
          </div>
        )}

        {insights?.length > 0 && (
          <div className="note">
            <p className="mb-1 font-semibold text-ink">{t('A few thoughts')}</p>
            <ul className="space-y-1.5">
              {insights.map((tip) => <li key={tip}>{t(tip)}</li>)}
            </ul>
          </div>
        )}

        <button onClick={estimate} disabled={busy} className="btn-secondary w-full text-xs">
          <Calculator size={14} /> {t('Re-estimate from itinerary')}
        </button>
      </aside>
    </div>
  )
}
