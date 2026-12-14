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
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents)
    const clip = (v, n) => String(v || '').trim().slice(0, n)
    const app = clip(data.app, 60) || 'Attendance app'
    const title = clip(data.title, 200)
    const details = clip(data.details, 5000)
    const email = clip(data.email, 200)
    if (!title || !details) return reply({ ok: false, error: 'missing title or details' })

    const body = [
      'כותרת התקלה: ' + title,
      '',
      details,
      '',
      '---',
      'אימייל המנהל: ' + (email || '(לא צוין)'),
      'נשלח: ' + clip(data.sentAt, 40),
      'מכשיר: ' + clip(data.device, 300),
    ].join('\n')

    const options = { name: app }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) options.replyTo = email
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), app, body, options)
    return reply({ ok: true })
  } catch (err) {
    return reply({ ok: false, error: String(err) })
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}
