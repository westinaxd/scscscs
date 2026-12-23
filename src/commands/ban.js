const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { db } = require('../database');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');
const { sicilEkle } = require('../modules/jailManager');

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';

db.exec(`
  CREATE TABLE IF NOT EXISTS temp_bans (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    reason       TEXT,
    expires_at   INTEGER NOT NULL,
    UNIQUE(guild_id, user_id)
  );
`);

const aktifSayaclar = new Map();

async function tekBanKaldir(client, kayit) {
  const anahtar = `${kayit.guild_id}:${kayit.user_id}`;
  if (aktifSayaclar.has(anahtar)) {
    clearTimeout(aktifSayaclar.get(anahtar));
    aktifSayaclar.delete(anahtar);
  }

  db.prepare('DELETE FROM temp_bans WHERE guild_id = ? AND user_id = ?').run(
    kayit.guild_id,
    kayit.user_id,
  );

  try {
    const sunucu =
      client.guilds.cache.get(kayit.guild_id) ||
      (await client.guilds.fetch(kayit.guild_id).catch(() => null));
    if (!sunucu) return;

    await sunucu.members.unban(kayit.user_id, 'Weston: Süreli yasaklama süresi doldu.');
    sicilEkle(kayit.guild_id, kayit.user_id, client.user.id, 'UNBAN', 'Süreli yasaklama süresi doldu');

    const hedefUser = await client.users.fetch(kayit.user_id).catch(() => null);
    const otoUnbanLog = ui
      .embed(
        MODUL,
        `${E.onay} Süreli Yasaklama Sona Erdi`,
        [
          `│ ${E.member} **Kullanıcı:** <@${kayit.user_id}> (\`${hedefUser?.tag || kayit.user_id}\`)`,
          `│ ${E.zaman} **Durum:** Süre dolduğu için yasak otomatik kaldırıldı`,
          `│ ${E.liste} **Önceki Sebep:** \`${kayit.reason || 'Belirtilmedi'}\``,
        ].join('\n'),
        ui.BRAND.ok,
      )
      .setFooter({
        text: `© 2026 developed by westina • ${MODUL}`,
        iconURL: client.user.displayAvatarURL(),
      });

    await modLogGonder(sunucu, otoUnbanLog, 'cezaLog');
  } catch (err) {
    if (err?.code !== 10026) {
      console.error(`[TempBan] Unban hatası (${kayit.user_id}):`, err.message);
    }
  }
}

function unbanPlanla(client, kayit) {
  const anahtar = `${kayit.guild_id}:${kayit.user_id}`;
  if (aktifSayaclar.has(anahtar)) {
    clearTimeout(aktifSayaclar.get(anahtar));
    aktifSayaclar.delete(anahtar);
  }

  const kalanMs = kayit.expires_at - Date.now();
  if (kalanMs <= 0) {
    tekBanKaldir(client, kayit);
    return;
  }

  if (kalanMs <= 2_147_483_647) {
    const timer = setTimeout(() => tekBanKaldir(client, kayit), kalanMs);
    aktifSayaclar.set(anahtar, timer);
  }
}

let zamanlayiciBasladi = false;
function sureliBanKontrolunuBaslat(client) {
  if (!client || zamanlayiciBasladi) return;
  zamanlayiciBasladi = true;

  const taramaYap = () => {
    let tumKayitlar = [];
    try {
      tumKayitlar = db.prepare('SELECT * FROM temp_bans').all();
    } catch {
      return;
    }

    const simdi = Date.now();
    for (const kayit of tumKayitlar) {
      if (kayit.expires_at <= simdi) {
        tekBanKaldir(client, kayit);
      } else if (!aktifSayaclar.has(`${kayit.guild_id}:${kayit.user_id}`)) {
        unbanPlanla(client, kayit);
      }
    }
  };

  setTimeout(taramaYap, 3_000);
  setInterval(taramaYap, 10_000);
}

