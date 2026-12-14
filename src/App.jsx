import { useEffect, useRef, useState } from 'react'

const STORAGE_KEY = 'attendance-data-v2'
const OLD_STORAGE_KEY = 'attendance-data-v1'
const APP_NAME = 'נוכחות'
// URL of the Google Apps Script web app that emails issue reports to the developer
// from the developer's Gmail (see scripts/issue-report.gs and the README).
const ISSUE_ENDPOINT =
  'https://script.google.com/macros/s/AKfycbydg6CSAWO1jiFgmTOeVnjRaLm3l3M8x-7eG3zN97Wqrq0uag8OMoHv5Kob4ZdrqHCk/exec'
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())

/*
  Data shape:
  {
    pin, managerEmail, emailPromptDone, kiosk, kioskGroupId, selectedGroupId,
    groups: [{ id, name, day: 0-6 (Sunday = 0) | null, time: 'HH:MM', people: [{ id, name, email, phone }] }],
    attendance: { [groupId]: { ['YYYY-MM-DD']: { [personId]: { name, at: ISO } } } }
  }
*/

const emptyData = () => ({
  pin: null, managerEmail: '', emailPromptDone: false, kiosk: false, kioskGroupId: null, selectedGroupId: null, groups: [], attendance: {},
})

const normalize = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const pad = (n) => String(n).padStart(2, '0')
const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const formatDate = (key) =>
  new Date(key + 'T00:00').toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' })
const formatTime = (iso) => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
const hasDay = (g) => g.day !== null && g.day !== undefined && g.day !== ''
const scheduleLabel = (g) => [hasDay(g) && `יום ${DAYS[g.day]}`, g.time].filter(Boolean).join(' ')
const groupLabel = (g) => [scheduleLabel(g), g.name].filter(Boolean).join(' · ')
const sortGroups = (gs) =>
  [...gs].sort((a, b) =>
    (hasDay(a) ? a.day : 7) - (hasDay(b) ? b.day : 7) ||
    (a.time || '99:99').localeCompare(b.time || '99:99') ||
    a.name.localeCompare(b.name, 'he'))
const weekdayOf = (key) => new Date(key + 'T00:00').getDay()
const shiftDate = (key, days) => {
  const d = new Date(key + 'T00:00')
  d.setDate(d.getDate() + days)
  return dateKey(d)
}
// The most recent date (today or earlier) on which the group meets.
const latestSession = (g) => {
  const today = dateKey()
  return hasDay(g) ? shiftDate(today, -((weekdayOf(today) - g.day + 7) % 7)) : today
}

// Convert the single-list v1 format into one group, keeping any existing marks.
function migrate(v1) {
  const data = { ...emptyData(), pin: v1.pin ?? null }
  const oldPeople = v1.people || []
  if (oldPeople.length === 0) return data
  const groupId = newId()
  data.groups = [{
    id: groupId, name: 'קבוצה 1', day: null, time: '',
    people: oldPeople.map(({ id, name, email, phone }) => ({ id, name, email: email || '', phone: phone || '' })),
  }]
  const days = {}
  oldPeople.forEach((p) => {
    if (!p.present || !p.signedAt) return
    const key = dateKey(new Date(p.signedAt))
    days[key] = { ...(days[key] || {}), [p.id]: { name: p.name, at: p.signedAt } }
  })
  data.attendance = { [groupId]: days }
  data.selectedGroupId = groupId
  if (v1.kiosk) {
    data.kiosk = true
    data.kioskGroupId = groupId
  }
  return data
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...emptyData(), ...JSON.parse(raw) }
    const old = localStorage.getItem(OLD_STORAGE_KEY)
    if (old) return migrate(JSON.parse(old))
  } catch {
    /* ignore corrupt storage */
  }
  return emptyData()
}

