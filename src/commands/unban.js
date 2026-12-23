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
const SAYFA_BOYUTU = 25;

const HAZIR_UNBAN_SEBEPLERI = [
  { label: 'İtiraz Kabul Edildi', value: 'Kullanıcının yasaklama itirazı değerlendirilip kabul edildi', emoji: E.onay },
  { label: 'Hatalı / Yanlış Yasaklama', value: 'Hatalı veya yanlışlıkla uygulanan yasaklama kaldırıldı', emoji: E.uyari },
  { label: 'Ceza Süresi / Af', value: 'Sunucu affı veya yetkili kararı ile yasak kaldırıldı', emoji: E.westonOnay },
  { label: 'Uyarı ile Geri Alındı', value: 'Son bir şans verilerek yasağı kaldırıldı', emoji: E.info },
];

function sureliBanKaydiGetir(sunucuId, kullaniciId) {
  try {
    return db
      .prepare('SELECT * FROM temp_bans WHERE guild_id = ? AND user_id = ?')
      .get(sunucuId, kullaniciId);
  } catch {
    return null;
  }
}

function listeGorunumuOlustur(sunucu, banListesi, sayfa = 0, devreDisi = false) {
  const toplamSayfa = Math.max(1, Math.ceil(banListesi.length / SAYFA_BOYUTU));
  const gecerliSayfa = Math.min(Math.max(0, sayfa), toplamSayfa - 1);
  const baslangic = gecerliSayfa * SAYFA_BOYUTU;
  const parca = banListesi.slice(baslangic, baslangic + SAYFA_BOYUTU);

  const onizlemeSatirlari = parca
    .slice(0, 10)
    .map((b, idx) => {
      const sira = baslangic + idx + 1;
      const sebepKisa = (b.reason || 'Sebep belirtilmedi').slice(0, 42);
      return `│ \`${sira}.\` **${b.user.tag}** (\`${b.user.id}\`) — *${sebepKisa}*`;
    })
    .join('\n');

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `${sunucu.name} • Yasaklı Kullanıcı Listesi`,
      iconURL: sunucu.iconURL() || undefined,
    })
    .setDescription(
      [
        `${E.liste} Sunucuda toplam **${banListesi.length}** yasaklı kullanıcı bulunuyor.`,
        `${E.info} Yasağını kaldırmak istediğin kullanıcıyı aşağıdaki menüden seç:`,
        AYRAC,
        onizlemeSatirlari,
        parca.length > 10 ? `│ *...ve bu sayfada ${parca.length - 10} kullanıcı daha*` : null,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({
      text: `© 2026 developed by westina • Sayfa ${gecerliSayfa + 1}/${toplamSayfa}`,
      iconURL: sunucu.client.user.displayAvatarURL(),
    });

  const secimMenusu = new StringSelectMenuBuilder()
    .setCustomId('unban:kullanici_sec')
    .setPlaceholder(`Yasaklı kullanıcı seç... (Sayfa ${gecerliSayfa + 1}/${toplamSayfa})`)
    .setDisabled(devreDisi)
    .addOptions(
      parca.map((b) => ({
        label: `${b.user.username} (${b.user.id})`.slice(0, 100),
        description: `Sebep: ${b.reason || 'Belirtilmedi'}`.slice(0, 100),
        value: b.user.id,
        emoji: E.member,
      })),
    );

  const bilesenler = [new ActionRowBuilder().addComponents(secimMenusu)];

  const butonlar = [];
  if (toplamSayfa > 1) {
    butonlar.push(
      new ButtonBuilder()
        .setCustomId('unban:onceki_sayfa')
        .setLabel('Önceki')
        .setEmoji(E.cikis)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa === 0),
      new ButtonBuilder()
        .setCustomId('unban:sonraki_sayfa')
        .setLabel('Sonraki')
        .setEmoji(E.giris)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi || gecerliSayfa >= toplamSayfa - 1),
    );
  }

  butonlar.push(
    new ButtonBuilder()
      .setCustomId('unban:iptal')
      .setLabel('Kapat')
      .setEmoji(E.red)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  bilesenler.push(new ActionRowBuilder().addComponents(butonlar));
  return { embeds: [embed], components: bilesenler };
}

