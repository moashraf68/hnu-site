/**
 * Shared API Helpers for HNU Family Platform
 */

const crypto = require('crypto')

function getSuperAdminNid() {
  return normalizeArabicDigits(process.env.SUPER_ADMIN_NID || '')
}

function setCommonHeaders(res, methods = 'GET,OPTIONS,POST,PATCH,DELETE', cacheControl = null) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', methods)
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With')
  if (cacheControl) {
    res.setHeader('Cache-Control', cacheControl)
  } else {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
  }
}

function normalizeArabicDigits(str) {
  if (!str) return ''
  return String(str)
    .trim()
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
}

function extractBearerToken(req) {
  const authHeader = (req.headers && (req.headers.authorization || req.headers.Authorization)) || ''
  if (typeof authHeader !== 'string') return ''
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9\-_.~+/=]+)$/i)
  return match ? match[1].trim() : ''
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex')
}

async function ensureSessionsTable(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id UUID NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      expires_at TIMESTAMP WITH TIME ZONE DEFAULT (NOW() + INTERVAL '30 days')
    )
  `
  try {
    await sql`CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id)`
  } catch (_) {}
}

async function createUserSession(sql, userId) {
  const token = crypto.randomBytes(32).toString('hex')
  const tokenHash = hashToken(token)

  try {
    await sql`
      INSERT INTO user_sessions (token_hash, user_id, created_at, expires_at)
      VALUES (${tokenHash}, ${userId}, NOW(), NOW() + INTERVAL '30 days')
    `
  } catch (err) {
    if (err && err.code === '42P01') {
      await ensureSessionsTable(sql)
      await sql`
        INSERT INTO user_sessions (token_hash, user_id, created_at, expires_at)
        VALUES (${tokenHash}, ${userId}, NOW(), NOW() + INTERVAL '30 days')
      `
    } else {
      throw err
    }
  }

  // Opportunistic cleanup of expired sessions (~3% of logins)
  if (Math.random() < 0.03) {
    sql`DELETE FROM user_sessions WHERE expires_at < NOW()`.catch(() => {})
  }

  return token
}

async function deleteUserSession(sql, token) {
  if (!token) return
  try {
    await sql`DELETE FROM user_sessions WHERE token_hash = ${hashToken(token)}`
  } catch (_) {}
}

async function deleteAllUserSessions(sql, userId) {
  if (!userId) return
  try {
    await sql`DELETE FROM user_sessions WHERE user_id = ${userId}`
  } catch (_) {}
}

/**
 * Cryptographically verifies the caller exclusively using the Authorization Bearer token.
 * Never trusts requesterId / requesterNid fields sent in request bodies or query strings.
 */
async function verifyRequester(req, sql) {
  const token = extractBearerToken(req)
  if (!token) {
    return { authenticated: false, isSuperAdmin: false, isAdmin: false, isStudent: false, user: null }
  }

  const tokenHash = hashToken(token)
  const superNid = getSuperAdminNid()

  try {
    const res = await sql`
      SELECT u.id, u.role, u.national_id, u.full_name, u.status
      FROM user_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash}
        AND s.expires_at > NOW()
      LIMIT 1
    `
    if (res.rows.length > 0) {
      const u = res.rows[0]
      if (u.status && u.status !== 'ACTIVE') {
        return { authenticated: false, isSuperAdmin: false, isAdmin: false, isStudent: false, user: null }
      }
      const normUserNid = normalizeArabicDigits(u.national_id || '')
      const isSuper = (u.role === 'SUPER_ADMIN' || (Boolean(superNid) && normUserNid === superNid))
      const isAdmin = isSuper || u.role === 'ADMIN'
      const isStudent = !isAdmin
      return { authenticated: true, isSuperAdmin: isSuper, isAdmin, isStudent, user: u }
    }
  } catch (err) {
    // Table might not exist before first login after migration
    if (err && err.code === '42P01') {
      return { authenticated: false, isSuperAdmin: false, isAdmin: false, isStudent: false, user: null }
    }
    console.error('Error verifying session token:', err)
  }

  return { authenticated: false, isSuperAdmin: false, isAdmin: false, isStudent: false, user: null }
}

function sendJson(res, statusCode, data) {
  return res.status(statusCode).json(data)
}

module.exports = {
  getSuperAdminNid,
  setCommonHeaders,
  normalizeArabicDigits,
  extractBearerToken,
  hashToken,
  createUserSession,
  deleteUserSession,
  deleteAllUserSessions,
  verifyRequester,
  sendJson
}