export default function App() {
  const [data, setData] = useState(loadData)
  // Stay locked in sign-in mode after a refresh, so a user can't escape it by reloading.
  const [screen, setScreen] = useState(() => {
    const d = loadData()
    if (!d.pin) return 'setup'
    return d.kiosk && d.groups.some((g) => g.id === d.kioskGroupId) ? 'kiosk' : 'login'
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  }, [data])

  const update = (patch) => setData((d) => ({ ...d, ...patch }))

  const setGroups = (fn) => setData((d) => ({ ...d, groups: fn(d.groups) }))

  const setGroupPeople = (groupId, fn) =>
    setGroups((gs) => gs.map((g) => (g.id === groupId ? { ...g, people: fn(g.people) } : g)))

  const deleteGroup = (groupId) =>
    setData((d) => {
      const attendance = { ...d.attendance }
      delete attendance[groupId]
      return {
        ...d,
        groups: d.groups.filter((g) => g.id !== groupId),
        attendance,
        selectedGroupId: d.selectedGroupId === groupId ? null : d.selectedGroupId,
      }
    })

  // Set or clear a mark for one person in one group on one date.
  const mark = (groupId, date, person, on) =>
    setData((d) => {
      const group = { ...(d.attendance[groupId] || {}) }
      const day = { ...(group[date] || {}) }
      if (on) day[person.id] = { name: person.name, at: new Date().toISOString() }
      else delete day[person.id]
      if (Object.keys(day).length) group[date] = day
      else delete group[date]
      return { ...d, attendance: { ...d.attendance, [groupId]: group } }
    })

  const clearDay = (groupId, date) =>
    setData((d) => {
      const group = { ...(d.attendance[groupId] || {}) }
      delete group[date]
      return { ...d, attendance: { ...d.attendance, [groupId]: group } }
    })

  const startKiosk = (groupId) => {
    update({ kiosk: true, kioskGroupId: groupId })
    setScreen('kiosk')
  }
  const leaveKiosk = () => {
    update({ kiosk: false, kioskGroupId: null })
    setScreen('admin')
  }

  if (screen === 'setup')
    return (
      <SetupPin
        onDone={(pin, managerEmail) => {
          update({ pin, managerEmail, emailPromptDone: true })
          setScreen('admin')
        }}
      />
    )

  if (screen === 'login')
    return <PinPrompt title="כניסת מנהל" pin={data.pin} onSuccess={() => setScreen('admin')} />

  const kioskGroup = data.groups.find((g) => g.id === data.kioskGroupId)
  if ((screen === 'kiosk' || screen === 'unlock') && kioskGroup)
    return (
      <>
        <Kiosk
          group={kioskGroup}
          attendance={data.attendance[kioskGroup.id] || {}}
          onSign={(person) => mark(kioskGroup.id, dateKey(), person, true)}
          onAddAndSign={(name) => {
            const person = { id: newId(), name, email: '', phone: '' }
            setGroupPeople(kioskGroup.id, (ps) => [...ps, person])
            mark(kioskGroup.id, dateKey(), person, true)
            return person
          }}
          onAdmin={() => setScreen('unlock')}
        />
        {screen === 'unlock' && (
          <div className="overlay">
            <PinPrompt
              title="למנהל בלבד"
              pin={data.pin}
              onSuccess={leaveKiosk}
              onCancel={() => setScreen('kiosk')}
            />
          </div>
        )}
      </>
    )

  const groups = sortGroups(data.groups)
  const selected = groups.find((g) => g.id === data.selectedGroupId) || groups[0] || null

  return (
    <Admin
      groups={groups}
      selected={selected}
      attendance={selected ? data.attendance[selected.id] || {} : {}}
      onSelectGroup={(id) => update({ selectedGroupId: id })}
      setGroups={setGroups}
      setGroupPeople={setGroupPeople}
      deleteGroup={deleteGroup}
      mark={mark}
      clearDay={clearDay}
      onStartKiosk={startKiosk}
      onLock={() => setScreen('login')}
      onChangePin={(pin) => update({ pin })}
      managerEmail={data.managerEmail || ''}
      onSetManagerEmail={(managerEmail) => update({ managerEmail, emailPromptDone: true })}
      askEmail={!data.managerEmail && !data.emailPromptDone}
      onSkipEmail={() => update({ emailPromptDone: true })}
    />
  )
}

