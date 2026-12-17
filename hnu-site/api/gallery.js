const { getDb } = require('./db')
const { setCommonHeaders, verifyRequester, sendJson } = require('./helpers')

const DEFAULT_GALLERY_FILES = [
  '/assets/images/gallery-1.jpg',
  '/assets/images/gallery-2.jpg',
  '/assets/images/gallery-3.jpg',
  '/assets/images/gallery-4.jpg',
  '/assets/images/gallery-5.jpg',
  '/assets/images/gallery-6.jpg',
  '/assets/images/gallery-7.jpg',
  '/assets/images/gallery-8.jpg',
  '/assets/images/gallery-9.jpg',
  '/assets/images/gallery-10.jpg'
]

function isAllowedMediaUrl(url) {
  if (typeof url !== 'string') return false
  const u = url.trim()
  if (!u) return false
  return u.startsWith('/') || /^https?:\/\//i.test(u) || /^data:(image|video)\//i.test(u)
}

function formatGalleryRow(r) {
  return {
    id: r.id,
    url: r.url,
    type: r.type || 'IMAGE',
    title: r.title || '',
    createdAt: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : ''
  }
}

async function fetchAllGalleryItems(sql) {
  const result = await sql`
    SELECT id, url, type, title, created_at
    FROM gallery
    ORDER BY created_at DESC
  `
  return result.rows.map(formatGalleryRow)
}