function sureCozumle(metin) {
  if (!metin) return null;
  const temiz = metin.trim().toLowerCase();
  if (['kalici', 'kalıcı', 'suresiz', 'süresiz', '0', 'perm'].includes(temiz)) {
    return { ms: null, etiket: 'Kalıcı (Süresiz)' };
  }

  const eslesme = temiz.match(/^(\d+)\s*(d|dk|dakika|m|s|sa|saat|h|g|gun|gün|hf|hafta|w|ay)$/);
  if (!eslesme) return false;

  const miktar = Number(eslesme[1]);
  const birim = eslesme[2];
  if (miktar <= 0) return false;

  const carpanlar = {
    d: 60_000, dk: 60_000, dakika: 60_000, m: 60_000,
    s: 3_600_000, sa: 3_600_000, saat: 3_600_000, h: 3_600_000,
    g: 86_400_000, gun: 86_400_000, gün: 86_400_000,
    hf: 604_800_000, hafta: 604_800_000, w: 604_800_000,
    ay: 2_592_000_000,
  };

  const birimIsimleri = {
    d: 'Dakika', dk: 'Dakika', dakika: 'Dakika', m: 'Dakika',
    s: 'Saat', sa: 'Saat', saat: 'Saat', h: 'Saat',
    g: 'Gün', gun: 'Gün', gün: 'Gün',
    hf: 'Hafta', hafta: 'Hafta', w: 'Hafta',
    ay: 'Ay',
  };

  const ms = miktar * carpanlar[birim];
  if (ms > 31_536_000_000) return false;
  return { ms, etiket: `${miktar} ${birimIsimleri[birim]}` };
}

const HAZIR_SEBEPLER = [
  { label: 'Reklam / İzinsiz Tanıtım', value: 'Reklam ve izinsiz sunucu/bağlantı tanıtımı', emoji: E.link },
  { label: 'Küfür / Ağır Hakaret', value: 'Sunucu kurallarına aykırı küfür ve hakaret', emoji: E.mute },
  { label: 'Spam / Flood / Rahatsızlık', value: 'Sohbet düzenini bozan spam ve flood', emoji: E.uyari },
  { label: 'Troll / Huzur Bozma', value: 'Sunucu huzurunu bozma ve kural ihlali', emoji: E.red },
  { label: 'Dolandırıcılık / Zararlı Bağlantı', value: 'Dolandırıcılık girişimi veya zararlı içerik paylaşımı', emoji: E.trash },
];

const HAZIR_SURELER = [
  { label: '1 Dakika (Test)', ms: 60_000, value: '1dk' },
  { label: '1 Saat', ms: 3_600_000, value: '1s' },
  { label: '12 Saat', ms: 43_200_000, value: '12s' },
  { label: '24 Saat (1 Gün)', ms: 86_400_000, value: '1g' },
  { label: '3 Gün', ms: 259_200_000, value: '3g' },
  { label: '7 Gün (1 Hafta)', ms: 604_800_000, value: '7g' },
  { label: '30 Gün (1 Ay)', ms: 2_592_000_000, value: '30g' },
  { label: 'Kalıcı (Süresiz)', ms: null, value: 'kalici' },
];

const MESAJ_SILME_SECENEKLERI = {
  0: { etiket: 'Silinmesin', saniye: 0 },
  86400: { etiket: 'Son 24 Saat', saniye: 86400 },
  604800: { etiket: 'Son 7 Gün', saniye: 604800 },
};

function panelOlustur(hedefUser, durum, devreDisi = false) {
  const bitisMetni = durum.sureMs
    ? `<t:${Math.floor((Date.now() + durum.sureMs) / 1000)}:F> (<t:${Math.floor((Date.now() + durum.sureMs) / 1000)}:R>)`
    : '`Süresiz / Kalıcı`';

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `Yasaklama Kontrol Paneli • ${hedefUser.tag}`,
      iconURL: hedefUser.displayAvatarURL(),
    })
    .setThumbnail(hedefUser.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Hedef Kullanıcı:** <@${hedefUser.id}> (\`${hedefUser.id}\`)`,
        `${E.info} Aşağıdaki menülerden yasaklama sebebini, süresini ve mesaj temizleme ayarını seçip onaylayabilirsin.`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${E.zaman} Yasaklama Süresi`,
        value: `│ **${durum.sureEtiket}**\n│ ${bitisMetni}`,
        inline: true,
      },
      {
        name: `${E.trash} Mesaj Temizliği`,
        value: `│ \`${MESAJ_SILME_SECENEKLERI[durum.mesajSilSaniye].etiket}\``,
        inline: true,
      },
      {
        name: `${E.liste} Yasaklama Sebebi`,
        value: `│ \`${durum.sebep}\``,
        inline: false,
      },
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: hedefUser.displayAvatarURL(),
    });

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('ban:sebep_menu')
    .setPlaceholder('Hazır yasaklama sebeplerinden seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_SEBEPLER.map((s) => ({
        label: s.label,
        description: s.value.slice(0, 100),
        value: s.value,
        emoji: s.emoji,
        default: durum.sebep === s.value,
      })),
    );

  const sureMenu = new StringSelectMenuBuilder()
    .setCustomId('ban:sure_menu')
    .setPlaceholder('Yasaklama süresini seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_SURELER.map((s) => ({
        label: s.label,
        description: s.ms ? `${s.label} boyunca sunucudan uzaklaştırılır` : 'Süresiz olarak yasaklanır',
        value: s.value,
        emoji: s.ms ? E.zaman : E.red,
        default: durum.sureEtiket === s.label,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ban:ozel_modal')
      .setLabel('Özel Sebep / Süre Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('ban:mesaj_sil_degistir')
      .setLabel(`Mesaj Sil: ${MESAJ_SILME_SECENEKLERI[durum.mesajSilSaniye].etiket}`)
      .setEmoji(E.trash)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('ban:onayla')
      .setLabel('Yasakla')
      .setEmoji(E.onay)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('ban:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(sebepMenu),
      new ActionRowBuilder().addComponents(sureMenu),
      butonSatiri,
    ],
  };
}

