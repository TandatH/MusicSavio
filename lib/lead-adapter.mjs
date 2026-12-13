import { validateTrialLeadInput } from './validation.mjs';
import { asAsyncDb } from './db-adapter.mjs';

export async function dispatchLeadWebhook(lead) {
  const webhookUrl = process.env.LEAD_WEBHOOK_URL;
  if (!webhookUrl) return { forwarded: false, channel: 'db_only' };
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        divisionId: lead.division_id,
        courseName: lead.course_name,
        ageNote: lead.age_note,
        note: lead.note,
        source: lead.source,
        createdAt: lead.created_at,
      }),
    });
    return { forwarded: res.ok, channel: 'webhook', status: res.status };
  } catch (err) {
    return { forwarded: false, channel: 'webhook_error', error: err.message };
  }
}

export async function createTrialLead(dbHandle, payload) {
  const db = asAsyncDb(dbHandle);
  const check = validateTrialLeadInput(payload);
  if (!check.ok) {
    return { ok: false, honeypotTriggered: check.honeypotTriggered, errors: check.errors, lead: null };
  }

  const data = check.data;
  let resolvedCourseId = null;
  let resolvedCourseName = '';

  if (data.courseId) {
    const course = await db.get('SELECT id, name, department FROM courses WHERE id = ?', Number(data.courseId));
    if (course) {
      resolvedCourseId = course.id;
      resolvedCourseName = course.name;
    }
  }
  if (!resolvedCourseName && payload.courseName) {
    resolvedCourseName = String(payload.courseName).trim().slice(0, 120);
  }

  const info = await db.run(
    `INSERT INTO leads (name, phone, email, division_id, department, course_id, course_name, age_note, note, consent, source, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Mới đăng ký')`,
    data.name,
    data.phone,
    data.email,
    data.divisionId,
    data.department,
    resolvedCourseId,
    resolvedCourseName,
    data.ageNote,
    data.note,
    data.consent ? 1 : 0,
    data.source
  );

  const lead = await db.get('SELECT * FROM leads WHERE id = ?', info.lastInsertRowid);
  const delivery = await dispatchLeadWebhook(lead);
  return { ok: true, honeypotTriggered: false, errors: {}, lead, delivery };
}
