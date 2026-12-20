import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { cleanVideoLink, youtubeId } from './videoLink'
import './ClaudeStudio.css'

const defaultCategories = ['Travel & Exploration', 'Real People & Human Stories', 'Mythology & Ancient Culture', 'History & Lost Civilisations', 'Mysteries & Investigations', 'AI, Science & Future', 'Interesting Facts & Knowledge']

// One entry per tab. The first field is the row's name.
const tabs = [
  {
    id: 'videos', label: 'Videos', one: 'video', table: 'studio_videos', newestFirst: true,
    fields: [
      { key: 'title', label: 'Video name', heading: 'Video', required: true, max: 200 },
      { key: 'category', label: 'Category', type: 'category' },
      { key: 'format', label: 'Type', type: 'select', options: ['Long video', 'Short / Reel', 'Both'] },
      { key: 'status', label: 'Status', type: 'status', options: ['Idea', 'Script', 'Voice', 'Editing', 'Review', 'Published'] },
      { key: 'link', label: 'Link', type: 'link', max: 500 },
      { key: 'notes', label: 'Notes', type: 'notes', max: 5000 },
    ],
  },
  {
    id: 'topics', label: 'Topics', one: 'topic', table: 'studio_topics', newestFirst: true, filters: true,
    fields: [
      { key: 'title', label: 'Topic', required: true, max: 200 },
      { key: 'category', label: 'Category', type: 'category' },
      { key: 'format', label: 'Format', type: 'select', options: ['', 'Long', 'Reel/Short', 'Long + Reel'] },
      { key: 'status', label: 'Status', type: 'status', options: ['Idea', 'Planned', 'In progress', 'Done', 'Posted'] },
      { key: 'notes', label: 'Notes', type: 'notes', max: 5000 },
    ],
  },
  {
    id: 'categories', label: 'Categories & mix', one: 'category', table: 'studio_categories',
    fields: [
      { key: 'name', label: 'Category', required: true, max: 100 },
      { key: 'description', label: 'What it is', type: 'notes', max: 500 },
      { key: 'mix_percent', label: 'Mix %', type: 'percent' },
    ],
  },
  {
    id: 'shows', label: 'Shows', one: 'show', table: 'studio_shows',
    fields: [
      { key: 'name', label: 'Show name', heading: 'Show', required: true, max: 200 },
      { key: 'categories', label: 'Categories', max: 300 },
      { key: 'notes', label: 'Notes', type: 'notes', max: 5000 },
    ],
  },
]

const viewsEveryMs = 60000

async function loadViews(ids) {
  const { data, error } = await supabase.functions.invoke('youtube-stats', { body: { ids } })
  if (!error) return data.views
  const details = await error.context?.json?.().catch(() => null)
  throw new Error(details?.error || 'View counts are not available. Check that the youtube-stats function is deployed in Supabase.')
}

const columnsOf = (tab) => ['id', ...tab.fields.map((field) => field.key), 'created_at'].join(', ')
const nameOf = (tab, row) => row[tab.fields[0].key]

function loadErrorMessage(tab, error) {
  return ['42P01', 'PGRST205'].includes(error.code)
    ? `The ${tab.table} table is not in your database yet. Run the Claude Studio migrations in Supabase first.`
    : `Could not load this table: ${error.message}`
}

function saveErrorMessage(tab, error) {
  return error.code === '23505' ? `You already have a ${tab.one} with that name.` : `Could not save: ${error.message}`
}