module.exports = {
  category: 'moderasyon',
  sureliBanKontrolunuBaslat,
  data: new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Kullanıcıyı etiket veya ID ile süreli ya da kalıcı olarak sunucudan yasaklar')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Yasaklanacak kullanıcıyı etiketle'),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription('Sunucuda olmayan veya ID\'si bilinen kullanıcının Discord ID\'si'),
    ),

  async execute(etkilesim) {
    sureliBanKontrolunuBaslat(etkilesim.client);

    if (!etkilesim.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyeleri Yasakla** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId;

    if (!hedefId || !/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli bir Discord ID\'si girmelisin.')],
        flags: GIZLI,
      });
    }

    if (hedefId === etkilesim.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Kendini yasaklayamazsın.')], flags: GIZLI });
    }
    if (hedefId === etkilesim.client.user.id) {
      return etkilesim.reply({ embeds: [ui.err(MODUL, 'Beni yasaklayamazsın.')], flags: GIZLI });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    let hedefUser;
    try {
      hedefUser = await etkilesim.client.users.fetch(hedefId, { force: true });
    } catch {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu ID\'ye sahip bir Discord kullanıcısı bulunamadı.')],
      });
    }

    const hedefMember = await etkilesim.guild.members.fetch(hedefId).catch(() => null);
    if (hedefMember) {
      if (!hedefMember.bannable) {
        return etkilesim.editReply({
          embeds: [ui.err(MODUL, 'Bu kullanıcının rolü benden yüksek veya eşit olduğu için yasaklayamıyorum.')],
        });
      }
      if (
        etkilesim.guild.ownerId !== etkilesim.user.id &&
        hedefMember.roles.highest.position >= etkilesim.member.roles.highest.position
      ) {
        return etkilesim.editReply({
          embeds: [ui.err(MODUL, 'Kendi rolünden yüksek veya eşit yetkideki bir üyeyi yasaklayamazsın.')],
        });
      }
    }

    const durum = {
      sebep: 'Sebep belirtilmedi',
      sureMs: null,
      sureEtiket: 'Kalıcı (Süresiz)',
      mesajSilSaniye: 0,
    };

    const mesaj = await etkilesim.editReply(panelOlustur(hedefUser, durum));

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('ban:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'ban:sebep_menu') {
          durum.sebep = i.values[0];
          return await i.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'ban:sure_menu') {
          const secilenSure = HAZIR_SURELER.find((s) => s.value === i.values[0]);
          durum.sureMs = secilenSure?.ms ?? null;
          durum.sureEtiket = secilenSure?.label ?? 'Kalıcı (Süresiz)';
          return await i.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'ban:mesaj_sil_degistir') {
          const siradaki = { 0: 86400, 86400: 604800, 604800: 0 };
          durum.mesajSilSaniye = siradaki[durum.mesajSilSaniye] ?? 0;
          return await i.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'ban:ozel_modal') {
          const modalId = `ban:modal_kaydet:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Özel Yasaklama Sebebi & Süresi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Yasaklama Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(durum.sebep === 'Sebep belirtilmedi' ? '' : durum.sebep)
                  .setPlaceholder('Örn: Sunucu kurallarını üst üste ihlal etmek')
                  .setMaxLength(400)
                  .setRequired(false),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sure')
                  .setLabel('Süre (Örn: 1dk, 6s, 5g, 2hf, kalici)')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder('Boş bırakılırsa mevcut süre korunur')
                  .setMaxLength(20)
                  .setRequired(false),
              ),
            );

          await i.showModal(modal);
          const modalYaniti = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
              time: 90_000,
            })
            .catch(() => null);

          if (!modalYaniti) return;

          const yeniSebep = modalYaniti.fields.getTextInputValue('sebep').trim();
          const yeniSureGirisi = modalYaniti.fields.getTextInputValue('sure').trim();

          if (yeniSebep) durum.sebep = yeniSebep;

          if (yeniSureGirisi) {
            const cozum = sureCozumle(yeniSureGirisi);
            if (cozum === false) {
              await modalYaniti.deferUpdate();
              await etkilesim.followUp({
                embeds: [ui.err(MODUL, 'Geçersiz süre formatı. Örnekler: `1dk`, `30dk`, `6s`, `3g`, `2hf`, `1ay`, `kalici`')],
                flags: GIZLI,
              });
              return;
            }
            durum.sureMs = cozum.ms;
            durum.sureEtiket = cozum.etiket;
          }

          return await modalYaniti.update(panelOlustur(hedefUser, durum));
        }

        if (i.customId === 'ban:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, `<@${hedefUser.id}> için yasaklama işlemi iptal edildi.`)],
            components: [],
          });
        }

        if (i.customId === 'ban:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          const bitisZamani = durum.sureMs ? Date.now() + durum.sureMs : null;
          const dmEmbed = ui
            .embed(
              MODUL,
              `${E.red} ${etkilesim.guild.name} Sunucusundan Yasaklandın`,
              [
                `│ ${E.westonOnay} **Yetkili:** ${etkilesim.user.tag}`,
                `│ ${E.zaman} **Süre:** \`${durum.sureEtiket}\``,
                bitisZamani ? `│ ${E.tarih} **Bitiş:** <t:${Math.floor(bitisZamani / 1000)}:F>` : null,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
              ]
                .filter(Boolean)
                .join('\n'),
              ui.BRAND.err,
            )
            .setFooter({ text: `© 2026 developed by westina • ${MODUL}` });

          await hedefUser.send({ embeds: [dmEmbed] }).catch(() => {});

          try {
            await etkilesim.guild.members.ban(hedefUser.id, {
              deleteMessageSeconds: durum.mesajSilSaniye,
              reason: `[${etkilesim.user.tag}] (${durum.sureEtiket}) ${durum.sebep}`.slice(0, 512),
            });
          } catch (err) {
            console.error('[ban] yasaklama hatası:', err);
            return await etkilesim.editReply({
              embeds: [ui.err(MODUL, `Yasaklama uygulanamadı: \`${err.message}\``)],
              components: [],
            });
          }

          if (bitisZamani) {
            const kayit = {
              guild_id: etkilesim.guildId,
              user_id: hedefUser.id,
              moderator_id: etkilesim.user.id,
              reason: durum.sebep,
              expires_at: bitisZamani,
            };

            db.prepare(
              `INSERT INTO temp_bans (guild_id, user_id, moderator_id, reason, expires_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(guild_id, user_id) DO UPDATE SET
                 moderator_id = excluded.moderator_id,
                 reason = excluded.reason,
                 expires_at = excluded.expires_at`,
            ).run(kayit.guild_id, kayit.user_id, kayit.moderator_id, kayit.reason, kayit.expires_at);

            unbanPlanla(etkilesim.client, kayit);
          } else {
            db.prepare('DELETE FROM temp_bans WHERE guild_id = ? AND user_id = ?').run(
              etkilesim.guildId,
              hedefUser.id,
            );
          }

          const logEmbed = ui
            .embed(
              MODUL,
              `${E.red} Kullanıcı Yasaklandı`,
              [
                `│ ${E.member} **Yasaklanan:** <@${hedefUser.id}> (\`${hedefUser.tag}\` • \`${hedefUser.id}\`)`,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                `│ ${E.zaman} **Süre:** \`${durum.sureEtiket}\`${bitisZamani ? ` (<t:${Math.floor(bitisZamani / 1000)}:R>)` : ''}`,
                `│ ${E.trash} **Mesaj Temizliği:** \`${MESAJ_SILME_SECENEKLERI[durum.mesajSilSaniye].etiket}\``,
                `│ ${E.liste} **Sebep:** \`${durum.sebep}\``,
              ].join('\n'),
              ui.BRAND.err,
            )
            .setThumbnail(hedefUser.displayAvatarURL())
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          sicilEkle(etkilesim.guildId, hedefUser.id, etkilesim.user.id, 'BAN', durum.sebep, durum.sureEtiket);

          await modLogGonder(etkilesim.guild, logEmbed, 'cezaLog');

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, `<@${hedefUser.id}> yasaklandı.`)],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[ban] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(hedefUser, durum, true)).catch(() => {});
      }
    });
  },
};
