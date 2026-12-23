// src/commands/kayıt.js
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const {
  kayitAyarGetir,
  modernKart,
  kayitYetkisiVarMi,
  isimFormatla,
  yasakliTagBul,
  isimGecmisiEkle,
  isimGecmisiGetir,
  yetkiliKayitArtir,
} = require('../modules/kayıtManager');
const { modLogGonder } = require('./modlog');
const ui = require('../ui');

const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;

const KALIN_UNLULER = new Set(['a', 'ı', 'o', 'u', 'â', 'î', 'û']);
const INCE_UNLULER = new Set(['e', 'i', 'ö', 'ü']);
const TUM_UNLULER = new Set([...KALIN_UNLULER, ...INCE_UNLULER]);

function sunucuYonelmeEki(sunucuAdi) {
  const temiz = String(sunucuAdi || '').trim();
  if (!temiz) return "'e";

  const sonHarfHam = temiz.slice(-1);
  const sonHarfKucuk = sonHarfHam.toLocaleLowerCase('tr');

  if (/\d/.test(sonHarfKucuk)) {
    const rakamEkleri = {
      0: "'a",
      1: "'e",
      2: "'ye",
      3: "'e",
      4: "'e",
      5: "'e",
      6: "'ya",
      7: "'ye",
      8: "'e",
      9: "'a",
    };
    return rakamEkleri[sonHarfKucuk] || "'e";
  }

  const kelimeler = temiz.split(/\s+/);
  const sonKelime = kelimeler[kelimeler.length - 1];
  const sadeceHarf = sonKelime.replace(/[^A-Za-zÇĞİÖŞÜçğıiöşü]/g, '');
  if (sadeceHarf.length >= 2 && sadeceHarf === sadeceHarf.toLocaleUpperCase('tr')) {
    const kisaltmaSonHarf = sadeceHarf.slice(-1).toLocaleLowerCase('tr');
    const inceHarfler = new Set([
      'c', 'ç', 'e', 'f', 'h', 'i', 'k', 'l', 'm', 'n', 'ö', 'r', 's', 'ş', 't', 'ü', 'v', 'y', 'z',
    ]);
    const inceMi = inceHarfler.has(kisaltmaSonHarf);
    const kaynastirma = TUM_UNLULER.has(kisaltmaSonHarf) ? 'y' : '';
    return `'${kaynastirma}${inceMi ? 'e' : 'a'}`;
  }

  let inceMi = true;
  for (let idx = temiz.length - 1; idx >= 0; idx--) {
    const ch = temiz[idx].toLocaleLowerCase('tr');
    if (TUM_UNLULER.has(ch)) {
      inceMi = INCE_UNLULER.has(ch);
      break;
    }
  }

  const unluIleBitiyor = TUM_UNLULER.has(sonHarfKucuk) || sonHarfKucuk === 'ğ';
  const kaynastirma = unluIleBitiyor ? 'y' : '';
  const ekHarf = inceMi ? 'e' : 'a';

  return `'${kaynastirma}${ekHarf}`;
}

function sunucuyaHitap(sunucuAdi) {
  const ad = String(sunucuAdi || '').trim() || 'Sunucu';
  return `${ad}${sunucuYonelmeEki(ad)}`;
}

async function kanalGetir(guild, kanalId) {
  if (!guild || !kanalId) return null;
  return (
    guild.channels.cache.get(kanalId) ||
    (await guild.channels.fetch(kanalId).catch(() => null))
  );
}