/* ---------------- PIN screens ---------------- */

function SetupPin({ onDone }) {
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (pin.length < 4) return setError('הקוד חייב להכיל לפחות 4 ספרות')
    if (pin !== confirm) return setError('הקודים אינם תואמים')
    if (email.trim() && !isEmail(email)) return setError('כתובת האימייל אינה תקינה')
    onDone(pin, email.trim())
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1>ברוכים הבאים</h1>
        <p className="muted">צרו קוד מנהל. רק אתם תוכלו לנהל את הרשימות או לצאת ממצב הרישום.</p>
        <input type="password" inputMode="numeric" placeholder="קוד חדש" value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus />
        <input type="password" inputMode="numeric" placeholder="אימות קוד" value={confirm}
          onChange={(e) => setConfirm(e.target.value.replace(/\D/g, ''))} />
        <input type="email" dir="ltr" placeholder="אימייל (רשות)" value={email}
          onChange={(e) => setEmail(e.target.value)} />
        <p className="muted small-text">האימייל משמש רק כדי שהמפתח יוכל לחזור אליכם בדיווחי תקלות.</p>
        {error && <p className="error">{error}</p>}
        <button className="primary">שמירת קוד</button>
      </form>
    </div>
  )
}

function PinPrompt({ title, pin, onSuccess, onCancel }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState(false)

  const submit = (e) => {
    e.preventDefault()
    if (value === pin) onSuccess()
    else {
      setError(true)
      setValue('')
    }
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <h1>{title}</h1>
        <input type="password" inputMode="numeric" placeholder="הזינו קוד" value={value}
          onChange={(e) => { setValue(e.target.value.replace(/\D/g, '')); setError(false) }} autoFocus />
        {error && <p className="error">קוד שגוי</p>}
        <button className="primary">פתיחה</button>
        {onCancel && <button type="button" className="ghost" onClick={onCancel}>ביטול</button>}
      </form>
    </div>
  )
}

/* ---------------- Admin ---------------- */

