const bcrypt = require('bcryptjs')
const { getDb } = require('./db')
const {
  setCommonHeaders,
  getSuperAdminNid,
  normalizeArabicDigits,
  verifyRequester,
  deleteAllUserSessions,
  sendJson
} = require('./helpers')

// Short-lived in-memory cache for admin directory (never cached at CDN edge)
let cachedStudentsData = null
let lastStudentsFetchTime = 0
const STUDENTS_CACHE_TTL = 20000 // 20 seconds

function formatStudentRow(r, superNid) {
  const isSuper = (r.role === 'SUPER_ADMIN' || (Boolean(superNid) && r.national_id === superNid))
  const hasEval = r.raw_score !== null && r.raw_score !== undefined
  return {
    id: r.id,
    nid: r.national_id,
    name: r.full_name,
    email: r.email,
    phone: r.phone,
    college: r.college,
    year: r.academic_year,
    com: r.committee_id,
    role: isSuper ? 'SUPER_ADMIN' : (r.role === 'ADMIN' ? 'ADMIN' : 'STUDENT'),
    isSuperAdmin: isSuper,
    status: r.status === 'ACTIVE' ? 'نشط' : 'غير نشط',
    photo: r.profile_photo || '/assets/images/logo-nobg.png',
    title: isSuper ? 'المشرف العام (Super Admin)' : (r.role === 'ADMIN' ? 'أدمن' : 'عضو بالأسرة'),
    score: hasEval ? Number(r.raw_score) : null,
    notes: r.notes || '',
    evaluated: hasEval,
    createdAt: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : '2026-01-01'
  }
}