async function ensureGalleryTable(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS gallery (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      url TEXT NOT NULL,
      type VARCHAR(20) DEFAULT 'IMAGE',
      title TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    )
  `
}

module.exports = async function handler(req, res) {
  setCommonHeaders(res, 'GET,OPTIONS,POST,PATCH,DELETE', 'no-cache, no-store, must-revalidate')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const sql = getDb()

  try {
    // 1. GET: Live gallery listing directly from Postgres (never serves stale Edge cache after edits)
    if (req.method === 'GET') {
      let items
      let createdNow = false
      try {
        items = await fetchAllGalleryItems(sql)
      } catch (err) {
        if (err && err.code === '42P01') {
          await ensureGalleryTable(sql)
          createdNow = true
          items = []
        } else {
          throw err
        }
      }

      if (createdNow && items.length === 0) {
        for (let i = DEFAULT_GALLERY_FILES.length - 1; i >= 0; i--) {
          await sql`
            INSERT INTO gallery (id, url, type, title, created_at)
            VALUES (gen_random_uuid(), ${DEFAULT_GALLERY_FILES[i]}, 'IMAGE', ${'لحظات من أنشطة الأسرة ' + (i + 1)}, NOW() - (${i} || ' minutes')::interval)
          `
        }
        items = await fetchAllGalleryItems(sql)
      }

      return sendJson(res, 200, { success: true, items })
    }

    // 2. POST: Add media item (Super Admin only)
    if (req.method === 'POST') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح: يرجى تسجيل الدخول أولاً.' })
      }
      if (!auth.isSuperAdmin) {
        return sendJson(res, 403, {
          success: false,
          error: 'عذراً، صلاحية إضافة وسائط للمعرض مقتصرة حصرياً على المشرف العام.'
        })
      }

      const { url, type, title } = req.body || {}
      const cleanUrl = typeof url === 'string' ? url.trim() : ''
      if (!isAllowedMediaUrl(cleanUrl)) {
        return sendJson(res, 400, { success: false, error: 'رابط الصورة أو الفيديو غير صالح أو مفقود.' })
      }

      const mediaType = (type || 'IMAGE').toUpperCase() === 'VIDEO' ? 'VIDEO' : 'IMAGE'
      const cleanTitle = title ? String(title).trim().slice(0, 200) : null
      let insertRes
      try {
        insertRes = await sql`
          INSERT INTO gallery (id, url, type, title, created_at)
          VALUES (gen_random_uuid(), ${cleanUrl}, ${mediaType}, ${cleanTitle}, NOW())
          RETURNING id, url, type, title, created_at
        `
      } catch (err) {
        if (err && err.code === '42P01') {
          await ensureGalleryTable(sql)
          insertRes = await sql`
            INSERT INTO gallery (id, url, type, title, created_at)
            VALUES (gen_random_uuid(), ${cleanUrl}, ${mediaType}, ${cleanTitle}, NOW())
            RETURNING id, url, type, title, created_at
          `
        } else {
          throw err
        }
      }

      const items = await fetchAllGalleryItems(sql)
      return sendJson(res, 200, {
        success: true,
        message: 'تمت إضافة العنصر إلى المعرض بنجاح!',
        item: insertRes.rows[0],
        items
      })
    }

    // 3. PATCH: Update existing media item title or URL (Super Admin only)
    if (req.method === 'PATCH') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح.' })
      }
      if (!auth.isSuperAdmin) {
        return sendJson(res, 403, {
          success: false,
          error: 'عذراً، صلاحية تعديل عناصر المعرض مقتصرة حصرياً على المشرف العام.'
        })
      }

      const { id, title, url } = req.body || {}
      if (!id) {
        return sendJson(res, 400, { success: false, error: 'معرف العنصر مطلوب للتعديل.' })
      }
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))
      if (!isUuid) {
        return sendJson(res, 400, { success: false, error: 'معرف العنصر غير صالح.' })
      }

      const cleanTitle = title !== undefined ? (String(title).trim().slice(0, 200) || null) : undefined
      let updRes
      if (url !== undefined) {
        const cleanUrl = String(url).trim()
        if (!isAllowedMediaUrl(cleanUrl)) {
          return sendJson(res, 400, { success: false, error: 'الرابط الجديد غير صالح.' })
        }
        updRes = cleanTitle !== undefined
          ? await sql`UPDATE gallery SET title = ${cleanTitle}, url = ${cleanUrl} WHERE id = ${id}::uuid RETURNING id, url, type, title, created_at`
          : await sql`UPDATE gallery SET url = ${cleanUrl} WHERE id = ${id}::uuid RETURNING id, url, type, title, created_at`
      } else {
        updRes = await sql`
          UPDATE gallery
          SET title = ${cleanTitle ?? null}
          WHERE id = ${id}::uuid
          RETURNING id, url, type, title, created_at
        `
      }

      if (updRes.rows.length === 0) {
        return sendJson(res, 404, { success: false, error: 'العنصر غير موجود في المعرض.' })
      }

      const items = await fetchAllGalleryItems(sql)
      return sendJson(res, 200, {
        success: true,
        message: 'تم تعديل العنصر بنجاح!',
        item: updRes.rows[0],
        items
      })
    }

    // 4. DELETE: Remove media item (Super Admin only)
    if (req.method === 'DELETE') {
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated) {
        return sendJson(res, 401, { success: false, error: 'غير مصرح.' })
      }
      if (!auth.isSuperAdmin) {
        return sendJson(res, 403, {
          success: false,
          error: 'عذراً، صلاحية حذف عناصر المعرض مقتصرة حصرياً على المشرف العام.'
        })
      }

      const body = req.body || {}
      const targetId = body.id || req.query.id
      const targetUrl = body.url || req.query.url

      if (!targetId && !targetUrl) {
        return sendJson(res, 400, { success: false, error: 'معرف العنصر أو رابطه مطلوب للحذف.' })
      }

      if (targetId) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(targetId))
        if (isUuid) {
          const delRes = await sql`DELETE FROM gallery WHERE id = ${targetId}::uuid RETURNING id`
          if (delRes.rows.length === 0 && targetUrl) {
            await sql`DELETE FROM gallery WHERE url = ${targetUrl}`
          }
        } else {
          await sql`DELETE FROM gallery WHERE url = ${targetId} OR url = ${targetUrl || ''}`
        }
      } else {
        await sql`DELETE FROM gallery WHERE url = ${targetUrl}`
      }

      const items = await fetchAllGalleryItems(sql)
      return sendJson(res, 200, {
        success: true,
        message: 'تم حذف العنصر بنجاح من المعرض وقاعدة البيانات.',
        items
      })
    }

    return sendJson(res, 405, { success: false, error: 'طريقة غير مدعومة.' })
  } catch (err) {
    console.error('Gallery API error:', err)
    return sendJson(res, 500, { success: false, error: err.message || 'خطأ في الخادم.' })
  }
}