function Admin({
  groups, selected, attendance, onSelectGroup, setGroups, setGroupPeople, deleteGroup,
  mark, clearDay, onStartKiosk, onLock, onChangePin, managerEmail, onSetManagerEmail,
  askEmail, onSkipEmail,
}) {
  const [groupForm, setGroupForm] = useState(null) // null | { id?, name, time }
  const [groupError, setGroupError] = useState('')
  const [reporting, setReporting] = useState(false)
  const [date, setDate] = useState(() => (selected ? latestSession(selected) : dateKey()))
  const today = dateKey()

  // Show the group's latest session whenever the admin switches group or changes its schedule.
  useEffect(() => {
    if (selected) setDate(latestSession(selected))
  }, [selected?.id, selected?.day])

  const saveGroup = (e) => {
    e.preventDefault()
    const name = groupForm.name.trim()
    if (!name) return setGroupError('יש להזין שם לקבוצה')
    const entry = { name, day: groupForm.day === '' ? null : Number(groupForm.day), time: groupForm.time }
    if (groupForm.id) {
      setGroups((gs) => gs.map((g) => (g.id === groupForm.id ? { ...g, ...entry } : g)))
    } else {
      const id = newId()
      setGroups((gs) => [...gs, { id, ...entry, people: [] }])
      onSelectGroup(id)
    }
    setGroupForm(null)
    setGroupError('')
  }

  const removeGroup = () => {
    if (window.confirm(`למחוק את הקבוצה "${selected.name}"? כל המשתתפים וכל היסטוריית הנוכחות שלה יימחקו.`))
      deleteGroup(selected.id)
  }

  const changePin = () => {
    const pin = window.prompt('קוד חדש (לפחות 4 ספרות):')
    if (pin === null) return
    if (!/^\d{4,}$/.test(pin)) return window.alert('הקוד חייב להכיל לפחות 4 ספרות')
    onChangePin(pin)
  }

  return (
    <div className="page">
      <header className="topbar">
        <h1>נוכחות</h1>
        <div className="row">
          <button className="ghost small" onClick={() => setReporting((r) => !r)}>דיווח על תקלה</button>
          <button className="ghost small" onClick={changePin}>שינוי קוד</button>
          <button className="ghost small" onClick={onLock}>נעילה</button>
        </div>
      </header>

      {askEmail && !reporting && <EmailPrompt onSave={onSetManagerEmail} onSkip={onSkipEmail} />}

      {reporting && (
        <IssueReport managerEmail={managerEmail} onSetManagerEmail={onSetManagerEmail}
          onClose={() => setReporting(false)} />
      )}

      <section className="card">
        <div className="row spread">
          <h2>קבוצות</h2>
          {!groupForm && (
            <button className="ghost small" onClick={() => { setGroupForm({ name: '', day: String(new Date().getDay()), time: '' }); setGroupError('') }}>
              + קבוצה חדשה
            </button>
          )}
        </div>

        {groups.length === 0 && !groupForm && (
          <p className="muted">צרו קבוצה לכל שעת אימון (למשל 09:00, 11:00) ולכל אחת רשימת משתתפים משלה.</p>
        )}

        {groups.length > 0 && (
          <div className="chips">
            {groups.map((g) => (
              <button key={g.id} className={g.id === selected?.id ? 'chip active' : 'chip'} onClick={() => onSelectGroup(g.id)}>
                {scheduleLabel(g) && <span className="chip-time">{scheduleLabel(g)}</span>}
                {g.name}
              </button>
            ))}
          </div>
        )}

        {groupForm && (
          <form className="subform" onSubmit={saveGroup}>
            <h3>{groupForm.id ? 'עריכת קבוצה' : 'קבוצה חדשה'}</h3>
            <input placeholder="שם הקבוצה *" value={groupForm.name} autoFocus
              onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })} />
            <label className="field">
              <span className="muted small-text">יום בשבוע</span>
              <select value={groupForm.day} onChange={(e) => setGroupForm({ ...groupForm, day: e.target.value })}>
                {DAYS.map((d, i) => <option key={i} value={i}>יום {d}</option>)}
                <option value="">ללא יום קבוע</option>
              </select>
            </label>
            <label className="field">
              <span className="muted small-text">שעה</span>
              <input type="time" dir="ltr" value={groupForm.time}
                onChange={(e) => setGroupForm({ ...groupForm, time: e.target.value })} />
            </label>
            {groupError && <p className="error">{groupError}</p>}
            <div className="row">
              <button className="primary">{groupForm.id ? 'שמירת שינויים' : 'יצירת קבוצה'}</button>
              <button type="button" className="ghost" onClick={() => { setGroupForm(null); setGroupError('') }}>ביטול</button>
            </div>
          </form>
        )}

        {selected && !groupForm && (
          <div className="row">
            <button className="ghost small"
              onClick={() => { setGroupForm({ id: selected.id, name: selected.name, day: hasDay(selected) ? String(selected.day) : '', time: selected.time }); setGroupError('') }}>
              עריכת הקבוצה
            </button>
            <button className="ghost small danger" onClick={removeGroup}>מחיקת הקבוצה</button>
          </div>
        )}
      </section>

      {selected && (
        <GroupView
          key={selected.id}
          group={selected}
          attendance={attendance}
          date={date}
          today={today}
          setDate={setDate}
          setPeople={(fn) => setGroupPeople(selected.id, fn)}
          mark={(person, on) => mark(selected.id, date, person, on)}
          clearDay={() => clearDay(selected.id, date)}
          onStartKiosk={() => onStartKiosk(selected.id)}
        />
      )}
    </div>
  )
}

