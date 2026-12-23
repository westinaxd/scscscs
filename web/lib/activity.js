// web/lib/activity.js
// Kontrol paneli işlemlerinin denetim kaydı (data.db içindeki web_activity tablosu).

const { db } = require('../../src/database');

db.exec(`
  CREATE TABLE IF NOT EXISTS web_activity (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id   TEXT,
    action     TEXT NOT NULL,
    feature    TEXT,
    detail     TEXT NOT NULL,
    actor      TEXT NOT NULL DEFAULT 'admin',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_web_activity_guild ON web_activity (guild_id, id DESC);
`);

const ekleStmt = db.prepare(
  'INSERT INTO web_activity (guild_id, action, feature, detail, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)',
);
const listeleStmt = db.prepare(
  `SELECT id, guild_id, action, feature, detail, actor, created_at
   FROM web_activity
   WHERE guild_id = ? OR guild_id IS NULL
   ORDER BY id DESC
   LIMIT ?`,
);
const temizleStmt = db.prepare('DELETE FROM web_activity WHERE id < ?');
let sayac = 0;

function kaydet({ guildId = null, action = 'update', feature = null, detail = '', actor = 'admin' } = {}) {
  if (!detail) return null;
  try {
    const simdi = Date.now();
    const sonuc = ekleStmt.run(guildId, action, feature, String(detail).slice(0, 500), actor, simdi);
    sayac += 1;
    if (sayac % 50 === 0) {
      temizleStmt.run(sonuc.lastInsertRowid - 2000);
    }
    return { id: Number(sonuc.lastInsertRowid), guildId, action, feature, detail, actor, createdAt: simdi };
  } catch (err) {
    console.error('[activity] Kayıt yazılamadı:', err.message);
    return null;
  }
}

function listele(guildId, limit = 50) {
  const adet = Math.min(200, Math.max(1, Number(limit) || 50));
  return listeleStmt.all(guildId || null, adet).map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    action: r.action,
    feature: r.feature,
    detail: r.detail,
    actor: r.actor,
    createdAt: r.created_at,
  }));
}

module.exports = { kaydet, listele };
