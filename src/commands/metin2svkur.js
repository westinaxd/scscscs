const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  GuildExplicitContentFilter,
  GuildVerificationLevel,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Metin2 Şablon Kurulum';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;
const SABLON_SUNUCU_ID = '1464338836577456245';

async function botSahibiMi(etkilesim) {
  const envSahip =
    process.env.OWNER_ID ||
    process.env.BOT_OWNER_ID ||
    process.env.SAHIP_ID ||
    '';

  const izinliIdler = envSahip
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (izinliIdler.includes(etkilesim.user.id)) return true;

  if (!etkilesim.client.application?.owner) {
    await etkilesim.client.application?.fetch().catch(() => null);
  }

  const appOwner = etkilesim.client.application?.owner;
  if (!appOwner) return false;

  if ('members' in appOwner) {
    return appOwner.members.has(etkilesim.user.id);
  }
  return appOwner.id === etkilesim.user.id;
}

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

function ilerlemeKarti(client, baslik, adimlar, altNot = null) {
  const kart = ui.kart({
    baslik,
    giris: altNot || 'Kurulum adımları otomatik olarak uygulanıyor, lütfen bekleyin...',
    client,
    bolumler: [
      {
        baslik: `${E.liste} Kurulum Aşamaları`,
        cizgi: true,
        maddeler: adimlar,
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

module.exports = {
  category: 'sahip',
  data: new SlashCommandBuilder()
    .setName('metin2svkur')
    .setDescription('Şablon Metin2 sunucusunu tarayıp topluluk ayarları, rolleri ve kanallarıyla kurar')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async execute(etkilesim) {
    const sahipMi = await botSahibiMi(etkilesim);
    if (!sahipMi) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komut yalnızca **Bot Sahibi** tarafından kullanılabilir.', true),
      );
    }

    const hedefSunucu = etkilesim.guild;
    if (hedefSunucu.id === SABLON_SUNUCU_ID) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Bu komutu şablon sunucunun kendi üzerinde çalıştıramazsın.', true),
      );
    }

    const botUye = hedefSunucu.members.me;
    if (!botUye?.permissions.has(PermissionFlagsBits.Administrator)) {
      return etkilesim.reply(
        ui.kartErr(MODUL, 'Kurulum yapabilmem için bu sunucuda **Yönetici (Administrator)** yetkim olmalı.', true),
      );
    }

    await etkilesim.deferReply({ flags: [GIZLI, V2] });

    const sablonSunucu =
      etkilesim.client.guilds.cache.get(SABLON_SUNUCU_ID) ||
      (await etkilesim.client.guilds.fetch(SABLON_SUNUCU_ID).catch(() => null));

    if (!sablonSunucu) {
      return etkilesim.editReply(
        ui.kartErr(
          MODUL,
          `Şablon sunucuya (\`${SABLON_SUNUCU_ID}\`) erişilemiyor. Botun her iki sunucuda da bulunduğundan emin ol.`,
          true,
        ),
      );
    }

    await sablonSunucu.roles.fetch().catch(() => {});
    await sablonSunucu.channels.fetch().catch(() => {});

    const sablonKurallarKanal = sablonSunucu.rulesChannelId
      ? sablonSunucu.channels.cache.get(sablonSunucu.rulesChannelId)
      : null;
    const sablonGuncellemeKanal = sablonSunucu.publicUpdatesChannelId
      ? sablonSunucu.channels.cache.get(sablonSunucu.publicUpdatesChannelId)
      : null;
    const sablonSistemKanal = sablonSunucu.systemChannelId
      ? sablonSunucu.channels.cache.get(sablonSunucu.systemChannelId)
      : null;
    const sablonAfkKanal = sablonSunucu.afkChannelId
      ? sablonSunucu.channels.cache.get(sablonSunucu.afkChannelId)
      : null;

    const kopyalanacakRolSayisi = sablonSunucu.roles.cache.filter(
      (r) => r.id !== sablonSunucu.id && !r.managed,
    ).size;
    const kopyalanacakKanalSayisi = sablonSunucu.channels.cache.filter(
      (c) => !c.isThread(),
    ).size;

    const butonlar = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`m2kur:onayla:${etkilesim.id}`)
        .setLabel('Onayla ve Sunucuyu Kur')
        .setEmoji(E.onay)
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`m2kur:iptal:${etkilesim.id}`)
        .setLabel('İptal Et')
        .setEmoji(E.red)
        .setStyle(ButtonStyle.Secondary),
    );

    const onayKart = ui.kart({
      baslik: `${E.uyari} Sunucu Sıfırlama ve Şablon Kurulumu`,
      giris: `${E.developer} **Yetkili:** <@${etkilesim.user.id}> • Onayladığında sunucuda **Topluluk (Community)** modu açılacak, mevcut tüm kanallar ve silinebilir roller silinerek şablon birebir kurulacaktır.`,
      client: etkilesim.client,
      bolumler: [
        {
          baslik: `${E.server} Şablon & Hedef Özeti`,
          cizgi: true,
          maddeler: [
            `• **Kaynak Şablon:** \`${sablonSunucu.name}\` (\`${sablonSunucu.id}\`)`,
            `• **Hedef Sunucu:** \`${hedefSunucu.name}\` (\`${hedefSunucu.id}\`)`,
            `• **Kurulacak Rol:** \`${kopyalanacakRolSayisi} adet\` (Renk, perm ve hiyerarşi dahil)`,
            `• **Kurulacak Kanal:** \`${kopyalanacakKanalSayisi} adet\` (Duyuru, Forum, Ses, Metin)`,
          ],
        },
        {
          baslik: `${E.settings} Taranan Sistem & Topluluk Kanalları`,
          cizgi: true,
          maddeler: [
            `• **Kurallar Kanalı:** ${sablonKurallarKanal ? `\`#${sablonKurallarKanal.name}\`` : '`Otomatik belirlenecek`'}`,
            `• **Topluluk Güncelleme:** ${sablonGuncellemeKanal ? `\`#${sablonGuncellemeKanal.name}\`` : '`Otomatik belirlenecek`'}`,
            `• **Sistem Kanalı:** ${sablonSistemKanal ? `\`#${sablonSistemKanal.name}\`` : '`Yok`'} • **AFK Kanalı:** ${sablonAfkKanal ? `\`${sablonAfkKanal.name}\`` : '`Yok`'}`,
          ],
        },
      ],
      altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
      bilesenSatirlari: [butonlar],
    });

    const mesaj = await etkilesim.editReply({
      components: [onayKart],
      flags: [GIZLI, V2],
    });

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.user.id === etkilesim.user.id && i.customId.endsWith(`:${etkilesim.id}`),
      time: 60_000,
      max: 1,
    });

    toplayici.on('collect', async (i) => {
      if (i.customId === `m2kur:iptal:${etkilesim.id}`) {
        return i.update(
          ui.kartInfo(MODUL, 'Şablon kurulum işlemi iptal edildi.', true),
        );
      }

      if (i.customId === `m2kur:onayla:${etkilesim.id}`) {
        const aktifKanalId = i.channelId;

        await i.update(
          ilerlemeKarti(
            etkilesim.client,
            `${E.yenile} Metin2 Şablon Kurulumu Başlatıldı`,
            [
              `• ${E.yenile} **1/5:** Topluluk (Community) ön hazırlığı yapılıyor...`,
              `• ${E.zaman} **2/5:** Mevcut kanalların temizlenmesi bekleniyor`,
              `• ${E.zaman} **3/5:** Rollerin ve hiyerarşinin kurulması bekleniyor`,
              `• ${E.zaman} **4/5:** Kategorilerin ve kanalların oluşturulması bekleniyor`,
              `• ${E.zaman} **5/5:** Sistem kanallarının eşlenmesi bekleniyor`,
            ],
            'İşlem kanal ve rol sayısına göre 15-45 saniye sürebilir.',
          ),
        );

        try {
          // ==========================================
          // ADIM 0: TOPLULUK MODUNU EN BAŞTA AKTİF ET
          // ==========================================
          let geciciKurallar = null;
          let geciciGuncelleme = null;

          if (!hedefSunucu.features.includes('COMMUNITY')) {
            geciciKurallar = await hedefSunucu.channels
              .create({
                name: 'kurallar-hazirlaniyor',
                type: ChannelType.GuildText,
                reason: 'Weston: Topluluk modu ön hazırlığı',
              })
              .catch(() => null);

            geciciGuncelleme = await hedefSunucu.channels
              .create({
                name: 'guncelleme-hazirlaniyor',
                type: ChannelType.GuildText,
                reason: 'Weston: Topluluk modu ön hazırlığı',
              })
              .catch(() => null);

            if (geciciKurallar && geciciGuncelleme) {
              if (hedefSunucu.verificationLevel === GuildVerificationLevel.None) {
                await hedefSunucu
                  .setVerificationLevel(GuildVerificationLevel.Low, 'Weston: Topluluk ön koşulu')
                  .catch(() => {});
              }
              if (hedefSunucu.explicitContentFilter !== GuildExplicitContentFilter.AllMembers) {
                await hedefSunucu
                  .setExplicitContentFilter(
                    GuildExplicitContentFilter.AllMembers,
                    'Weston: Topluluk ön koşulu',
                  )
                  .catch(() => {});
              }

              await hedefSunucu
                .edit({
                  features: [...new Set([...hedefSunucu.features, 'COMMUNITY'])],
                  rulesChannel: geciciKurallar.id,
                  publicUpdatesChannel: geciciGuncelleme.id,
                  preferredLocale: sablonSunucu.preferredLocale || 'tr',
                  reason: 'Weston: Metin2 şablon kurulumu - Topluluk modu açıldı',
                })
                .catch((err) => {
                  console.error('[metin2svkur] Topluluk modu açılamadı:', err.message);
                });
            }
          }

          await etkilesim
            .editReply(
              ilerlemeKarti(etkilesim.client, `${E.yenile} Metin2 Şablon Kurulumu Devam Ediyor`, [
                `• ${E.onay} **1/5:** Topluluk (Community) ayarları aktifleştirildi`,
                `• ${E.yenile} **2/5:** Mevcut kanallar temizleniyor...`,
                `• ${E.zaman} **3/5:** Rollerin ve hiyerarşinin kurulması bekleniyor`,
                `• ${E.zaman} **4/5:** Kategorilerin ve kanalların oluşturulması bekleniyor`,
                `• ${E.zaman} **5/5:** Sistem kanallarının eşlenmesi bekleniyor`,
              ]),
            )
            .catch(() => {});

          // ==========================================
          // ADIM 1: MEVCUT KANALLARI SİL (Aktif kanal ve Topluluk tutucuları hariç)
          // ==========================================
          const geciciTutucuIdler = new Set(
            [aktifKanalId, geciciKurallar?.id, geciciGuncelleme?.id].filter(Boolean),
          );

          await hedefSunucu.channels.fetch();
          for (const [, kanal] of hedefSunucu.channels.cache) {
            if (geciciTutucuIdler.has(kanal.id)) continue;
            await kanal.delete('Weston: Metin2 şablon kurulumu - eski kanal temizliği').catch(() => {});
            await bekle(200);
          }

          await etkilesim
            .editReply(
              ilerlemeKarti(etkilesim.client, `${E.yenile} Metin2 Şablon Kurulumu Devam Ediyor`, [
                `• ${E.onay} **1/5:** Topluluk (Community) ayarları aktifleştirildi`,
                `• ${E.onay} **2/5:** Eski kanallar temizlendi`,
                `• ${E.yenile} **3/5:** Eski roller temizleniyor ve yeni roller kuruluyor...`,
                `• ${E.zaman} **4/5:** Kategorilerin ve kanalların oluşturulması bekleniyor`,
                `• ${E.zaman} **5/5:** Sistem kanallarının eşlenmesi bekleniyor`,
              ]),
            )
            .catch(() => {});

          // ==========================================
          // ADIM 2: MEVCUT ROLLERİ SİL VE YENİ ROLLERİ KUR
          // ==========================================
          await hedefSunucu.roles.fetch();
          const botEnYuksekPos = hedefSunucu.members.me.roles.highest.position;

          for (const [, rol] of hedefSunucu.roles.cache) {
            if (rol.id === hedefSunucu.id || rol.managed || rol.position >= botEnYuksekPos) continue;
            await rol.delete('Weston: Metin2 şablon kurulumu - eski rol temizliği').catch(() => {});
            await bekle(200);
          }

          const rolEslesme = new Map();
          rolEslesme.set(sablonSunucu.id, hedefSunucu.id);

          await hedefSunucu.roles.everyone
            .setPermissions(sablonSunucu.roles.everyone.permissions, 'Weston: @everyone izinleri')
            .catch(() => {});

          const sablonRoller = [...sablonSunucu.roles.cache.values()]
            .filter((r) => r.id !== sablonSunucu.id && !r.managed)
            .sort((a, b) => b.position - a.position);

          const olusturulanRoller = [];

          for (const eskiRol of sablonRoller) {
            const yeniRol = await hedefSunucu.roles
              .create({
                name: eskiRol.name,
                colors: { primaryColor: eskiRol.color },
                hoist: eskiRol.hoist,
                permissions: eskiRol.permissions,
                mentionable: eskiRol.mentionable,
                unicodeEmoji: eskiRol.unicodeEmoji || undefined,
                reason: 'Weston: Metin2 şablon rol kurulumu',
              })
              .catch(() => null);

            if (yeniRol) {
              rolEslesme.set(eskiRol.id, yeniRol.id);
              olusturulanRoller.push({ yeniRol, eskiPos: eskiRol.position });
            }
            await bekle(250);
          }

          if (olusturulanRoller.length > 0) {
            const alttanUste = [...olusturulanRoller].sort((a, b) => a.eskiPos - b.eskiPos);
            const pozisyonListesi = alttanUste.map((item, index) => ({
              role: item.yeniRol.id,
              position: index + 1,
            }));
            await hedefSunucu.roles.setPositions(pozisyonListesi).catch(() => {});
          }

          await etkilesim
            .editReply(
              ilerlemeKarti(etkilesim.client, `${E.yenile} Metin2 Şablon Kurulumu Devam Ediyor`, [
                `• ${E.onay} **1/5:** Topluluk (Community) ayarları aktifleştirildi`,
                `• ${E.onay} **2/5:** Eski kanallar temizlendi`,
                `• ${E.onay} **3/5:** Roller ve hiyerarşi kuruldu (\`${rolEslesme.size - 1} rol\`)`,
                `• ${E.yenile} **4/5:** Kategoriler ve kanallar oluşturuluyor...`,
                `• ${E.zaman} **5/5:** Sistem kanallarının eşlenmesi bekleniyor`,
              ]),
            )
            .catch(() => {});

          const izinleriDonustur = (kanal) => {
            const sonuc = [];
            for (const [, ow] of kanal.permissionOverwrites.cache) {
              if (ow.type === 0) {
                const yeniHedefId = rolEslesme.get(ow.id);
                if (!yeniHedefId) continue;
                sonuc.push({
                  id: yeniHedefId,
                  type: 0,
                  allow: ow.allow.bitfield,
                  deny: ow.deny.bitfield,
                });
              }
            }
            return sonuc;
          };

          // ==========================================
          // ADIM 3: KATEGORİLERİ KUR
          // ==========================================
          const kategoriEslesme = new Map();
          const sablonKategoriler = [...sablonSunucu.channels.cache.values()]
            .filter((c) => c.type === ChannelType.GuildCategory)
            .sort((a, b) => a.position - b.position);

          for (const eskiKat of sablonKategoriler) {
            const yeniKat = await hedefSunucu.channels
              .create({
                name: eskiKat.name,
                type: ChannelType.GuildCategory,
                position: eskiKat.position,
                permissionOverwrites: izinleriDonustur(eskiKat),
                reason: 'Weston: Metin2 şablon kategori kurulumu',
              })
              .catch(() => null);

            if (yeniKat) {
              kategoriEslesme.set(eskiKat.id, yeniKat.id);
            }
            await bekle(250);
          }

          // ==========================================
          // ADIM 4: TÜM KANALLARI KENDİ GERÇEK TÜRLERİYLE KUR
          // ==========================================
          const desteklenenTurler = new Set([
            ChannelType.GuildText,
            ChannelType.GuildVoice,
            ChannelType.GuildAnnouncement,
            ChannelType.GuildStageVoice,
            ChannelType.GuildForum,
          ]);

          const sablonKanallar = [...sablonSunucu.channels.cache.values()]
            .filter((c) => desteklenenTurler.has(c.type))
            .sort((a, b) => a.rawPosition - b.rawPosition);

          const kanalEslesme = new Map();
          let kurulanKanalSayisi = 0;

          for (const eskiKanal of sablonKanallar) {
            let kanalTipi = eskiKanal.type;
            if (
              !hedefSunucu.features.includes('COMMUNITY') &&
              (kanalTipi === ChannelType.GuildAnnouncement || kanalTipi === ChannelType.GuildForum)
            ) {
              kanalTipi = ChannelType.GuildText;
            }

            const kanalAyarlari = {
              name: eskiKanal.name,
              type: kanalTipi,
              parent: eskiKanal.parentId ? kategoriEslesme.get(eskiKanal.parentId) || null : null,
              position: eskiKanal.position,
              permissionOverwrites: izinleriDonustur(eskiKanal),
              reason: 'Weston: Metin2 şablon kanal kurulumu',
            };

            if ('topic' in eskiKanal && eskiKanal.topic) {
              kanalAyarlari.topic = eskiKanal.topic;
            }
            if ('nsfw' in eskiKanal) {
              kanalAyarlari.nsfw = Boolean(eskiKanal.nsfw);
            }
            if ('rateLimitPerUser' in eskiKanal && eskiKanal.rateLimitPerUser) {
              kanalAyarlari.rateLimitPerUser = eskiKanal.rateLimitPerUser;
            }
            if (
              kanalTipi === ChannelType.GuildVoice ||
              kanalTipi === ChannelType.GuildStageVoice
            ) {
              if (eskiKanal.userLimit) kanalAyarlari.userLimit = eskiKanal.userLimit;
              if (eskiKanal.bitrate) {
                const maxBitrate = hedefSunucu.maximumBitrate || 96000;
                kanalAyarlari.bitrate = Math.min(eskiKanal.bitrate, maxBitrate);
              }
              if (eskiKanal.rtcRegion) kanalAyarlari.rtcRegion = eskiKanal.rtcRegion;
            }

            const olusturulan = await hedefSunucu.channels.create(kanalAyarlari).catch(() => null);
            if (olusturulan) {
              kanalEslesme.set(eskiKanal.id, olusturulan.id);
              kurulanKanalSayisi++;
            }
            await bekle(250);
          }

          // ==========================================
          // ADIM 5: TARANAN ÖZEL KANALLARI (KURALLAR, GÜNCELLEME, SİSTEM, AFK) ATA
          // ==========================================
          const kurulanKanallarListesi = [...hedefSunucu.channels.cache.values()].filter(
            (c) => !geciciTutucuIdler.has(c.id),
          );

          const hedefKurallarId =
            (sablonSunucu.rulesChannelId && kanalEslesme.get(sablonSunucu.rulesChannelId)) ||
            kurulanKanallarListesi.find(
              (c) => c.type === ChannelType.GuildText && c.name.toLowerCase().includes('kural'),
            )?.id ||
            kurulanKanallarListesi.find((c) => c.type === ChannelType.GuildText)?.id;

          const hedefGuncellemeId =
            (sablonSunucu.publicUpdatesChannelId &&
              kanalEslesme.get(sablonSunucu.publicUpdatesChannelId)) ||
            kurulanKanallarListesi.find(
              (c) =>
                c.type === ChannelType.GuildText &&
                (c.name.toLowerCase().includes('güncelleme') ||
                  c.name.toLowerCase().includes('guncelleme') ||
                  c.name.toLowerCase().includes('yetkili')),
            )?.id ||
            kurulanKanallarListesi.find(
              (c) => c.type === ChannelType.GuildText && c.id !== hedefKurallarId,
            )?.id ||
            hedefKurallarId;

          const hedefSistemId =
            (sablonSunucu.systemChannelId && kanalEslesme.get(sablonSunucu.systemChannelId)) ||
            null;

          const hedefAfkId =
            (sablonSunucu.afkChannelId && kanalEslesme.get(sablonSunucu.afkChannelId)) ||
            kurulanKanallarListesi.find(
              (c) => c.type === ChannelType.GuildVoice && c.name.toLowerCase().includes('afk'),
            )?.id ||
            null;

          const sunucuAyarGuncelleme = {
            preferredLocale: sablonSunucu.preferredLocale || 'tr',
          };

          if (hedefSunucu.features.includes('COMMUNITY')) {
            if (hedefKurallarId) sunucuAyarGuncelleme.rulesChannel = hedefKurallarId;
            if (hedefGuncellemeId) sunucuAyarGuncelleme.publicUpdatesChannel = hedefGuncellemeId;
          }
          if (hedefSistemId) {
            sunucuAyarGuncelleme.systemChannel = hedefSistemId;
          }
          if (hedefAfkId) {
            sunucuAfkId;
            sunucuAyarGuncelleme.afkChannel = hedefAfkId;
            sunucuAyarGuncelleme.afkTimeout = sablonSunucu.afkTimeout || 300;
          }

          await hedefSunucu
            .edit({
              ...sunucuAyarGuncelleme,
              reason: 'Weston: Taranan sistem ve topluluk kanalları atandı',
            })
            .catch(() => {});

          for (const silinecekId of geciciTutucuIdler) {
            const silinecekKanal = hedefSunucu.channels.cache.get(silinecekId);
            if (silinecekKanal) {
              await silinecekKanal.delete('Weston: Şablon kurulumu tamamlandı').catch(() => {});
              await bekle(200);
            }
          }

          const bildirimKanali =
            (hedefGuncellemeId && hedefSunucu.channels.cache.get(hedefGuncellemeId)) ||
            hedefSunucu.channels.cache.find((c) => c.type === ChannelType.GuildText);

          if (bildirimKanali) {
            const sonucKart = ui.kart({
              baslik: `${E.onay} Metin2 Sunucu Şablonu Başarıyla Kuruldu!`,
              giris: `${E.developer} **Kurulumu Yapan:** <@${etkilesim.user.id}> • Tüm roller, hiyerarşi, izinler ve kanallar şablon sunucuyla birebir eşleştirildi.`,
              client: etkilesim.client,
              bolumler: [
                {
                  baslik: `${E.server} Kurulum İstatistikleri`,
                  cizgi: true,
                  maddeler: [
                    `• **Kaynak Şablon:** \`${sablonSunucu.name}\` (\`${sablonSunucu.id}\`)`,
                    `• **Topluluk Modu:** ${hedefSunucu.features.includes('COMMUNITY') ? `${E.onay} \`Aktif\`` : `${E.uyari} \`Manuel Kontrol\``}`,
                    `• **Kurulan Rol:** \`${rolEslesme.size - 1} adet\` • **Kategori:** \`${kategoriEslesme.size} adet\` • **Kanal:** \`${kurulanKanalSayisi} adet\``,
                  ],
                },
                {
                  baslik: `${E.liste} Atanan Sistem & Topluluk Kanalları`,
                  cizgi: true,
                  maddeler: [
                    `• **Kurallar Kanalı:** ${hedefKurallarId ? `<#${hedefKurallarId}>` : '`Yok`'}`,
                    `• **Topluluk Güncelleme:** ${hedefGuncellemeId ? `<#${hedefGuncellemeId}>` : '`Yok`'}`,
                    `• **Sistem Kanalı:** ${hedefSistemId ? `<#${hedefSistemId}>` : '`Yok`'} • **AFK Kanalı:** ${hedefAfkId ? `<#${hedefAfkId}>` : '`Yok`'}`,
                  ],
                },
              ],
              altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
            });

            await bildirimKanali
              .send({ components: [sonucKart], flags: V2 })
              .catch(() => {});
          }
        } catch (err) {
          console.error('[metin2svkur] kurulum hatası:', err);
          await etkilesim
            .editReply(
              ui.kartErr(MODUL, `Kurulum sırasında beklenmeyen hata oluştu: \`${err.message}\``, true),
            )
            .catch(() => {});
        }
      }
    });

    toplayici.on('end', (_, sebep) => {
      if (sebep === 'time') {
        etkilesim
          .editReply(
            ui.kartInfo(MODUL, 'Onay süresi dolduğu için şablon kurulumu iptal edildi.', true),
          )
          .catch(() => {});
      }
    });
  },
};