// One-time, optional request for the manager's email (for managers set up before it existed).
function EmailPrompt({ onSave, onSkip }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  const save = (e) => {
    e.preventDefault()
    if (!isEmail(email)) return setError('כתובת האימייל אינה תקינה')
    onSave(email.trim())
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>האימייל שלכם (רשות)</h2>
      <p className="muted small-text">האימייל משמש רק כדי שהמפתח יוכל לחזור אליכם בדיווחי תקלות.</p>
      <input type="email" dir="ltr" placeholder="אימייל" value={email}
        onChange={(e) => { setEmail(e.target.value); setError('') }} />
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="primary">שמירה</button>
        <button type="button" className="ghost" onClick={onSkip}>דילוג</button>
      </div>
    </form>
  )
}

// Sends an issue report to the developer through the Apps Script endpoint.
function IssueReport({ managerEmail, onSetManagerEmail, onClose }) {
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [email, setEmail] = useState(managerEmail)
  const [editingEmail, setEditingEmail] = useState(!managerEmail)
  const [status, setStatus] = useState('idle') // idle | sending | sent
  const [error, setError] = useState('')

  const send = async (e) => {
    e.preventDefault()
    if (!title.trim() || !details.trim()) return setError('יש למלא כותרת ותיאור')
    if (!isEmail(email)) return setError('יש להזין כתובת אימייל תקינה כדי שנוכל לחזור אליכם')
    if (!ISSUE_ENDPOINT) return setError('שליחת דיווחים עדיין לא הוגדרה באפליקציה')
    if (email.trim() !== managerEmail) onSetManagerEmail(email.trim())
    setError('')
    setStatus('sending')
    try {
      // A plain-text body keeps this a "simple" request, which Apps Script accepts cross-origin.
      const res = await fetch(ISSUE_ENDPOINT, {
        method: 'POST',
        body: JSON.stringify({
          app: APP_NAME, title: title.trim(), details: details.trim(), email: email.trim(),
          sentAt: new Date().toISOString(), device: navigator.userAgent,
        }),
      })
      const out = await res.json()
      if (!out.ok) throw new Error(out.error)
      setStatus('sent')
      setTitle('')
      setDetails('')
      setEditingEmail(false)
    } catch {
      setStatus('idle')
      setError('השליחה נכשלה. בדקו את החיבור לאינטרנט ונסו שוב.')
    }
  }

  return (
    <form className="card" onSubmit={send}>
      <div className="row spread">
        <h2>דיווח על תקלה למפתח</h2>
        <button type="button" className="ghost small" onClick={onClose}>סגירה</button>
      </div>
      <input placeholder="כותרת התקלה *" value={title} autoFocus
        onChange={(e) => { setTitle(e.target.value); setStatus('idle') }} />
      <textarea placeholder="תארו את התקלה: מה עשיתם, מה קרה ומה ציפיתם שיקרה *" rows={5} value={details}
        onChange={(e) => { setDetails(e.target.value); setStatus('idle') }} />
      {editingEmail ? (
        <input type="email" dir="ltr" placeholder="האימייל שלך *" value={email}
          onChange={(e) => setEmail(e.target.value)} />
      ) : (
        <p className="muted small-text">
          תשובה תישלח אל <span dir="ltr">{email}</span>{' '}
          <button type="button" className="ghost small" onClick={() => setEditingEmail(true)}>שינוי</button>
        </p>
      )}
      {error && <p className="error">{error}</p>}
      {status === 'sent' && <p className="small-text ok">הדיווח נשלח. תודה!</p>}
      <div className="row">
        <button className="primary" disabled={status === 'sending'}>
          {status === 'sending' ? 'שולח…' : 'שליחה'}
        </button>
      </div>
    </form>
  )
}

const emptyForm = { name: '', email: '', phone: '' }

