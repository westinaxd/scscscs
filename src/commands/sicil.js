// src/commands/sicil.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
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

const MODUL = 'Moderasyon';
const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';
const SAYFA_BOYUTU = 8;

const CEZA_ETIKETLERI = {
  WARN: { emoji: E.uyari, ad: 'Resmi Uyarı (Warn)', aktifMi: true },
  BAN: { emoji: E.bans, ad: 'Yasaklama (Ban)', aktifMi: true },
  UNBAN: { emoji: E.onay, ad: 'Yasak Kaldırma (Unban)', aktifMi: false },
  MUTE: { emoji: E.mute, ad: 'Susturma (Mute)', aktifMi: true },
  UNMUTE: { emoji: E.onay, ad: 'Susturma Kaldırma', aktifMi: false },
  JAIL: { emoji: E.jail, ad: 'Karantina (Jail)', aktifMi: true },
  UNJAIL: { emoji: E.onay, ad: 'Karantina Kaldırma', aktifMi: false },
  AUTOMOD: { emoji: E.settings, ad: 'AutoMod İhlali', aktifMi: true },
};

function kayitlariGetir(guildId, userId) {
  return db
    .prepare('SELECT * FROM sicil WHERE guild_id = ? AND user_id = ? ORDER BY id DESC')
    .all(guildId, userId);
}

function panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi, devreDisi = false) {
  const toplamSayfa = Math.max(1, Math.ceil(kayitlar.length / SAYFA_BOYUTU));
  const gecerliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);
  const baslangic = gecerliSayfa * SAYFA_BOYUTU;
  const parca = kayitlar.slice(baslangic, baslangic + SAYFA_BOYUTU);

  const warnSayisi = kayitlar.filter((k) => k.type === 'WARN').length;
  const banSayisi = kayitlar.filter((k) => k.type === 'BAN').length;
  const muteSayisi = kayitlar.filter((k) => k.type === 'MUTE').length;
  const jailSayisi = kayitlar.filter((k) => k.type === 'JAIL').length;

  const satirlar =
    parca.length > 0
      ? parca
          .map((k) => {
            const bilgi = CEZA_ETIKETLERI[k.type] || { emoji: E.info, ad: k.type };
            const tarih = `<t:${Math.floor(k.created_at / 1000)}:d>`;
            const sureBilgi = k.duration ? ` • \`${k.duration}\`` : '';
            const sebepKisa = (k.reason || 'Sebep belirtilmedi').slice(0, 70);
            return [
              `${bilgi.emoji} **#${k.id} • ${bilgi.ad}** (${tarih}${sureBilgi})`,
              `│ ${E.westonOnay} **Yetkili:** <@${k.moderator_id}> • ${E.liste} **Sebep:** \`${sebepKisa}\``,
            ].join('\n');
          })
          .join('\n\n')
      : `${E.onay} *Bu kullanıcının sicili tamamen temiz.*`;

  const embed = ui
    .embed(MODUL, null, null, kayitlar.length > 0 ? ui.BRAND.color : ui.BRAND.ok)
    .setAuthor({
      name: `Sicil Kayıtları • ${hedefUser.tag}`,
      iconURL: hedefUser.displayAvatarURL(),
    })
    .setThumbnail(hedefUser.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.member} **Kullanıcı:** <@${hedefUser.id}> (\`${hedefUser.id}\`)`,
        `${E.liste} **Toplam:** \`${kayitlar.length}\`  |  ${E.uyari} Uyarı: \`${warnSayisi}\`  •  ${E.mute} Mute: \`${muteSayisi}\`  •  ${E.jail} Jail: \`${jailSayisi}\`  •  ${E.bans} Ban: \`${banSayisi}\``,
        AYRAC,
        satirlar,
      ].join('\n'),
    )
    .setFooter({
      text: `© 2026 developed by westina • Sayfa ${gecerliSayfa + 1}/${toplamSayfa}`,
      iconURL: hedefUser.displayAvatarURL(),
    });

  const bilesenler = [];
  const butonlar = [];

  if (toplamSayfa > 1) {
    butonlar.push(
      new ButtonBuilder()
        .setCustomId('sicil:onceki')
        .setLabel('Önceki')
        .setEmoji(E.cikis)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa === 0),
      new ButtonBuilder()
        .setCustomId('sicil:sonraki')
        .setLabel('Sonraki')
        .setEmoji(E.giris)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa >= toplamSayfa - 1),
    );
  }

  if (yoneticiMi && kayitlar.length > 0) {
    butonlar.push(
      new ButtonBuilder()
        .setCustomId('sicil:kayit_sil')
        .setLabel('Kayıt Sil (#ID)')
        .setEmoji(E.settings)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi),
      new ButtonBuilder()
        .setCustomId('sicil:temizle')
        .setLabel('Sicili Sıfırla')
        .setEmoji(E.trash)
        .setStyle(ButtonStyle.Danger)
        .setDisabled(devreDisi),
    );
  }

  butonlar.push(
    new ButtonBuilder()
      .setCustomId('sicil:kapat')
      .setLabel('Kapat')
      .setEmoji(E.red)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  bilesenler.push(new ActionRowBuilder().addComponents(butonlar));
  return { embeds: [embed], components: bilesenler };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('sicil')
    .setDescription('Kullanıcının tüm ceza geçmişini (Uyarı, Ban, Mute, Jail) görüntüler ve yönetir')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Sicili görüntülenecek kullanıcıyı etiketle'),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription('Sunucuda olmayan kullanıcının Discord ID\'si'),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyelere Zaman Aşımı Uygula** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId || etkilesim.user.id;

    if (!/^\d{17,20}$/.test(hedefId)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir kullanıcı etiketlemeli veya 17-20 haneli Discord ID\'si girmelisin.')],
        flags: GIZLI,
      });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    const hedefUser = await etkilesim.client.users.fetch(hedefId, { force: true }).catch(() => null);
    if (!hedefUser) {
      return etkilesim.editReply({
        embeds: [ui.err(MODUL, 'Bu ID\'ye sahip bir Discord kullanıcısı bulunamadı.')],
      });
    }

    const yoneticiMi = etkilesim.member.permissions.has(PermissionFlagsBits.Administrator);
    let sayfa = 0;
    let kayitlar = kayitlariGetir(etkilesim.guildId, hedefUser.id);

    const mesaj = await etkilesim.editReply(panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi));

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('sicil:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'sicil:onceki') {
          sayfa = Math.max(0, sayfa - 1);
          return await i.update(panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi));
        }

        if (i.customId === 'sicil:sonraki') {
          sayfa++;
          return await i.update(panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi));
        }

        if (i.customId === 'sicil:kapat') {
          toplayici.stop('kapat');
          return await i.update({
            embeds: [ui.info(MODUL, 'Sicil paneli kapatıldı.')],
            components: [],
          });
        }

        if (i.customId === 'sicil:kayit_sil') {
          if (!yoneticiMi) return;
          const modalId = `sicil:sil_modal:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Sicil Kaydı Sil')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('kayit_id')
                  .setLabel('Silinecek Kaydın Numarası (# olmadan)')
                  .setStyle(TextInputStyle.Short)
                  .setPlaceholder('Örn: 14')
                  .setMaxLength(10)
                  .setRequired(true),
              ),
            );

          await i.showModal(modal);
          const yanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
              time: 60_000,
            })
            .catch(() => null);

          if (!yanit) return;
          const silinecekId = Number(yanit.fields.getTextInputValue('kayit_id').trim().replace('#', ''));

          const sonuc = db
            .prepare('DELETE FROM sicil WHERE id = ? AND guild_id = ? AND user_id = ?')
            .run(silinecekId, etkilesim.guildId, hedefUser.id);

          if (sonuc.changes === 0) {
            await yanit.deferUpdate();
            await etkilesim.followUp({
              embeds: [ui.err(MODUL, `Bu kullanıcıya ait **#${silinecekId || '?'}** numaralı bir sicil kaydı bulunamadı.`)],
              flags: GIZLI,
            });
            return;
          }

          kayitlar = kayitlariGetir(etkilesim.guildId, hedefUser.id);
          return await yanit.update(panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi));
        }

        if (i.customId === 'sicil:temizle') {
          if (!yoneticiMi) return;
          await i.deferUpdate();

          const silinenAdet = kayitlar.length;
          db.prepare('DELETE FROM sicil WHERE guild_id = ? AND user_id = ?').run(
            etkilesim.guildId,
            hedefUser.id,
          );

          const logEmbed = ui
            .embed(
              MODUL,
              `${E.trash} Kullanıcı Sicili Temizlendi`,
              [
                `│ ${E.member} **Kullanıcı:** <@${hedefUser.id}> (\`${hedefUser.tag}\` • \`${hedefUser.id}\`)`,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.liste} **Silinen Kayıt Sayısı:** \`${silinenAdet}\``,
              ].join('\n'),
              ui.BRAND.warn,
            )
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          await modLogGonder(etkilesim.guild, logEmbed);

          kayitlar = [];
          sayfa = 0;
          return await etkilesim.editReply(panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi));
        }
      } catch (hata) {
        console.error('[sicil] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim.editReply(panelOlustur(hedefUser, kayitlar, sayfa, yoneticiMi, true)).catch(() => {});
      }
    });
  },
};