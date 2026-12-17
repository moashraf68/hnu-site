const crypto = require('crypto')
const bcrypt = require('bcryptjs')
const { getDb } = require('./db')
const {
  setCommonHeaders,
  getSuperAdminNid,
  normalizeArabicDigits,
  extractBearerToken,
  createUserSession,
  deleteUserSession,
  sendJson
} = require('./helpers')

module.exports = async function handler(req, res) {
  setCommonHeaders(res, 'GET,OPTIONS,POST')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const action = req.query.action || (req.body && req.body.action) || 'login'
  const sql = getDb()

  try {
    // -------------------------------------------------------------
    // 0. ACTION: LOGOUT
    // -------------------------------------------------------------
    if (action === 'logout') {
      const token = extractBearerToken(req)
      await deleteUserSession(sql, token)
      return sendJson(res, 200, { success: true })
    }

    // -------------------------------------------------------------
    // 0b. ACTION: ME (Verify session and return fresh user object)
    // -------------------------------------------------------------
    if (action === 'me' && req.method === 'GET') {
      const { verifyRequester } = require('./helpers')
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated || !auth.user) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح.' })
      }
      const superNid = getSuperAdminNid()
      const meRes = await sql`
        SELECT id, national_id, full_name, email, phone, college, academic_year, committee_id, role, status, profile_photo, created_at
        FROM users
        WHERE id = ${auth.user.id}
        LIMIT 1
      `
      if (meRes.rows.length === 0) {
        return sendJson(res, 401, { success: false, error: 'المستخدم غير موجود.' })
      }
      const r = meRes.rows[0]
      const isSuperAdmin = (r.role === 'SUPER_ADMIN' || (Boolean(superNid) && normalizeArabicDigits(r.national_id) === superNid))
      return sendJson(res, 200, {
        success: true,
        user: {
          id: r.id,
          nid: r.national_id,
          name: r.full_name,
          email: r.email,
          phone: r.phone,
          college: r.college,
          year: r.academic_year,
          com: r.committee_id,
          role: isSuperAdmin ? 'SUPER_ADMIN' : (r.role === 'ADMIN' ? 'ADMIN' : 'STUDENT'),
          isSuperAdmin,
          status: r.status === 'ACTIVE' ? 'نشط' : 'غير نشط',
          photo: r.profile_photo || '/assets/images/logo-nobg.png?v=3',
          title: isSuperAdmin ? 'المشرف العام (Super Admin)' : (r.role === 'ADMIN' ? 'أدمن' : 'عضو بالأسرة'),
          createdAt: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : '2026-01-01'
        }
      })
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { success: false, error: 'طريقة الطلب غير مدعومة.' })
    }

    // -------------------------------------------------------------
    // 1. ACTION: LOGIN
    // -------------------------------------------------------------
    if (action === 'login') {
      const { nid, pw } = req.body || {}
      if (!nid || !pw) {
        return sendJson(res, 400, { success: false, error: 'الرقم القومي وكلمة المرور مطلوبان.' })
      }

      const cleanNid = normalizeArabicDigits(nid)
      const superNid = getSuperAdminNid()

      let result = await sql`
        SELECT id, national_id, password_hash, full_name, email, phone, college, academic_year, committee_id, role, status, profile_photo
        FROM users
        WHERE national_id = ${cleanNid}
           OR phone = ${cleanNid}
           OR LOWER(email) = LOWER(${cleanNid})
        LIMIT 1
      `

      // Auto-provision Super Admin ONLY if both SUPER_ADMIN_NID and SUPER_ADMIN_PASSWORD env vars are explicitly set
      if (result.rows.length === 0 && superNid && cleanNid === superNid && process.env.SUPER_ADMIN_PASSWORD) {
        const envHash = await bcrypt.hash(process.env.SUPER_ADMIN_PASSWORD, 10)
        const newId = crypto.randomUUID()
        await sql`
          INSERT INTO users (id, national_id, password_hash, full_name, email, phone, college, academic_year, committee_id, role, status)
          VALUES (${newId}, ${superNid}, ${envHash}, 'المشرف العام', 'admin@foregypt-hnu.org', '01000000000', 'ADMIN', 'ADMIN', 'OC', 'SUPER_ADMIN', 'ACTIVE')
        `
        result = await sql`
          SELECT id, national_id, password_hash, full_name, email, phone, college, academic_year, committee_id, role, status, profile_photo
          FROM users
          WHERE id = ${newId}
          LIMIT 1
        `
      }

      if (result.rows.length === 0) {
        return sendJson(res, 401, { success: false, error: 'الرقم القومي أو كلمة المرور غير صحيحة.' })
      }

      const row = result.rows[0]

      let isMatch = false
      if (row.password_hash && row.password_hash.startsWith('$2')) {
        isMatch = await bcrypt.compare(String(pw), row.password_hash)
      } else if (row.password_hash) {
        isMatch = (row.password_hash === String(pw))
        if (isMatch) {
          // Upgrade legacy plaintext/non-bcrypt hash transparently
          const upgraded = await bcrypt.hash(String(pw), 10)
          sql`UPDATE users SET password_hash = ${upgraded}, updated_at = NOW() WHERE id = ${row.id}`.catch(() => {})
        }
      }

      if (!isMatch) {
        return sendJson(res, 401, { success: false, error: 'الرقم القومي أو كلمة المرور غير صحيحة.' })
      }

      if (row.status && row.status !== 'ACTIVE') {
        return sendJson(res, 403, { success: false, error: 'الحساب غير نشط حالياً. يرجى مراجعة إدارة الأسرة.' })
      }

      const isSuperAdmin = (row.role === 'SUPER_ADMIN' || (Boolean(superNid) && normalizeArabicDigits(row.national_id) === superNid))
      if (isSuperAdmin && row.role !== 'SUPER_ADMIN') {
        sql`UPDATE users SET role = 'SUPER_ADMIN', updated_at = NOW() WHERE id = ${row.id}`.catch(() => {})
        row.role = 'SUPER_ADMIN'
      }

      // Fetch latest evaluation if any
      let evalScore = null
      let evalNotes = ''
      let evaluated = false
      try {
        const evRes = await sql`
          SELECT score, notes FROM evaluations
          WHERE student_id = ${row.id}
          ORDER BY created_at DESC
          LIMIT 1
        `
        if (evRes.rows.length > 0) {
          evalScore = Number(evRes.rows[0].score)
          evalNotes = evRes.rows[0].notes || ''
          evaluated = true
        }
      } catch (_) {}

      const token = await createUserSession(sql, row.id)

      const userObj = {
        id: row.id,
        nid: row.national_id,
        name: row.full_name,
        email: row.email,
        phone: row.phone,
        college: row.college,
        year: row.academic_year,
        com: row.committee_id,
        role: isSuperAdmin ? 'SUPER_ADMIN' : (row.role === 'ADMIN' ? 'ADMIN' : 'STUDENT'),
        isSuperAdmin,
        status: row.status === 'ACTIVE' ? 'نشط' : 'غير نشط',
        photo: row.profile_photo || '/assets/images/logo-nobg.png?v=3',
        title: isSuperAdmin ? 'المشرف العام (Super Admin)' : (row.role === 'ADMIN' ? 'أدمن' : 'عضو بالأسرة'),
        score: evalScore,
        notes: evalNotes,
        evaluated
      }

      return sendJson(res, 200, { success: true, token, user: userObj })
    }

    // -------------------------------------------------------------
    // 2. ACTION: REGISTER (New Member Sign-Up)
    // -------------------------------------------------------------
    if (action === 'register') {
      const { fullName, nid, pw, phone, email, college, year, com, photo } = req.body || {}
      if (!fullName || !nid || !pw || !college || !year) {
        return sendJson(res, 400, { success: false, error: 'يرجى استيفاء جميع الحقول الإلزامية.' })
      }

      const cleanNid = normalizeArabicDigits(nid)
      if (!/^[0-9]{14}$/.test(cleanNid)) {
        return sendJson(res, 400, { success: false, error: 'الرقم القومي يجب أن يتكون من 14 رقماً بالضبط.' })
      }
      if (String(pw).length < 6) {
        return sendJson(res, 400, { success: false, error: 'كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.' })
      }

      const existing = await sql`
        SELECT id FROM users WHERE national_id = ${cleanNid} LIMIT 1
      `
      if (existing.rows.length > 0) {
        return sendJson(res, 409, { success: false, error: 'الرقم القومي مسجل بالفعل في النظام.' })
      }

      const salt = await bcrypt.genSalt(10)
      const hash = await bcrypt.hash(String(pw), salt)
      const photoUrl = photo && (photo.startsWith('data:image/') || photo.startsWith('http') || photo.startsWith('/'))
        ? photo
        : '/assets/images/logo-nobg.png?v=3'

      const insertResult = await sql`
        INSERT INTO users (
          id, national_id, password_hash, full_name, email, phone,
          college, academic_year, committee_id, role, status, profile_photo, created_at, updated_at
        ) VALUES (
          gen_random_uuid(),
          ${cleanNid},
          ${hash},
          ${String(fullName).trim()},
          ${email ? String(email).trim() : null},
          ${phone ? normalizeArabicDigits(phone) : null},
          ${String(college).trim()},
          ${String(year).trim()},
          ${com ? String(com).trim() : null},
          'STUDENT',
          'ACTIVE',
          ${photoUrl},
          NOW(),
          NOW()
        )
        RETURNING id, national_id, full_name, email, phone, college, academic_year, committee_id, role, status, profile_photo, created_at
      `

      const row = insertResult.rows[0]
      const token = await createUserSession(sql, row.id)

      const userObj = {
        id: row.id,
        nid: row.national_id,
        name: row.full_name,
        email: row.email,
        phone: row.phone,
        college: row.college,
        year: row.academic_year,
        com: row.committee_id,
        role: 'STUDENT',
        isSuperAdmin: false,
        status: 'نشط',
        photo: row.profile_photo,
        title: 'عضو بالأسرة',
        score: null,
        notes: '',
        evaluated: false,
        createdAt: row.created_at ? new Date(row.created_at).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)
      }

      return sendJson(res, 200, { success: true, token, user: userObj })
    }

    return sendJson(res, 400, { success: false, error: 'إجراء غير مدعوم.' })
  } catch (err) {
    console.error('Auth API error:', err)
    return sendJson(res, 500, { success: false, error: err.message || 'خطأ في الخادم.' })
  }
}
