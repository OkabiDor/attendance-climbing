/**
 * Google Apps Script that receives issue reports from the attendance app
 * and emails them from your Gmail account to yourself.
 *
 * Deploy: script.google.com -> New project -> paste this file -> Deploy ->
 * New deployment -> type "Web app", Execute as "Me", Who has access "Anyone".
 * Put the resulting /exec URL into ISSUE_ENDPOINT in src/App.jsx.
 *
 * Update after changing this file: paste it in, save, then Deploy -> Manage deployments ->
 * Edit (pencil) -> Version "New version" -> Deploy. This keeps the same /exec URL;
 * "New deployment" would create a new URL that the app doesn't know.
 *
 * Reports go to the Google account that owns the deployment, so no address
 * is stored in the app or in this file.
 */
// The app allows one report per device every 24 hours, but that can be bypassed by
// calling this URL directly, so the script also caps the total emails per day.
const DAILY_LIMIT = 10

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents)
    const clip = (v, n) => String(v || '').trim().slice(0, n)
    const app = clip(data.app, 60) || 'Attendance app'
    const title = clip(data.title, 200)
    const details = clip(data.details, 5000)
    if (!title || !details) return reply({ ok: false, error: 'missing title or details' })

    if (!takeDailySlot()) return reply({ ok: false, error: 'daily limit' })

    // Sender name is the app's name; subject is the issue title; body is the description.
    try {
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(), title, details, { name: app })
    } catch (err) {
      returnDailySlot() // a failed send shouldn't use up one of the day's reports
      throw err
    }
    return reply({ ok: true })
  } catch (err) {
    return reply({ ok: false, error: String(err) })
  }
}

// Reserves one of today's reports (script time zone); returns false once DAILY_LIMIT is reached.
// The slot is reserved before sending so that simultaneous requests can't exceed the limit.
function takeDailySlot() {
  return withTodayCount((count) => (count >= DAILY_LIMIT ? null : count + 1))
}

// Gives back a slot reserved by takeDailySlot when the email could not be sent.
function returnDailySlot() {
  withTodayCount((count) => Math.max(0, count - 1))
}

// Runs change(count) on today's count under a lock and stores the result; null means no change.
function withTodayCount(change) {
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const props = PropertiesService.getScriptProperties()
    const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
    const count = props.getProperty('day') === today ? Number(props.getProperty('count')) : 0
    const next = change(count)
    if (next === null) return false
    props.setProperties({ day: today, count: String(next) })
    return true
  } finally {
    lock.releaseLock()
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}
