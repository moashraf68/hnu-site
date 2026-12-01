const { getDb } = require('./db')
const { setCommonHeaders, verifyRequester, sendJson } = require('./helpers')

// In-memory cache for admin suggestions tab
let cachedSugs = null
let lastSugsCacheTime = 0
const SUGS_CACHE_TTL = 30000 // 30 seconds

module.exports = async function handler(req, res) {
  setCommonHeaders(res, 'GET,OPTIONS,POST,PATCH,DELETE', 'private, no-store, no-cache, must-revalidate')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const sql = getDb()

  try {
    // 1. GET: List all suggestions (Admin / Super Admin only)
    if (req.method === 'GET') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' })
      }
      if (!auth.isAdmin) {
        return sendJson(res, 403, { success: false, error: 'غير مصرح: عرض المقترحات مقتصر على الإدارة.' })
      }

      const now = Date.now()
      const forceFresh = req.query.fresh === '1' || req.query.t
      if (!forceFresh && cachedSugs && (now - lastSugsCacheTime < SUGS_CACHE_TTL)) {
        return sendJson(res, 200, cachedSugs)
      }

      const result = await sql`
        SELECT id, name, email, activity_name, audience, description, is_reviewed, created_at
        FROM suggestions
        ORDER BY created_at DESC
      `

      const sugs = result.rows.map(r => ({
        id: r.id,
        name: r.name,
        email: r.email || '',
        act: r.activity_name,
        aud: r.audience || '',
        msg: r.description,
        done: r.is_reviewed,
        date: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : '2026-10-19'
      }))

      cachedSugs = { success: true, suggestions: sugs }
      lastSugsCacheTime = Date.now()
      return sendJson(res, 200, cachedSugs)
    }

    // 2. POST: Submit a new suggestion (Public visitor form)
    if (req.method === 'POST') {
      cachedSugs = null
      lastSugsCacheTime = 0
      const { name, email, activity, audience, message } = req.body || {}

      const cleanName = String(name || '').trim().slice(0, 120)
      const cleanEmail = String(email || '').trim().slice(0, 160)
      const cleanActivity = String(activity || '').trim().slice(0, 200)
      const cleanAudience = String(audience || '').trim().slice(0, 200)
      const cleanMessage = String(message || '').trim().slice(0, 3000)

      if (!cleanName || !cleanActivity || !cleanMessage) {
        return sendJson(res, 400, { success: false, error: 'الاسم واسم الفعالية والرسالة مطلوبة.' })
      }

      await sql`
        INSERT INTO suggestions (id, name, email, activity_name, audience, description, is_reviewed, created_at)
        VALUES (gen_random_uuid(), ${cleanName}, ${cleanEmail || null}, ${cleanActivity}, ${cleanAudience || null}, ${cleanMessage}, false, NOW())
      `

      return sendJson(res, 200, { success: true, message: 'تم إرسال فكرتك بنجاح شكراً لمشاركتك!' })
    }

    // 3. PATCH: Toggle review status (Admin / Super Admin only)
    if (req.method === 'PATCH') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح.' })
      }
      if (!auth.isAdmin) {
        return sendJson(res, 403, { success: false, error: 'غير مصرح: هذا الإجراء للمسؤولين فقط.' })
      }

      cachedSugs = null
      lastSugsCacheTime = 0
      const { id } = req.body || {}
      if (!id) {
        return sendJson(res, 400, { success: false, error: 'معرف الاقتراح مطلوب.' })
      }

      await sql`
        UPDATE suggestions
        SET is_reviewed = NOT is_reviewed
        WHERE id = ${id}
      `

      return sendJson(res, 200, { success: true })
    }

    // 4. DELETE: Delete suggestion (Admin / Super Admin only)
    if (req.method === 'DELETE') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح.' })
      }
      if (!auth.isAdmin) {
        return sendJson(res, 403, { success: false, error: 'غير مصرح: هذا الإجراء للمسؤولين فقط.' })
      }

      cachedSugs = null
      lastSugsCacheTime = 0
      const body = req.body || {}
      const targetId = body.id || req.query.id

      if (!targetId) {
        return sendJson(res, 400, { success: false, error: 'معرف الاقتراح مطلوب للحذف.' })
      }

      await sql`
        DELETE FROM suggestions
        WHERE id = ${targetId}
      `

      return sendJson(res, 200, { success: true, message: 'تم مسح المقترح بنجاح من قاعدة البيانات.' })
    }

    return sendJson(res, 405, { success: false, error: 'طريقة غير مدعومة.' })
  } catch (err) {
    console.error('Suggestions API error:', err)
    return sendJson(res, 500, { success: false, error: err.message || 'خطأ في الخادم.' })
  }
}