async function ensureEvaluationsTable(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS evaluations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id UUID NOT NULL,
      score NUMERIC(5, 2) NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `
  try {
    await sql`ALTER TABLE evaluations ALTER COLUMN score TYPE NUMERIC(5, 2)`
  } catch (_) {}
}

module.exports = async function handler(req, res) {
  setCommonHeaders(res, 'GET,OPTIONS,PATCH,DELETE,POST,PUT', 'private, no-store, no-cache, must-revalidate')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const sql = getDb()

  try {
    // -------------------------------------------------------------
    // 1. GET: Fetch directory (Admins) or self profile (Students)
    // -------------------------------------------------------------
    if (req.method === 'GET') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated || !auth.user) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' })
      }

      const superNid = getSuperAdminNid()

      // Normal student only ever receives their own profile row
      if (!auth.isAdmin || req.query.self === '1') {
        const selfRes = await sql`
          SELECT u.id, u.national_id, u.full_name, u.email, u.phone, u.college, u.academic_year,
                 u.committee_id, u.role, u.status, u.profile_photo, u.created_at,
                 (SELECT score FROM evaluations WHERE student_id = u.id ORDER BY created_at DESC LIMIT 1) as raw_score,
                 (SELECT notes FROM evaluations WHERE student_id = u.id ORDER BY created_at DESC LIMIT 1) as notes
          FROM users u
          WHERE u.id = ${auth.user.id}
          LIMIT 1
        `
        const selfList = selfRes.rows.map(r => formatStudentRow(r, superNid))
        return sendJson(res, 200, { success: true, selfOnly: true, students: selfList })
      }

      // Admin / Super Admin full directory
      const now = Date.now()
      const forceFresh = req.query.fresh === '1' || req.query.t
      if (!forceFresh && cachedStudentsData && (now - lastStudentsFetchTime < STUDENTS_CACHE_TTL)) {
        return sendJson(res, 200, cachedStudentsData)
      }

      const result = await sql`
        SELECT u.id, u.national_id, u.full_name, u.email, u.phone, u.college, u.academic_year,
               u.committee_id, u.role, u.status, u.profile_photo, u.created_at,
               (SELECT score FROM evaluations WHERE student_id = u.id ORDER BY created_at DESC LIMIT 1) as raw_score,
               (SELECT notes FROM evaluations WHERE student_id = u.id ORDER BY created_at DESC LIMIT 1) as notes
        FROM users u
        WHERE u.role <> 'SUPER_ADMIN'
        ORDER BY u.created_at DESC
      `

      const visibleRows = result.rows.filter(r => !superNid || r.national_id !== superNid)
      const students = visibleRows.map(r => formatStudentRow(r, superNid))

      cachedStudentsData = { success: true, students }
      lastStudentsFetchTime = Date.now()
      return sendJson(res, 200, cachedStudentsData)
    }

    // -------------------------------------------------------------
    // 2. PATCH / POST: Update Profile, Password, Role, or Evaluation
    // -------------------------------------------------------------
    if (req.method === 'PATCH' || req.method === 'POST') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated || !auth.user) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' })
      }

      const { id, role, score, notes, photo, phone, email, newPw } = req.body || {}
      if (!id) {
        return sendJson(res, 400, { success: false, error: 'معرف المستخدم مطلوب.' })
      }

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))
      const cleanTarget = normalizeArabicDigits(id)

      const uRes = isUuid
        ? await sql`SELECT id, national_id, role FROM users WHERE id = ${id} LIMIT 1`
        : await sql`SELECT id, national_id, role FROM users WHERE national_id = ${cleanTarget} LIMIT 1`

      if (uRes.rows.length === 0) {
        return sendJson(res, 404, { success: false, error: 'المستخدم غير موجود.' })
      }

      const target = uRes.rows[0]
      const actualId = target.id
      const isSelf = (auth.user.id === actualId)
      const superNid = getSuperAdminNid()
      const targetIsSuper = (target.role === 'SUPER_ADMIN' || (Boolean(superNid) && target.national_id === superNid))

      // Role changes: strictly SUPER_ADMIN and never on a SUPER_ADMIN account
      if (role !== undefined) {
        if (!auth.isSuperAdmin) {
          return sendJson(res, 403, {
            success: false,
            error: 'عذراً، صلاحية تعيين وسحب الأدمن مقتصرة حصرياً على المشرف العام.'
          })
        }
        if (targetIsSuper) {
          return sendJson(res, 403, { success: false, error: 'لا يمكن تعديل رتبة المشرف العام.' })
        }
      }

      // Evaluations: strictly ADMIN or SUPER_ADMIN, and only for STUDENT members
      if (score !== undefined) {
        if (!auth.isAdmin) {
          return sendJson(res, 403, {
            success: false,
            error: 'عذراً، تقييم الأعضاء مقتصر على مسؤولي وأدمن الأسرة فقط.'
          })
        }
        if (target.role === 'ADMIN' || targetIsSuper) {
          return sendJson(res, 403, { success: false, error: 'لا يمكن تقييم حسابات الإدارة.' })
        }
      }

      // Profile updates (photo, phone, email, newPw): self OR Super Admin
      if (photo !== undefined || phone !== undefined || email !== undefined || newPw !== undefined) {
        if (!isSelf && !auth.isSuperAdmin) {
          return sendJson(res, 403, { success: false, error: 'غير مصرح لك بتعديل بيانات مستخدم آخر.' })
        }
      }

      cachedStudentsData = null
      lastStudentsFetchTime = 0

      if (role !== undefined) {
        await sql`
          UPDATE users
          SET role = ${role === 'ADMIN' ? 'ADMIN' : 'STUDENT'}, updated_at = NOW()
          WHERE id = ${actualId}
        `
      }

      if (photo !== undefined) {
        await sql`UPDATE users SET profile_photo = ${photo}, updated_at = NOW() WHERE id = ${actualId}`
      }
      if (phone !== undefined) {
        await sql`UPDATE users SET phone = ${normalizeArabicDigits(phone)}, updated_at = NOW() WHERE id = ${actualId}`
      }
      if (email !== undefined) {
        await sql`UPDATE users SET email = ${String(email).trim() || null}, updated_at = NOW() WHERE id = ${actualId}`
      }

      if (newPw !== undefined && String(newPw).trim().length > 0) {
        const cleanPw = String(newPw).trim()
        if (cleanPw.length < 6) {
          return sendJson(res, 400, { success: false, error: 'كلمة المرور الجديدة يجب أن تتكون من 6 أحرف على الأقل.' })
        }
        const newHash = await bcrypt.hash(cleanPw, 10)
        await sql`UPDATE users SET password_hash = ${newHash}, updated_at = NOW() WHERE id = ${actualId}`
      }

      if (score !== undefined) {
        const cleanScoreStr = String(score)
          .trim()
          .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
          .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
          .replace(/[،,]/g, '.')
        const parsed = parseFloat(cleanScoreStr)
        const numScore = Math.min(10, Math.max(0, Number.isFinite(parsed) ? parsed : 0))
        const cleanNotes = String(notes || '').trim()

        try {
          await sql`
            INSERT INTO evaluations (id, student_id, score, notes, created_at, updated_at)
            VALUES (gen_random_uuid(), ${actualId}, ${numScore}, ${cleanNotes || null}, NOW(), NOW())
          `
        } catch (evErr) {
          if (evErr && (evErr.code === '42P01' || evErr.code === '42703')) {
            await ensureEvaluationsTable(sql)
            await sql`
              INSERT INTO evaluations (id, student_id, score, notes, created_at, updated_at)
              VALUES (gen_random_uuid(), ${actualId}, ${numScore}, ${cleanNotes || null}, NOW(), NOW())
            `
          } else {
            throw evErr
          }
        }
      }

      return sendJson(res, 200, { success: true, message: 'تم تحديث البيانات بنجاح.' })
    }

    // -------------------------------------------------------------
    // 3. DELETE: Remove student (Super Admin only)
    // -------------------------------------------------------------
    if (req.method === 'DELETE') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' })
      }
      if (!auth.isSuperAdmin) {
        return sendJson(res, 403, {
          success: false,
          error: 'عذراً، صلاحية حذف الأعضاء مقتصرة حصرياً على المشرف العام.'
        })
      }

      cachedStudentsData = null
      lastStudentsFetchTime = 0
      const body = req.body || {}
      const targetId = body.id || req.query.id
      if (!targetId) {
        return sendJson(res, 400, { success: false, error: 'معرف المستخدم مطلوب للحذف.' })
      }

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(targetId))
      const cleanTarget = normalizeArabicDigits(targetId)

      const uCheck = isUuid
        ? await sql`SELECT id, national_id, role FROM users WHERE id = ${targetId} LIMIT 1`
        : await sql`SELECT id, national_id, role FROM users WHERE national_id = ${cleanTarget} LIMIT 1`

      if (uCheck.rows.length === 0) {
        return sendJson(res, 404, { success: false, error: 'المستخدم غير موجود.' })
      }

      const row = uCheck.rows[0]
      const superNid = getSuperAdminNid()
      if (row.role === 'SUPER_ADMIN' || (Boolean(superNid) && row.national_id === superNid) || row.id === auth.user.id) {
        return sendJson(res, 403, { success: false, error: 'لا يمكن حذف حساب المشرف العام.' })
      }

      await sql`DELETE FROM evaluations WHERE student_id = ${row.id}`
      await sql`DELETE FROM attendance WHERE user_id = ${row.id}`
      await deleteAllUserSessions(sql, row.id)
      await sql`DELETE FROM users WHERE id = ${row.id}`

      return sendJson(res, 200, { success: true, message: 'تم حذف العضو وسجلاته بنجاح.' })
    }

    return sendJson(res, 405, { success: false, error: 'طريقة غير مدعومة.' })
  } catch (err) {
    console.error('Students API error:', err)
    return sendJson(res, 500, { success: false, error: err.message || 'خطأ في الخادم.' })
  }
}