export default function ClaudeStudio({ userId, confirmAction, Icon }) {
  const [tabId, setTabId] = useState('videos')
  const [rowsByTab, setRowsByTab] = useState({})
  const [loadErrors, setLoadErrors] = useState({})
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [actionError, setActionError] = useState('')
  const [draft, setDraft] = useState(null)
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [busyIds, setBusyIds] = useState([])
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [views, setViews] = useState({})
  const [viewsCheckedAt, setViewsCheckedAt] = useState(null)
  const [viewsError, setViewsError] = useState('')
  const [viewsLoading, setViewsLoading] = useState(false)
  const [viewsRefresh, setViewsRefresh] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all(tabs.map((tab) => supabase
      .from(tab.table)
      .select(columnsOf(tab))
      .eq('user_id', userId)
      .order('created_at', { ascending: !tab.newestFirst })))
      .then((results) => {
        if (!active) return
        const rows = {}
        const errors = {}
        results.forEach(({ data, error }, index) => {
          const tab = tabs[index]
          rows[tab.id] = data || []
          if (error) errors[tab.id] = loadErrorMessage(tab, error)
        })
        setRowsByTab(rows)
        setLoadErrors(errors)
        setLoading(false)
      })
    return () => { active = false }
  }, [userId, reload])

  const videoIds = [...new Set((rowsByTab.videos || []).map((video) => youtubeId(video.link)).filter(Boolean))].sort().join(',')

  // Ask YouTube when the Videos tab opens, then every minute while the page is on screen.
  useEffect(() => {
    if (tabId !== 'videos' || !videoIds) return undefined
    let active = true
    const check = async () => {
      if (document.hidden) return
      setViewsLoading(true)
      try {
        const latest = await loadViews(videoIds.split(','))
        if (!active) return
        setViews(latest)
        setViewsCheckedAt(new Date())
        setViewsError('')
      } catch (error) {
        if (active) setViewsError(error.message)
      } finally {
        if (active) setViewsLoading(false)
      }
    }
    check()
    const timer = setInterval(check, viewsEveryMs)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [tabId, videoIds, viewsRefresh])

  const tab = tabs.find((item) => item.id === tabId)
  const rows = rowsByTab[tabId] || []
  const loadError = loadErrors[tabId]
  const savedCategories = (rowsByTab.categories || []).map((category) => category.name)
  const categoryNames = savedCategories.length ? savedCategories : defaultCategories
  const usageKnown = !loadErrors.topics && !loadErrors.videos
  const countIn = (id, category) => (rowsByTab[id] || []).filter((row) => row.category === category).length
  const mixTotal = (rowsByTab.categories || []).reduce((sum, category) => sum + category.mix_percent, 0)
  const searchText = search.trim().toLowerCase()
  const visibleRows = tab.filters
    ? rows.filter((row) => (!categoryFilter || row.category === categoryFilter)
      && (!statusFilter || row.status === statusFilter)
      && (!searchText || `${row.title} ${row.notes}`.toLowerCase().includes(searchText)))
    : rows
  const topicCategories = [...new Set([...categoryNames, ...(rowsByTab.topics || []).map((row) => row.category)])]

  const changeRows = (id, change) => setRowsByTab((current) => ({ ...current, [id]: change(current[id] || []) }))

  const openTab = (id) => {
    setTabId(id)
    setActionError('')
  }

  const openForm = (row) => {
    setFormError('')
    if (row) return setDraft(row)
    setDraft(Object.fromEntries(tab.fields.map((field) => {
      if (field.type === 'category') return [field.key, (tab.filters && categoryFilter) || categoryNames[0]]
      if (field.type === 'percent') return [field.key, 0]
      return [field.key, field.options?.[0] ?? '']
    })))
  }

  const saveRow = async (event) => {
    event.preventDefault()
    const values = Object.fromEntries(tab.fields.map(({ key, type }) => [key, type === 'percent' ? Number(draft[key]) : draft[key].trim()]))
    if (!nameOf(tab, values)) return setFormError(`Enter a ${tab.one} name.`)
    if (values.link) {
      values.link = cleanVideoLink(values.link)
      if (!values.link) return setFormError('That is not a video link. Open the video on YouTube or Instagram, press Share, and paste the link here.')
    }

    setSaving(true)
    setFormError('')
    const request = draft.id
      ? supabase.from(tab.table).update(values).eq('id', draft.id).eq('user_id', userId)
      : supabase.from(tab.table).insert({ ...values, user_id: userId })
    const { data, error } = await request.select(columnsOf(tab)).single()
    setSaving(false)
    if (error) return setFormError(saveErrorMessage(tab, error))

    if (draft.id) {
      const oldName = rows.find((row) => row.id === data.id)?.name
      changeRows(tab.id, (current) => current.map((row) => row.id === data.id ? data : row))
      // The database renames the category in topics and videos too; show the same here.
      if (tab.id === 'categories' && oldName !== data.name) {
        for (const id of ['topics', 'videos']) changeRows(id, (current) => current.map((row) => row.category === oldName ? { ...row, category: data.name } : row))
        if (categoryFilter === oldName) setCategoryFilter(data.name)
      }
    } else changeRows(tab.id, (current) => tab.newestFirst ? [data, ...current] : [...current, data])
    setDraft(null)
  }

  const runForRow = async (id, action) => {
    setBusyIds((current) => [...current, id])
    setActionError('')
    const { error } = await action()
    setBusyIds((current) => current.filter((busyId) => busyId !== id))
    if (error) setActionError(`Could not save that change: ${error.message}`)
    return !error
  }

  const changeStatus = async (row, status) => {
    const saved = await runForRow(row.id, () => supabase.from(tab.table).update({ status }).eq('id', row.id).eq('user_id', userId).select('id').single())
    if (saved) changeRows(tab.id, (current) => current.map((item) => item.id === row.id ? { ...item, status } : item))
  }

  const deleteRow = async (row) => {
    if (!await confirmAction({ title: `Delete this ${tab.one}?`, message: `“${nameOf(tab, row)}” will be removed from the table.`, confirmLabel: 'Delete' })) return
    const deleted = await runForRow(row.id, () => supabase.from(tab.table).delete().eq('id', row.id).eq('user_id', userId))
    if (deleted) changeRows(tab.id, (current) => current.filter((item) => item.id !== row.id))
  }

  const renderViews = (video) => {
    const id = youtubeId(video.link)
    if (!id || !viewsCheckedAt) return '–'
    if (!(id in views)) return <span title="YouTube shows no public video for this link. It may be private, deleted or mistyped.">Not public</span>
    return views[id] === null ? 'Hidden' : views[id].toLocaleString('en-IN')
  }

  const renderCell = (field, row, busy) => {
    const value = row[field.key]
    if (field.type === 'status') return <select className={`studio-status studio-status-${value.toLowerCase().replaceAll(' ', '-')}`} aria-label={`Status of ${nameOf(tab, row)}`} value={value} disabled={busy} onChange={(event) => changeStatus(row, event.target.value)}>{field.options.map((option) => <option key={option}>{option}</option>)}</select>
    if (field.type === 'link') {
      const link = cleanVideoLink(value)
      if (link) return <a href={link} target="_blank" rel="noreferrer" aria-label={`Open ${nameOf(tab, row)}`}>Open</a>
      return value ? <span className="studio-bad-link">Not a video link</span> : '–'
    }
    if (field.type === 'percent') return `${value}%`
    return value || '–'
  }

  const renderInput = (field, isFirst) => {
    const shared = {
      id: `studio-${field.key}`,
      value: draft[field.key],
      disabled: saving,
      onChange: (event) => setDraft((current) => ({ ...current, [field.key]: event.target.value })),
    }
    if (field.type === 'notes') return <textarea {...shared} rows={4} maxLength={field.max} />
    if (field.type === 'percent') return <input {...shared} type="number" min={0} max={100} step={1} required />
    if (field.type === 'link') return <input {...shared} inputMode="url" maxLength={field.max} placeholder="Paste the YouTube or Instagram link" />
    const options = field.type === 'category' ? [...new Set([...categoryNames, draft[field.key]])] : field.options
    if (options) return <select {...shared}>{options.map((option) => <option key={option} value={option}>{option || 'Not decided'}</option>)}</select>
    return <input {...shared} autoFocus={isFirst} required={field.required} maxLength={field.max} />
  }

  return (
    <section className="panel studio-panel">
      <div className="studio-tabs" role="group" aria-label="Claude Studio tables">
        {tabs.map((item) => <button key={item.id} type="button" className="studio-tab" aria-pressed={item.id === tabId} onClick={() => openTab(item.id)}>{item.label}{!loading && !loadErrors[item.id] && <span>{rowsByTab[item.id].length}</span>}</button>)}
      </div>
      <div className="section-heading">
        <div><span className="section-kicker">LIFEWITHSAKETH</span><h2>{tab.label}</h2></div>
        <button type="button" className="primary-button" onClick={() => openForm()} disabled={loading || Boolean(loadError)}><Icon name="plus" size={15} /> Add {tab.one}</button>
      </div>
      {actionError && <p className="studio-error" role="alert">{actionError}</p>}
      {tab.id === 'categories' && rows.length > 0 && mixTotal !== 100 && <p className="studio-hint">The mix adds up to {mixTotal}%, not 100%.</p>}
      {tab.id === 'videos' && videoIds && <div className="studio-views" role="status">
        {viewsCheckedAt && <span><strong>{Object.values(views).reduce((sum, count) => sum + (count || 0), 0).toLocaleString('en-IN')}</strong> YouTube views, checked at {viewsCheckedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
        {viewsError && <span className="studio-error">{viewsError}</span>}
        <button type="button" onClick={() => setViewsRefresh((count) => count + 1)} disabled={viewsLoading}>{viewsLoading ? 'Checking…' : 'Refresh views'}</button>
      </div>}
      {tab.filters && rows.length > 0 && <div className="studio-filters">
        <input type="search" aria-label="Search topics" placeholder="Search topics or notes" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select aria-label="Show category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="">All categories</option>{topicCategories.map((name) => <option key={name}>{name}</option>)}</select>
        <select aria-label="Show status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{tab.fields.find((field) => field.key === 'status').options.map((status) => <option key={status}>{status}</option>)}</select>
      </div>}

      {loading ? <div className="empty-state" role="status"><strong>Loading your studio…</strong></div>
        : loadError ? <div className="empty-state" role="alert"><strong>{loadError}</strong><button type="button" className="primary-button" onClick={() => { setLoading(true); setReload((count) => count + 1) }}>Try again</button></div>
        : rows.length === 0 ? <div className="empty-state"><strong>Nothing here yet</strong><span>Press Add {tab.one} to start this table.</span></div>
        : visibleRows.length === 0 ? <div className="empty-state"><strong>No {tab.label.toLowerCase()} match</strong></div>
        : <div className="studio-table-wrap"><table className="studio-table">
          <thead><tr>{tab.fields.map((field) => <th key={field.key}>{field.heading || field.label}</th>)}{tab.id === 'categories' && <th>Topics</th>}{tab.id === 'videos' && <th>Views</th>}<th><span className="studio-sr-only">Actions</span></th></tr></thead>
          <tbody>{visibleRows.map((row) => {
            const busy = busyIds.includes(row.id)
            const name = nameOf(tab, row)
            const inUse = tab.id === 'categories' && (!usageKnown || countIn('topics', name) + countIn('videos', name) > 0)
            return <tr key={row.id}>
              {tab.fields.map((field, index) => <td key={field.key} data-label={index ? field.label : undefined} className={index === 0 ? 'studio-title' : field.type === 'notes' ? 'studio-notes' : undefined}>{renderCell(field, row, busy)}</td>)}
              {tab.id === 'categories' && <td data-label="Topics">{loadErrors.topics ? '–' : countIn('topics', name)}</td>}
              {tab.id === 'videos' && <td data-label="Views" className="studio-count">{renderViews(row)}</td>}
              <td className="studio-actions">
                <button type="button" onClick={() => openForm(row)} disabled={busy} aria-label={`Edit ${name}`}>Edit</button>
                <button type="button" onClick={() => deleteRow(row)} disabled={busy || inUse} title={inUse ? 'Move its topics and videos to another category first' : undefined} aria-label={`Delete ${name}`}><Icon name="trash" size={15} /></button>
              </td>
            </tr>
          })}</tbody>
        </table></div>}

      {draft && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDraft(null) }}>
        <form className="idea-modal studio-modal" role="dialog" aria-modal="true" aria-labelledby="studio-form-title" onSubmit={saveRow}>
          <button type="button" className="modal-close" onClick={() => setDraft(null)} aria-label="Close" disabled={saving}><Icon name="close" size={18} /></button>
          <h2 id="studio-form-title">{draft.id ? 'Edit' : 'Add'} {tab.one}</h2>
          {tab.fields.map((field, index) => <div key={field.key}>
            <label htmlFor={`studio-${field.key}`}>{field.label} {!field.required && field.max && <span>OPTIONAL</span>}</label>
            {renderInput(field, index === 0)}
          </div>)}
          {formError && <p className="studio-error" role="alert">{formError}</p>}
          <button type="submit" className="primary-button modal-submit" disabled={saving}><Icon name="check" size={16} /> {saving ? 'Saving…' : 'Save'}</button>
        </form>
      </div>}
    </section>
  )
}