function onayPaneliOlustur(sunucuId, banKaydi, durum, listeyeDonusVar, devreDisi = false) {
  const user = banKaydi.user;
  const sureliKayit = sureliBanKaydiGetir(sunucuId, user.id);

  const sureBilgisi = sureliKayit
    ? `<t:${Math.floor(sureliKayit.expires_at / 1000)}:F> (<t:${Math.floor(sureliKayit.expires_at / 1000)}:R>)`
    : '`Kalıcı Yasaklama`';

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `Yasak Kaldırma Paneli • ${user.tag}`,
      iconURL: user.displayAvatarURL(),
    })
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `${E.westonOnay} **Kullanıcı:** <@${user.id}> (\`${user.id}\`)`,
        `${E.info} İstersen kaldırma sebebini seçip yasağı onaylayabilirsin.`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${E.red} Mevcut Yasak Sebebi`,
        value: `│ \`${(banKaydi.reason || 'Sebep belirtilmedi').slice(0, 250)}\``,
        inline: false,
      },
      {
        name: `${E.zaman} Yasak Türü / Bitiş`,
        value: `│ ${sureBilgisi}`,
        inline: true,
      },
      {
        name: `${E.onay} Kaldırma Sebebi`,
        value: `│ \`${durum.sebep}\``,
        inline: true,
      },
    )
    .setFooter({
      text: `© 2026 developed by westina • ${MODUL}`,
      iconURL: user.displayAvatarURL(),
    });

  const sebepMenu = new StringSelectMenuBuilder()
    .setCustomId('unban:sebep_menu')
    .setPlaceholder('Hazır kaldırma sebeplerinden seç...')
    .setDisabled(devreDisi)
    .addOptions(
      HAZIR_UNBAN_SEBEPLERI.map((s) => ({
        label: s.label,
        description: s.value.slice(0, 100),
        value: s.value,
        emoji: s.emoji,
        default: durum.sebep === s.value,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('unban:ozel_sebep')
      .setLabel('Özel Sebep Yaz')
      .setEmoji(E.settings)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('unban:onayla')
      .setLabel('Yasağı Kaldır')
      .setEmoji(E.onay)
      .setStyle(ButtonStyle.Success)
      .setDisabled(devreDisi),
  );

  if (listeyeDonusVar) {
    butonSatiri.addComponents(
      new ButtonBuilder()
        .setCustomId('unban:listeye_don')
        .setLabel('Listeye Dön')
        .setEmoji(E.liste)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(devreDisi),
    );
  }

  butonSatiri.addComponents(
    new ButtonBuilder()
      .setCustomId('unban:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(sebepMenu), butonSatiri],
  };
}

module.exports = {
  category: 'moderasyon',
  data: new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Yasaklı listesinden seçerek veya ID girerek kullanıcının yasağını kaldırır')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .setDMPermission(false)
    .addStringOption((o) =>
      o
        .setName('id')
        .setDescription('Yasağı kaldırılacak kullanıcının Discord ID\'si (Boş bırakılırsa liste açılır)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    if (!etkilesim.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Bu komutu kullanmak için **Üyeleri Yasakla** yetkisine sahip olmalısın.')],
        flags: GIZLI,
      });
    }

    const girilenId = etkilesim.options.getString('id')?.trim();
    if (girilenId && !/^\d{17,20}$/.test(girilenId)) {
      return etkilesim.reply({
        embeds: [ui.err(MODUL, 'Geçerli bir Discord kullanıcı ID\'si girmelisin (17-20 haneli sayı).')],
        flags: GIZLI,
      });
    }

    await etkilesim.deferReply({ flags: GIZLI });

    let banListesi = [];
    let seciliBan = null;

    if (girilenId) {
      seciliBan = await etkilesim.guild.bans.fetch(girilenId).catch(() => null);
      if (!seciliBan) {
        return etkilesim.editReply({
          embeds: [ui.err(MODUL, `\`${girilenId}\` ID'sine sahip kullanıcı bu sunucuda yasaklı değil.`)],
        });
      }
    } else {
      const banKoleksiyonu = await etkilesim.guild.bans.fetch().catch(() => null);
      if (!banKoleksiyonu || banKoleksiyonu.size === 0) {
        return etkilesim.editReply({
          embeds: [ui.info(MODUL, 'Bu sunucuda şu an yasaklı hiç kullanıcı bulunmuyor.')],
        });
      }
      banListesi = [...banKoleksiyonu.values()];
    }

    let sayfa = 0;
    const durum = { sebep: 'Sebep belirtilmedi' };

    const ilkGorunum = seciliBan
      ? onayPaneliOlustur(etkilesim.guildId, seciliBan, durum, false)
      : listeGorunumuOlustur(etkilesim.guild, banListesi, sayfa);

    const mesaj = await etkilesim.editReply(ilkGorunum);

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('unban:') && i.user.id === etkilesim.user.id,
      time: 180_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'unban:onceki_sayfa') {
          sayfa = Math.max(0, sayfa - 1);
          return await i.update(listeGorunumuOlustur(etkilesim.guild, banListesi, sayfa));
        }

        if (i.customId === 'unban:sonraki_sayfa') {
          sayfa++;
          return await i.update(listeGorunumuOlustur(etkilesim.guild, banListesi, sayfa));
        }

        if (i.customId === 'unban:kullanici_sec') {
          const hedefId = i.values[0];
          seciliBan =
            banListesi.find((b) => b.user.id === hedefId) ||
            (await etkilesim.guild.bans.fetch(hedefId).catch(() => null));

          if (!seciliBan) {
            return await i.update({
              embeds: [ui.err(MODUL, 'Bu kullanıcının yasağı zaten kaldırılmış görünüyor.')],
              components: [],
            });
          }

          durum.sebep = 'Sebep belirtilmedi';
          return await i.update(onayPaneliOlustur(etkilesim.guildId, seciliBan, durum, banListesi.length > 0));
        }

        if (i.customId === 'unban:listeye_don') {
          seciliBan = null;
          return await i.update(listeGorunumuOlustur(etkilesim.guild, banListesi, sayfa));
        }

        if (i.customId === 'unban:sebep_menu') {
          durum.sebep = i.values[0];
          return await i.update(onayPaneliOlustur(etkilesim.guildId, seciliBan, durum, banListesi.length > 0));
        }

        if (i.customId === 'unban:ozel_sebep') {
          const modalId = `unban:modal:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Yasak Kaldırma Sebebi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('sebep')
                  .setLabel('Kaldırma Sebebi')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(durum.sebep === 'Sebep belirtilmedi' ? '' : durum.sebep)
                  .setPlaceholder('Örn: İtirazı kabul edildi, yasağı kaldırıldı')
                  .setMaxLength(400)
                  .setRequired(true),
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
          durum.sebep = modalYaniti.fields.getTextInputValue('sebep').trim() || 'Sebep belirtilmedi';
          return await modalYaniti.update(
            onayPaneliOlustur(etkilesim.guildId, seciliBan, durum, banListesi.length > 0),
          );
        }

        if (i.customId === 'unban:iptal') {
          toplayici.stop('iptal');
          return await i.update({
            embeds: [ui.info(MODUL, 'Yasak kaldırma işlemi iptal edildi.')],
            components: [],
          });
        }

        if (i.customId === 'unban:onayla') {
          await i.deferUpdate();
          toplayici.stop('tamamlandi');

          const hedefUser = seciliBan.user;

          try {
            await etkilesim.guild.members.unban(
              hedefUser.id,
              `[${etkilesim.user.tag}] ${durum.sebep}`.slice(0, 512),
            );
          } catch (err) {
            console.error('[unban] hata:', err);
            return await etkilesim.editReply({
              embeds: [ui.err(MODUL, `Yasak kaldırılamadı: \`${err.message}\``)],
              components: [],
            });
          }

          try {
            db.prepare('DELETE FROM temp_bans WHERE guild_id = ? AND user_id = ?').run(
              etkilesim.guildId,
              hedefUser.id,
            );
          } catch {
            /* yok say */
          }

          const logEmbed = ui
            .embed(
              MODUL,
              `${E.onay} Kullanıcı Yasağı Kaldırıldı`,
              [
                `│ ${E.member} **Kullanıcı:** <@${hedefUser.id}> (\`${hedefUser.tag}\` • \`${hedefUser.id}\`)`,
                `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
                `│ ${E.kanal} **İşlem Kanalı:** <#${etkilesim.channelId}>`,
                `│ ${E.liste} **Kaldırma Sebebi:** \`${durum.sebep}\``,
              ].join('\n'),
              ui.BRAND.ok,
            )
            .setThumbnail(hedefUser.displayAvatarURL())
            .setFooter({
              text: `© 2026 developed by westina • ${MODUL}`,
              iconURL: etkilesim.client.user.displayAvatarURL(),
            });

          sicilEkle(etkilesim.guildId, hedefUser.id, etkilesim.user.id, 'UNBAN', durum.sebep);
          await modLogGonder(etkilesim.guild, logEmbed, 'cezaLog');

          await etkilesim.editReply({
            embeds: [ui.ok(MODUL, `<@${hedefUser.id}> kullanıcısının yasağı kaldırıldı.`)],
            components: [],
          });
        }
      } catch (hata) {
        console.error('[unban] etkileşim hatası:', hata);
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        const sonGorunum = seciliBan
          ? onayPaneliOlustur(etkilesim.guildId, seciliBan, durum, banListesi.length > 0, true)
          : listeGorunumuOlustur(etkilesim.guild, banListesi, sayfa, true);
        etkilesim.editReply(sonGorunum).catch(() => {});
      }
    });
  },
};