module.exports = {
  category: 'kayit',
  data: new SlashCommandBuilder()
    .setName('kayıt')
    .setDescription('Kayıt kanalında üyeyi etiket veya ID ile kayıt eder')
    .setDMPermission(false)
    .addUserOption((o) =>
      o.setName('kullanici').setDescription('Kayıt edilecek üyeyi etiketle').setRequired(false),
    )
    .addStringOption((o) =>
      o.setName('isim').setDescription('Üyenin ismi').setRequired(false),
    )
    .addIntegerOption((o) =>
      o
        .setName('yas')
        .setDescription('Üyenin yaşı (Sistemde yaş zorunlu ayarlıysa gereklidir)')
        .setMinValue(10)
        .setMaxValue(99)
        .setRequired(false),
    )
    .addStringOption((o) =>
      o.setName('id').setDescription("Kayıt edilecek üyenin Discord ID'si").setRequired(false),
    ),

  async execute(etkilesim) {
    const altBilgiStandart = `${ui.BRAND.footer} • Kayıt Sistemi`;
    const ayar = kayitAyarGetir(etkilesim.guildId);

    if (!ayar?.enabled) {
      const kart = modernKart({
        baslik: `${E.red} Kayıt Sistemi Kapalı`,
        giris: 'Kayıt sistemi şu an devre dışı. Yönetici `/kayıtkur` üzerinden aktif edebilir.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    if (!kayitYetkisiVarMi(etkilesim.member, ayar)) {
      const kart = modernKart({
        baslik: `${E.red} Yetki Yetersiz`,
        giris: 'Bu komutu kullanmak için **Kayıt Yetkilisi** rolüne veya **Rolleri Yönet** yetkisine sahip olmalısın.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    if (!ayar.kayitChannelId) {
      const kart = modernKart({
        baslik: `${E.uyari} Kayıt Kanalı Ayarlanmamış`,
        giris: 'Önce `/kayıtkur` üzerinden bir **Kayıt Kanalı** belirlenmelidir.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    if (etkilesim.channelId !== ayar.kayitChannelId) {
      const kart = modernKart({
        baslik: `${E.uyari} Yanlış Kanal`,
        giris: `Kayıt işlemleri yalnızca <#${ayar.kayitChannelId}> kanalında yapılabilir.`,
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const secilenUser = etkilesim.options.getUser('kullanici');
    const girilenId = etkilesim.options.getString('id')?.trim();
    const hedefId = secilenUser?.id || girilenId;

    if (!hedefId || !/^\d{17,20}$/.test(hedefId)) {
      const kart = modernKart({
        baslik: `${E.red} Geçersiz Kullanıcı`,
        giris: "Kayıt etmek için bir kullanıcı etiketlemeli veya geçerli bir Discord ID'si girmelisin.",
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const hamIsim = etkilesim.options.getString('isim')?.trim() || '';
    const yas = etkilesim.options.getInteger('yas');

    if (ayar.ageRequired && !yas) {
      const ornekIsim = hamIsim || 'Ahmet';
      const kart = modernKart({
        baslik: `${E.uyari} Yaş Bilgisi Zorunlu`,
        giris: `Bu sunucuda kayıt için **yaş** girmek zorunlu. Örnek: \`/kayıt kullanici:@üye isim:${ornekIsim} yas:20\``,
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const hedefUye = await etkilesim.guild.members.fetch(hedefId).catch(() => null);
    if (!hedefUye) {
      const kart = modernKart({
        baslik: `${E.red} Üye Bulunamadı`,
        giris: 'Belirtilen kullanıcı şu anda sunucuda bulunmuyor.',
        altBilgi: altBilgiStandart,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const islenecekIsim = hamIsim || hedefUye.displayName || hedefUye.user.username;
    const yasakliTag = yasakliTagBul(ayar, hedefUye, islenecekIsim);
    if (yasakliTag) {
      const kart = modernKart({
        baslik: `${E.uyari} Yasaklı Tag Tespit Edildi`,
        giris: `<@${hedefUye.id}> kullanıcısının isminde veya profilinde yasaklı tag (\`${yasakliTag}\`) bulunuyor. Tag çıkarılmadan kayıt yapılamaz.`,
        altBilgi: `${ui.BRAND.footer} • Yasaklı Tag Koruması`,
      });
      return etkilesim.reply({ components: [kart], flags: [GIZLI, V2] });
    }

    const yeniIsim = isimFormatla(ayar, islenecekIsim, yas);
    const gecmis = isimGecmisiGetir(etkilesim.guildId, hedefUye.id, 4);

    const gecmisMaddeleri =
      gecmis.length > 0
        ? gecmis.map(
            (g) => `• \`${g.new_name}\` (${g.gender || 'Üye'}) — <t:${Math.floor(g.created_at / 1000)}:d>`,
          )
        : ['• *Bu kullanıcının önceki isim kaydı bulunmuyor.*'];

    const butonSatiri = new ActionRowBuilder();
    if (ayar.mode === 'cinsiyetli') {
      butonSatiri.addComponents(
        new ButtonBuilder()
          .setCustomId('kayit:erkek')
          .setLabel('Erkek Olarak Kaydet')
          .setEmoji(E.male)
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('kayit:kiz')
          .setLabel('Kız Olarak Kaydet')
          .setEmoji(E.female)
          .setStyle(ButtonStyle.Success),
      );
    } else {
      butonSatiri.addComponents(
        new ButtonBuilder()
          .setCustomId('kayit:uye')
          .setLabel('Üye Olarak Kaydet')
          .setEmoji(E.onay)
          .setStyle(ButtonStyle.Success),
      );
    }

    butonSatiri.addComponents(
      new ButtonBuilder()
        .setCustomId('kayit:iptal')
        .setLabel('İptal')
        .setEmoji(E.red)
        .setStyle(ButtonStyle.Secondary),
    );

    const onizlemeKart = modernKart({
      baslik: `${E.westonOnay} Kayıt İşlemi Onayı`,
      giris: `<@${hedefUye.id}> kullanıcısının kayıt bilgilerini kontrol edip aşağıdaki butondan tamamla.`,
      bolumler: [
        {
          baslik: `${E.info} Uygulanacak Bilgiler:`,
          cizgi: true,
          maddeler: [
            `• **Kullanıcı:** <@${hedefUye.id}> (\`${hedefUye.id}\`)`,
            `• **Yeni İsim:** \`${yeniIsim}\``,
            `• **Kayıt Modu:** \`${ayar.mode === 'cinsiyetli' ? 'Cinsiyetli' : 'Cinsiyetsiz'}\``,
          ],
        },
        {
          baslik: `${E.liste} Önceki İsim Geçmişi:`,
          cizgi: false,
          maddeler: gecmisMaddeleri,
        },
      ],
      altBilgi: altBilgiStandart,
      bilesenSatirlari: [butonSatiri],
    });

    const mesaj = await etkilesim.reply({
      components: [onizlemeKart],
      flags: [GIZLI, V2],
      fetchReply: true,
    });

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('kayit:') && i.user.id === etkilesim.user.id,
      time: 60_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'kayit:iptal') {
          toplayici.stop('iptal');
          const iptalKart = modernKart({
            baslik: `${E.red} Kayıt İptal Edildi`,
            giris: `<@${hedefUye.id}> için kayıt işlemi iptal edildi.`,
            altBilgi: altBilgiStandart,
          });
          return await i.update({ components: [iptalKart], flags: V2 });
        }

        await i.deferUpdate();
        toplayici.stop('tamamlandi');

        let verilecekRolId = null;
        let cinsiyetEtiketi = 'Üye';
        let sayacTuru = 'UYE';

        if (i.customId === 'kayit:erkek') {
          verilecekRolId = ayar.erkekRoleId;
          cinsiyetEtiketi = 'Erkek';
          sayacTuru = 'ERKEK';
        } else if (i.customId === 'kayit:kiz') {
          verilecekRolId = ayar.kizRoleId;
          cinsiyetEtiketi = 'Kız';
          sayacTuru = 'KIZ';
        } else {
          verilecekRolId = ayar.uyeRoleId;
          cinsiyetEtiketi = 'Üye';
        }

        if (!verilecekRolId) {
          const hataKart = modernKart({
            baslik: `${E.uyari} Eksik Rol Ayarı`,
            giris: `**${cinsiyetEtiketi}** rolü henüz ayarlanmamış. Yönetici \`/kayıtkur\` panelinden ilgili rolü seçmelidir.`,
            altBilgi: altBilgiStandart,
          });
          return await etkilesim.editReply({ components: [hataKart], flags: V2 });
        }

        const botUye = etkilesim.guild.members.me;
        const verilecekRol =
          etkilesim.guild.roles.cache.get(verilecekRolId) ||
          (await etkilesim.guild.roles.fetch(verilecekRolId).catch(() => null));

        if (!verilecekRol || (botUye && verilecekRol.position >= botUye.roles.highest.position)) {
          const rolSirasiKart = modernKart({
            baslik: `${E.red} Rol Hiyerarşisi Yetersiz`,
            giris: `<@&${verilecekRolId}> rolünü verebilmem için bot rolünün bu rolün üzerinde olması gerekiyor.`,
            altBilgi: altBilgiStandart,
          });
          return await etkilesim.editReply({ components: [rolSirasiKart], flags: V2 });
        }

        const eskiIsim = hedefUye.displayName;

        await hedefUye.setNickname(yeniIsim, `[Kayıt] ${etkilesim.user.tag}`).catch(() => {});

        const yeniRoller = new Set(hedefUye.roles.cache.keys());
        if (ayar.unregisteredRoleId) {
          yeniRoller.delete(ayar.unregisteredRoleId);
        }
        yeniRoller.add(verilecekRolId);

        await hedefUye.roles.set([...yeniRoller], `[Kayıt] ${etkilesim.user.tag}`);

        isimGecmisiEkle(
          etkilesim.guildId,
          hedefUye.id,
          etkilesim.user.id,
          eskiIsim,
          yeniIsim,
          cinsiyetEtiketi,
        );
        yetkiliKayitArtir(etkilesim.guildId, etkilesim.user.id, sayacTuru);

        const basariKart = modernKart({
          baslik: `${E.onay} Kayıt Başarıyla Tamamlandı`,
          giris: `<@${hedefUye.id}> aramıza **${cinsiyetEtiketi}** olarak katıldı!`,
          bolumler: [
            {
              baslik: `${E.liste} Kayıt Özeti:`,
              cizgi: true,
              maddeler: [
                `• **Yeni İsim:** \`${yeniIsim}\``,
                `• **Verilen Rol:** <@&${verilecekRolId}>`,
                `• **Kayıt Eden Yetkili:** <@${etkilesim.user.id}>`,
              ],
            },
          ],
          altBilgi: altBilgiStandart,
        });

        await etkilesim.editReply({ components: [basariKart], flags: V2 });

        if (ayar.sohbetChannelId) {
          const sohbetKanal = await kanalGetir(etkilesim.guild, ayar.sohbetChannelId);
          if (sohbetKanal?.isTextBased?.()) {
            const sohbetKart = modernKart({
              baslik: `👋 ${sunucuyaHitap(etkilesim.guild.name)} Hoş Geldin, ${yeniIsim}!`,
              giris: `<@${hedefUye.id}> aramıza katıldı. Seninle birlikte **${etkilesim.guild.memberCount}** kişi olduk!`,
              kapanis: `Sunucuda keyifli vakit geçirmeni dileriz! ${E.cekilis}`,
              altBilgi: ui.BRAND.footer,
            });
            const sohbetMesaji = await sohbetKanal
              .send({
                components: [sohbetKart],
                flags: V2,
                allowedMentions: { users: [hedefUye.id] },
              })
              .catch(() => null);

            if (sohbetMesaji) {
              const silmeSayaci = setTimeout(() => {
                sohbetMesaji.delete().catch(() => {});
              }, 5_000);
              silmeSayaci.unref?.();
            }
          }
        }

        const logEmbed = ui
          .embed(
            'Kayıt',
            `${E.onay} Üye Kayıt Edildi`,
            [
              `│ ${E.member} **Üye:** <@${hedefUye.id}> (\`${hedefUye.user.tag}\`)`,
              `│ ${E.westonOnay} **Yetkili:** <@${etkilesim.user.id}> (\`${etkilesim.user.tag}\`)`,
              `│ ${E.liste} **Yeni İsim:** \`${yeniIsim}\` (\`${cinsiyetEtiketi}\`)`,
            ].join('\n'),
            ui.BRAND.ok,
          )
          .setFooter({ text: `${ui.BRAND.footer} • Kayıt` });

        await modLogGonder(etkilesim.guild, logEmbed, 'uyeRolLog').catch(() => {});
      } catch (err) {
        console.error('[kayit] hata:', err);
      }
    });

    toplayici.on('end', async (_, sebep) => {
      if (sebep === 'time') {
        const zamanAsimiKart = modernKart({
          baslik: `${E.uyari} Süre Doldu`,
          giris: `<@${hedefUye.id}> için kayıt onay süresi doldu. İşleme devam etmek için \`/kayıt\` komutunu tekrar kullanabilirsin.`,
          altBilgi: altBilgiStandart,
        });
        await etkilesim.editReply({ components: [zamanAsimiKart], flags: V2 }).catch(() => {});
      }
    });
  },
};
