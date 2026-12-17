const crypto = require('crypto')
const { getDb } = require('./db')
const { setCommonHeaders, verifyRequester, sendJson } = require('./helpers')

const ALLOWED_FOLDERS = new Set(['hnu-avatars', 'hnu-gallery'])
const MAX_AVATAR_URI_LENGTH = 550000 // ~400 KB binary

/**
 * Optional Cloudinary Media Upload Endpoint.
 * When CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET env vars
 * are configured in Vercel, uploads images/videos to Cloudinary CDN and returns a small URL.
 * If env vars are not set yet, returns { configured: false } cleanly.
 */
module.exports = async function handler(req, res) {
  setCommonHeaders(res, 'GET,OPTIONS,POST', 'private, no-store')

  if (req.method === 'OPTIONS') {
    return res.status(200).end()
  }

  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim()
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim()
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim()
  const isConfigured = Boolean(cloudName && apiKey && apiSecret)

  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300')
    return sendJson(res, 200, { success: true, configured: isConfigured })
  }
  if (req.method !== 'POST') {
    return sendJson(res, 405, { success: false, error: 'طريقة غير مدعومة.' })
  }

  if (!isConfigured) {
    return sendJson(res, 200, { success: false, configured: false })
  }

  try {
    const { dataUri, folder = 'hnu-avatars', resourceType = 'image' } = req.body || {}
    if (!ALLOWED_FOLDERS.has(folder)) {
      return sendJson(res, 400, { success: false, error: 'مجلد غير مسموح.' })
    }
    if (!dataUri || typeof dataUri !== 'string' || !dataUri.startsWith('data:')) {
      return sendJson(res, 400, { success: false, error: 'بيانات الملف غير صالحة.' })
    }

    if (folder === 'hnu-gallery') {
      const sql = getDb()
      const auth = await verifyRequester(req, sql)
      if (!auth.authenticated || !auth.isSuperAdmin) {
        return sendJson(res, 403, { success: false, error: 'غير مصرح.' })
      }
    } else if (dataUri.length > MAX_AVATAR_URI_LENGTH) {
      return sendJson(res, 413, { success: false, error: 'حجم الصورة الشخصية كبير جداً بعد الضغط.' })
    }

    const timestamp = Math.floor(Date.now() / 1000)
    const signStr = `folder=${folder}&timestamp=${timestamp}${apiSecret}`
    const signature = crypto.createHash('sha1').update(signStr).digest('hex')

    const form = new URLSearchParams()
    form.append('file', dataUri)
    form.append('api_key', apiKey)
    form.append('timestamp', String(timestamp))
    form.append('folder', folder)
    form.append('signature', signature)

    const typeSeg = resourceType === 'video' ? 'video' : 'image'
    const upRes = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${typeSeg}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    })

    const upData = await upRes.json()
    if (!upRes.ok || !upData.secure_url) {
      return sendJson(res, 502, { success: false, error: upData.error?.message || 'فشل الرفع إلى Cloudinary.' })
    }

    return sendJson(res, 200, {
      success: true,
      configured: true,
      url: upData.secure_url
    })
  } catch (err) {
    console.error('Upload API error:', err)
    return sendJson(res, 500, { success: false, error: err.message || 'خطأ في الخادم.' })
  }
}