function GroupView({ group, attendance, date, today, setDate, setPeople, mark, clearDay, onStartKiosk }) {
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(emptyForm)
  const [editError, setEditError] = useState('')
  const [filter, setFilter] = useState('all')
  const [openDate, setOpenDate] = useState(null) // history entry that is expanded
  const [error, setError] = useState('')
  const nameRef = useRef(null)

  const people = group.people
  const day = attendance[date] || {}
  const isToday = date === today

  // People who were marked on this date but have since been removed from the group.
  const removed = Object.entries(day)
    .filter(([id]) => !people.some((p) => p.id === id))
    .map(([id, rec]) => ({ id, name: rec.name, email: '', phone: '', removed: true }))

  const all = [...people, ...removed]
  const presentCount = all.filter((p) => day[p.id]).length

  // Returns an error message, or null and the cleaned entry.
  const validate = (f, selfId) => {
    const name = (f.name || '').trim()
    if (!name) return ['יש להזין שם']
    if (people.some((p) => normalize(p.name) === normalize(name) && p.id !== selfId))
      return ['אדם בשם הזה כבר נמצא בקבוצה']
    return [null, { name, email: (f.email || '').trim(), phone: (f.phone || '').trim() }]
  }

  const save = (e) => {
    e.preventDefault()
    const [err, entry] = validate(form, null)
    if (err) return setError(err)
    setPeople((ps) => [...ps, { id: newId(), ...entry }])
    setForm(emptyForm)
    setError('')
    nameRef.current?.focus()
  }

  const edit = (p) => {
    setEditingId(p.id)
    setEditForm({ name: p.name || '', email: p.email || '', phone: p.phone || '' })
    setEditError('')
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditError('')
  }

  const saveEdit = (e) => {
    e.preventDefault()
    const [err, entry] = validate(editForm, editingId)
    if (err) return setEditError(err)
    setPeople((ps) => ps.map((p) => (p.id === editingId ? { ...p, ...entry } : p)))
    cancelEdit()
  }

  const remove = (p) => {
    if (window.confirm(`להסיר את ${p.name} מהקבוצה? הנוכחות שכבר נרשמה תישמר בהיסטוריה.`))
      setPeople((ps) => ps.filter((x) => x.id !== p.id))
  }

  const resetDay = () => {
    if (window.confirm(`לנקות את כל הסימונים של ${formatDate(date)}?`)) clearDay()
  }

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = [['קבוצה', 'תאריך', 'שם', 'אימייל', 'טלפון', 'נכח/ה', 'שעת רישום']]
    all.forEach((p) => {
      const rec = day[p.id]
      rows.push([groupLabel(group), date, p.name, p.email, p.phone, rec ? 'כן' : 'לא', rec ? formatTime(rec.at) : ''])
    })
    const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\n')
    const filename = `attendance-${group.time.replace(':', '') || 'group'}-${date}.csv`
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    // On phones (iPhone home-screen app especially) a share sheet works better than a download.
    const file = new File([blob], filename, { type: 'text/csv' })
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: filename }).catch(() => {})
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const shown = all
    .filter((p) => (filter === 'present' ? day[p.id] : filter === 'absent' ? !day[p.id] : true))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'))

  // Every date with marks, today included, newest first.
  const sessionDates = Object.keys(attendance)
    .filter((k) => Object.keys(attendance[k] || {}).length)
    .sort()
    .reverse()
  const weekly = hasDay(group)
  const latest = latestSession(group)
  const step = weekly ? 7 : 1
  const meetsToday = !weekly || group.day === new Date().getDay()
  const offSchedule = weekly && weekdayOf(date) !== group.day

  return (
    <>
      <button className="primary big" onClick={onStartKiosk}>
        התחלת רישום ל{groupLabel(group)} — העבירו את הטלפון למשתתפים
      </button>
      {!meetsToday && (
        <p className="history-note small-text">
          הקבוצה נפגשת בימי {DAYS[group.day]}. אם תתחילו רישום עכשיו, הנוכחות תישמר לתאריך של היום.
        </p>
      )}

      <form className="card" onSubmit={save}>
        <h2>{`הוספת משתתף ל${group.name}`}</h2>
        <input ref={nameRef} placeholder="שם מלא *" value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input type="email" dir="ltr" placeholder="אימייל" value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input type="tel" dir="ltr" placeholder="מספר טלפון" value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="primary">הוספה</button>
        </div>
      </form>

      <section className="card">
        <div className="row spread">
          <h2>{groupLabel(group)}</h2>
          <span className="badge">{presentCount} / {all.length} נכחו</span>
        </div>

        <div className="row date-row">
          <button className="ghost small" onClick={() => setDate(shiftDate(date, -step))}>
            {weekly ? 'שבוע קודם' : 'יום קודם'}
          </button>
          <input type="date" dir="ltr" value={date} max={today}
            onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button className="ghost small" onClick={() => setDate(shiftDate(date, step))}
            disabled={shiftDate(date, step) > today}>
            {weekly ? 'שבוע הבא' : 'יום הבא'}
          </button>
        </div>
        {date !== latest && (
          <button className="ghost small" onClick={() => setDate(latest)}>
            {weekly ? 'חזרה למפגש האחרון' : 'חזרה להיום'}
          </button>
        )}
        <p className={date === latest ? 'muted small-text' : 'history-note small-text'}>
          {isToday ? `היום, ${formatDate(date)}`
            : date === latest ? `המפגש האחרון: ${formatDate(date)}`
            : `צפייה בנוכחות מ${formatDate(date)}`}
        </p>
        {offSchedule && <p className="muted small-text">הקבוצה לא נפגשת ביום הזה בדרך כלל.</p>}

        <div className="tabs">
          {[['all', 'כולם'], ['present', 'נכחו'], ['absent', 'לא נכחו']].map(([k, label]) => (
            <button key={k} className={filter === k ? 'tab active' : 'tab'} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>

        {shown.length === 0 && <p className="muted">אין כאן אף אחד.</p>}
        <ul className="list">
          {shown.map((p) => {
            const rec = day[p.id]
            const sameDay = rec && dateKey(new Date(rec.at)) === date
            if (p.id === editingId)
              return (
                <li key={p.id} className="person editing">
                  <form className="edit-form" onSubmit={saveEdit}>
                    <input placeholder="שם מלא *" value={editForm.name} autoFocus
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
                    <input type="email" dir="ltr" placeholder="אימייל" value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                    <input type="tel" dir="ltr" placeholder="מספר טלפון" value={editForm.phone}
                      onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                    {editError && <p className="error">{editError}</p>}
                    <div className="row">
                      <button className="primary small">שמירה</button>
                      <button type="button" className="ghost small" onClick={cancelEdit}>ביטול</button>
                    </div>
                  </form>
                </li>
              )
            return (
              <li key={p.id} className={rec ? 'person present' : 'person'}>
                <button className="check" onClick={() => mark(p, !rec)} title="סימון / ביטול סימון"
                  disabled={p.removed && !rec}>
                  {rec ? '✓' : ''}
                </button>
                <div className="info">
                  <strong>{p.name}</strong>
                  {p.removed ? (
                    <span className="muted small-text">הוסר/ה מהקבוצה</span>
                  ) : (
                    <span className="muted small-text" dir="auto">
                      {[p.email, p.phone].filter(Boolean).join(' · ') || '—'}
                    </span>
                  )}
                  {rec && (
                    <span className="small-text ok">{sameDay ? `נרשם/ה ב-${formatTime(rec.at)}` : 'סומן/ה ידנית'}</span>
                  )}
                </div>
                {!p.removed && (
                  <div className="actions">
                    <button className="ghost small" onClick={() => edit(p)}>עריכה</button>
                    <button className="ghost small danger" onClick={() => remove(p)}>✕</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        {all.length > 0 && (
          <div className="row">
            <button className="ghost" onClick={exportCsv}>ייצוא CSV</button>
            {presentCount > 0 && <button className="ghost danger" onClick={resetDay}>ניקוי הסימונים בתאריך זה</button>}
          </div>
        )}
      </section>

      <section className="card">
        <h2>היסטוריית נוכחות</h2>
        {sessionDates.length === 0 ? (
          <p className="muted">עדיין לא נרשמה נוכחות לקבוצה הזו.</p>
        ) : (
          <ul className="history">
            {sessionDates.map((k) => {
              const open = k === openDate
              const attendees = Object.values(attendance[k]).sort((a, b) => a.at.localeCompare(b.at))
              return (
                <li key={k}>
                  <button className={open ? 'history-item active' : 'history-item'} aria-expanded={open}
                    onClick={() => setOpenDate(open ? null : k)}>
                    <span>{open ? '▾' : '◂'} {k === today ? `היום, ${formatDate(k)}` : formatDate(k)}</span>
                    <span className="badge">{attendees.length} נכחו</span>
                  </button>
                  {open && (
                    <div className="history-detail">
                      <ol className="attendees">
                        {attendees.map((rec, i) => {
                          const sameDay = dateKey(new Date(rec.at)) === k
                          return (
                            <li key={i}>
                              <span>{rec.name}</span>
                              <span className="muted small-text" dir="auto">
                                {sameDay ? formatTime(rec.at)
                                  : `סומן/ה ידנית · ${new Date(rec.at).toLocaleDateString('he-IL')} ${formatTime(rec.at)}`}
                              </span>
                            </li>
                          )
                        })}
                      </ol>
                      {k !== date && (
                        <button className="ghost small" onClick={() => setDate(k)}>עריכת הנוכחות בתאריך זה</button>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}

/* ---------------- Kiosk (user-facing) ---------------- */

function Kiosk({ group, attendance, onSign, onAddAndSign, onAdmin }) {
  const [name, setName] = useState('')
  const [msg, setMsg] = useState(null) // { type: 'ok' | 'warn' | 'error', text }
  const inputRef = useRef(null)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const flash = (m) => {
    setMsg(m)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setMsg(null)
      inputRef.current?.focus()
    }, 3000)
  }

  const submit = (e) => {
    e.preventDefault()
    const typed = normalize(name)
    if (!typed) return
    const match = group.people.find((p) => normalize(p.name) === typed)
    const todayMarks = attendance[dateKey()] || {}
    if (!match) {
      // Unknown name: add them to the group and mark them present.
      const person = onAddAndSign(name.trim().replace(/\s+/g, ' '))
      flash({ type: 'ok', text: `תודה, ${person.name}! נוספת לקבוצה ונרשמת בהצלחה.` })
      setName('')
    } else if (todayMarks[match.id]) {
      flash({ type: 'warn', text: `${match.name}, כבר נרשמת.` })
      setName('')
    } else {
      onSign(match)
      flash({ type: 'ok', text: `תודה, ${match.name}! נרשמת בהצלחה.` })
      setName('')
    }
    inputRef.current?.blur() // hide the keyboard so the message is visible
  }

  return (
    <div className="kiosk">
      <button className="admin-link" onClick={onAdmin}>🔒 מנהל</button>
      <form className="kiosk-form" onSubmit={submit}>
        <h1>רישום נוכחות</h1>
        <p className="kiosk-group">{groupLabel(group)}</p>
        <p className="muted">כתבו את שמכם המלא ולחצו על הרשמה</p>
        <input ref={inputRef} className="kiosk-input" placeholder="השם המלא שלך" value={name}
          onChange={(e) => setName(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus />
        <button className="primary big" disabled={!name.trim()}>הרשמה</button>
        {msg && <div className={`message ${msg.type}`}>{msg.text}</div>}
      </form>
    </div>
  )
}
