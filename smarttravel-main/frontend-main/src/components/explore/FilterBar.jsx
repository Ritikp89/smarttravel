import { Compass, Landmark, Mountain, Search, Waves, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../../context/LanguageContext'
import { convertCurrency, normalizeCurrency } from '../../services/currency'

const REGIONS = ['Europe', 'Asia', 'North America', 'South America', 'Africa', 'Oceania', 'Middle East']
const QUICK_TAGS = [
  { label: 'Adventure', value: 'adventure', Icon: Compass },
  { label: 'Mountains', value: 'mountains', Icon: Mountain },
  { label: 'Beaches', value: 'beach', Icon: Waves },
  { label: 'Culture', value: 'culture', Icon: Landmark },
]

export default function FilterBar({
  filters,
  tags,
  onChange,
  onSearchWorldwide,
  worldwideLoading,
  isAuthed,
  currency = 'INR',
  defaultBudgetLevel = 'mid',
}) {
  const { t } = useLanguage()
  const selectedCurrency = normalizeCurrency(currency)
  const set = (patch) => onChange({ ...filters, ...patch })
  const active = filters.q
    || filters.region
    || filters.tag
    || filters.maxDaily
    || filters.season
    || filters.budgetLevel !== defaultBudgetLevel
  const availableTags = Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string' && tag.trim()) : []
  const availableQuickTags = QUICK_TAGS.filter(({ value }) => availableTags.some((tag) => tag.toLowerCase() === value))
  const quickTagValues = new Set(availableQuickTags.map(({ value }) => value))
  const additionalTags = availableTags.filter((tag) => !quickTagValues.has(tag.toLowerCase()))

  const commitBudgetCap = (event) => {
    const rawAmount = event.currentTarget.value
    const amount = Number(rawAmount)
    set({
      maxDaily: rawAmount && Number.isFinite(amount) && amount > 0
        ? String(convertCurrency(amount, 'USD', selectedCurrency))
        : '',
    })
  }

  const clearFilters = () => {
    onChange({
      q: '',
      region: '',
      tag: '',
      sort: filters.sort,
      budgetLevel: defaultBudgetLevel,
      maxDaily: '',
      season: '',
    })
  }

  return (
    <div className="explore-filter-panel card p-4 sm:p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone" />
          <input
            className="input !pl-10"
            placeholder={t('Search a city, region, country, or landmark worldwide')}
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                onSearchWorldwide?.()
              }
            }}
          />
        </div>
        {isAuthed ? (
          <button
            type="button"
            onClick={onSearchWorldwide}
            disabled={filters.q.trim().length < 2 || worldwideLoading}
            className="btn-secondary shrink-0"
          >
            <Search size={14} /> {worldwideLoading ? t('Searching…') : t('Search worldwide')}
          </button>
        ) : (
          <Link to="/login" state={{ from: `/explore?q=${encodeURIComponent(filters.q)}` }} className="btn-secondary shrink-0">
            {t('Log in to search worldwide')}
          </Link>
        )}
        <select className="input md:w-44" value={filters.region} onChange={(e) => set({ region: e.target.value })}>
          <option value="">{t('Anywhere')}</option>
          {REGIONS.map((r) => (
            <option key={r} value={r}>{t(r)}</option>
          ))}
        </select>
        <select className="input md:w-44" value={filters.sort} onChange={(e) => set({ sort: e.target.value })}>
          <option value="popular">{t('Most popular')}</option>
          <option value="rating">{t('Highest rated')}</option>
          <option value="cheapest">{t('Cheapest first')}</option>
          <option value="name">{t('A to Z')}</option>
        </select>
        {active && (
          <button type="button" onClick={clearFilters} className="btn-ghost !px-3">
            <X size={14} /> {t('Clear')}
          </button>
        )}
      </div>

      <div className="explore-filter-panel__details">
        <label>
          <span>{t('Budget style')}</span>
          <select className="input" value={filters.budgetLevel} onChange={(e) => set({ budgetLevel: e.target.value })}>
            <option value="budget">{t('Budget')}</option>
            <option value="mid">{t('Mid-range')}</option>
            <option value="luxury">{t('Premium')}</option>
          </select>
        </label>
        <label>
          <span>{t('Max daily budget ({currency})', { currency: selectedCurrency })}</span>
          <input
            key={`${filters.maxDaily}-${selectedCurrency}`}
            className="input"
            type="number"
            min="1"
            step="1"
            defaultValue={filters.maxDaily ? convertCurrency(Number(filters.maxDaily), selectedCurrency) : ''}
            onBlur={commitBudgetCap}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
            aria-label={t('Maximum per-person daily budget in {currency}', { currency: selectedCurrency })}
          />
        </label>
        <label>
          <span>{t('Weather and season')}</span>
          <select className="input" value={filters.season} onChange={(e) => set({ season: e.target.value })}>
            <option value="">{t('Any season')}</option>
            <option value="best-now">{t('Best to visit this month')}</option>
          </select>
        </label>
      </div>
      <p className="explore-filter-panel__hint">
        {t('Season matching uses each destination’s catalog best-time months, not a live forecast. Budget caps compare per-person daily estimates.')}
      </p>

      {availableQuickTags.length > 0 && (
        <div className="explore-filter-panel__quick" aria-label={t('Quick destination filters')}>
          {availableQuickTags.map(({ label, value, Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => set({ tag: filters.tag === value ? '' : value })}
              aria-pressed={filters.tag === value}
              className={filters.tag === value ? 'explore-quick-filter is-active' : 'explore-quick-filter'}
            >
              <Icon size={15} aria-hidden="true" /> {t(label)}
            </button>
          ))}
        </div>
      )}

      {additionalTags.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={t('More destination interests')}>
          {additionalTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => set({ tag: filters.tag === tag ? '' : tag })}
              className={filters.tag === tag ? 'chip-on shrink-0' : 'chip-idle shrink-0'}
              aria-pressed={filters.tag === tag}
            >
              {t(tag)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
