/**
 * Google Apps Script that receives issue reports from the attendance app
 * and emails them from your Gmail account to yourself.
 *
 * Deploy: script.google.com -> New project -> paste this file -> Deploy ->
 * New deployment -> type "Web app", Execute as "Me", Who has access "Anyone".
 * Put the resulting /exec URL into ISSUE_ENDPOINT in src/App.jsx.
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
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), title, details, { name: app })
    return reply({ ok: true })
  } catch (err) {
    return reply({ ok: false, error: String(err) })
  }
}

// Counts today's reports (script time zone); returns false once DAILY_LIMIT is reached.
function takeDailySlot() {
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const props = PropertiesService.getScriptProperties()
    const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
    const count = props.getProperty('day') === today ? Number(props.getProperty('count')) : 0
    if (count >= DAILY_LIMIT) return false
    props.setProperties({ day: today, count: String(count + 1) })
    return true
  } finally {
    lock.releaseLock()
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}
