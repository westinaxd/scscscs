// src/commands/kayıtkur.js
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const {
  kayitAyarGetir,
  kayitAyarGuncelle,
  modernKart,
  kayitsizKanalIzinleriniAyarla,
  isimFormatla,
} = require('../modules/kayıtManager');
const ui = require('../ui');

const E = ui.EMOJIS;
const GIZLI = MessageFlags.Ephemeral;
const V2 = MessageFlags.IsComponentsV2;

function kurulumPaneliOlustur(guild, ayar, sayfa = 'genel', devreDisi = false, bilgiNotu = null) {
  const ornekIsim = isimFormatla(ayar, 'Mert', ayar.ageRequired ? 20 : null);
  const altBilgiStandart = `${ui.BRAND.footer} • Kayıt Yapılandırma Merkezi`;
  const satirlar = [];

  satirlar.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('kayitkur:sekme_genel')
        .setLabel('Genel & Format')
        .setEmoji(E.settings)
        .setStyle(sayfa === 'genel' ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(devreDisi),
      new ButtonBuilder()
        .setCustomId('kayitkur:sekme_roller')
        .setLabel('Roller')
        .setEmoji(E.member)
        .setStyle(sayfa === 'roller' ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(devreDisi),
      new ButtonBuilder()
        .setCustomId('kayitkur:sekme_yasaklitag')
        .setLabel(`Yasaklı Taglar (${ayar.bannedTags.length})`)
        .setEmoji(E.uyari)
        .setStyle(sayfa === 'yasaklitag' ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(devreDisi),
      new ButtonBuilder()
        .setCustomId('kayitkur:durum_degistir')
        .setLabel(ayar.enabled ? 'Sistem: Açık' : 'Sistem: Kapalı')
        .setEmoji(ayar.enabled ? E.acik : E.kapali)
        .setStyle(ayar.enabled ? ButtonStyle.Success : ButtonStyle.Danger)
        .setDisabled(devreDisi),
    ),
  );

  let bolumler = [];

  if (sayfa === 'genel') {
    bolumler = [
      {
        baslik: `${E.settings} Aktif Yapılandırma:`,
        cizgi: true,
        maddeler: [
          `• **Sistem Durumu:** ${ayar.enabled ? `${E.onay} \`Aktif\`` : `${E.red} \`Devre Dışı\``}`,
          `• **Kayıt Modu:** \`${ayar.mode === 'cinsiyetli' ? 'Cinsiyetli (Erkek / Kız)' : 'Cinsiyetsiz (Tek Üye Rolü)'}\``,
          `• **İsim Düzeni:** \`${ayar.ageRequired ? 'İsim + Yaş' : 'Sadece İsim'}\` • **Sembol:** \`${ayar.separator}\``,
          `• **Sunucu Tagı:** \`${ayar.tag || 'Ayarlanmadı'}\` • **Örnek Görünüm:** \`${ornekIsim}\``,
          `• **Oto Kayıtsız İsmi:** \`${ayar.unregisteredName || 'Değiştirilmez'}\``,
          `• **Kayıt Kanalı:** ${ayar.kayitChannelId ? `<#${ayar.kayitChannelId}>` : '`Ayarlanmadı (Zorunlu)`'}`,
          `• **Sohbet Kanalı:** ${ayar.sohbetChannelId ? `<#${ayar.sohbetChannelId}>` : '`Ayarlanmadı`'}`,
          bilgiNotu ? `• ${E.onay} *${bilgiNotu}*` : null,
        ].filter(Boolean),
      },
    ];

    satirlar.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('kayitkur:mod_degistir')
          .setLabel(`Mod: ${ayar.mode === 'cinsiyetli' ? 'Cinsiyetli' : 'Cinsiyetsiz'}`)
          .setEmoji(E.modFormat)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(devreDisi),
        new ButtonBuilder()
          .setCustomId('kayitkur:yas_degistir')
          .setLabel(`Format: ${ayar.ageRequired ? 'İsim + Yaş' : 'Sadece İsim'}`)
          .setEmoji(E.modFormat2)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(devreDisi),
        new ButtonBuilder()
          .setCustomId('kayitkur:metin_modal')
          .setLabel('Tag / Sembol / Oto-İsim')
          .setEmoji(E.kod)
          .setStyle(ButtonStyle.Primary)
          .setDisabled(devreDisi),
        new ButtonBuilder()
          .setCustomId('kayitkur:sohbet_temizle')
          .setLabel('Sohbet Kanalını Sil')
          .setEmoji(E.trash)
          .setStyle(ButtonStyle.Danger)
          .setDisabled(devreDisi || !ayar.sohbetChannelId),
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('kayitkur:kanal_kayit')
          .setPlaceholder('Kayıt kanalını seç (Sadece burada kayıt yapılabilir)...')
          .setChannelTypes(ChannelType.GuildText)
          .setDisabled(devreDisi),
      ),
      new ActionRowBuilder().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('kayitkur:kanal_sohbet')
          .setPlaceholder('Genel sohbet kanalını seç (Kayıt sonrası hoş geldin)...')
          .setChannelTypes(ChannelType.GuildText)
          .setDisabled(devreDisi),
      ),
    );
  } else if (sayfa === 'roller') {
    bolumler = [
      {
        baslik: `${E.member} Rol Eşleşmeleri:`,
        cizgi: true,
        maddeler: [
          `• **Kayıtsız Rolü:** ${ayar.unregisteredRoleId ? `<@&${ayar.unregisteredRoleId}>` : '`Ayarlanmadı`'}`,
          `• **Kayıt Yetkilisi:** ${ayar.staffRoleId ? `<@&${ayar.staffRoleId}>` : '`Ayarlanmadı`'} *(+ Rolleri Yönet yetkisi)*`,
          ayar.mode === 'cinsiyetli'
            ? `• **Erkek Rolü:** ${ayar.erkekRoleId ? `<@&${ayar.erkekRoleId}>` : '`Ayarlanmadı`'} • **Kız Rolü:** ${ayar.kizRoleId ? `<@&${ayar.kizRoleId}>` : '`Ayarlanmadı`'}`
            : `• **Üye Rolü (Cinsiyetsiz):** ${ayar.uyeRoleId ? `<@&${ayar.uyeRoleId}>` : '`Ayarlanmadı`'}`,
          bilgiNotu ? `• ${E.onay} *${bilgiNotu}*` : null,
        ].filter(Boolean),
      },
    ];

    satirlar.push(
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('kayitkur:rol_kayitsiz')
          .setPlaceholder('1. Kayıtsız rolünü seç (Diğer kanallara okuma kapanır)...')
          .setDisabled(devreDisi),
      ),
      new ActionRowBuilder().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('kayitkur:rol_yetkili')
          .setPlaceholder('2. Kayıt yetkilisi rolünü seç...')
          .setDisabled(devreDisi),
      ),
    );

    if (ayar.mode === 'cinsiyetli') {
      satirlar.push(
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder()
            .setCustomId('kayitkur:rol_erkek')
            .setPlaceholder('3. Erkek üye rolünü seç...')
            .setDisabled(devreDisi),
        ),
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder()
            .setCustomId('kayitkur:rol_kiz')
            .setPlaceholder('4. Kız üye rolünü seç...')
            .setDisabled(devreDisi),
        ),
      );
    } else {
      satirlar.push(
        new ActionRowBuilder().addComponents(
          new RoleSelectMenuBuilder()
            .setCustomId('kayitkur:rol_uye')
            .setPlaceholder('3. Kayıtlı üye rolünü seç...')
            .setDisabled(devreDisi),
        ),
      );
    }
  } else if (sayfa === 'yasaklitag') {
    const tagListesi =
      ayar.bannedTags.length > 0
        ? ayar.bannedTags.map((t) => `\`${t}\``).join(', ')
        : '*Henüz yasaklı tag eklenmemiş.*';

    bolumler = [
      {
        baslik: `${E.uyari} Yasaklı Tag Koruma Ayarları:`,
        cizgi: true,
        maddeler: [
          `• **Otomatik Karantina (Jail):** ${ayar.yasakliTagOtoJail ? `${E.onay} \`Açık (Sunucuya girince direkt Jail)\`` : `${E.red} \`Kapalı (Sadece kaydı engeller)\``}`,
          `• **Yasaklı Taglar:** ${tagListesi}`,
          bilgiNotu ? `• ${E.onay} *${bilgiNotu}*` : null,
        ].filter(Boolean),
      },
    ];

    satirlar.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('kayitkur:yasaklitag_modal')
          .setLabel('Yasaklı Tag Ekle / Çıkar')
          .setEmoji(E.arti)
          .setStyle(ButtonStyle.Primary)
          .setDisabled(devreDisi),
        new ButtonBuilder()
          .setCustomId('kayitkur:yasaklitag_otojail')
          .setLabel(`Oto-Jail: ${ayar.yasakliTagOtoJail ? 'Açık' : 'Kapalı'}`)
          .setEmoji(E.uyari)
          .setStyle(ayar.yasakliTagOtoJail ? ButtonStyle.Danger : ButtonStyle.Secondary)
          .setDisabled(devreDisi),
      ),
    );
  }

  const kart = modernKart({
    baslik: `${E.westonOnay} ${guild.name} • Kayıt Sistemi Kontrol Paneli`,
    giris: 'Kayıt türünü, isim-yaş formatını, tagları ve rolleri buradan yönetebilirsin.',
    bolumler,
    altBilgi: altBilgiStandart,
    bilesenSatirlari: satirlar,
  });

  return {
    components: [kart],
    flags: [GIZLI, V2],
  };
}

module.exports = {
  category: 'kayit',
  data: new SlashCommandBuilder()
    .setName('kayıtkur')
    .setDescription('Tam özelleştirilebilir kayıt sistemini kurar ve yapılandırır')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async execute(etkilesim) {
    const altBilgiSistem = `${ui.BRAND.footer} • Kayıt Sistemi`;

    if (!etkilesim.member?.permissions?.has(PermissionFlagsBits.Administrator)) {
      const hataKart = modernKart({
        baslik: `${E.red} Yetki Yetersiz`,
        giris: 'Bu paneli yalnızca **Yönetici** yetkisine sahip kişiler açabilir.',
        altBilgi: altBilgiSistem,
      });
      return etkilesim.reply({ components: [hataKart], flags: [GIZLI, V2] });
    }

    let aktifSekme = 'genel';
    let ayar = kayitAyarGetir(etkilesim.guildId);

    const mesaj = await etkilesim.reply({
      ...kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme),
      fetchReply: true,
    });

    const toplayici = mesaj.createMessageComponentCollector({
      filter: (i) => i.customId.startsWith('kayitkur:') && i.user.id === etkilesim.user.id,
      time: 300_000,
    });

    toplayici.on('collect', async (i) => {
      try {
        if (i.customId === 'kayitkur:sekme_genel') {
          aktifSekme = 'genel';
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:sekme_roller') {
          aktifSekme = 'roller';
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:sekme_yasaklitag') {
          aktifSekme = 'yasaklitag';
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }

        if (i.customId === 'kayitkur:durum_degistir') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { enabled: !ayar.enabled });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:mod_degistir') {
          const yeniMod = ayar.mode === 'cinsiyetli' ? 'cinsiyetsiz' : 'cinsiyetli';
          ayar = kayitAyarGuncelle(etkilesim.guildId, { mode: yeniMod });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:yas_degistir') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { ageRequired: !ayar.ageRequired });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:yasaklitag_otojail') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { yasakliTagOtoJail: !ayar.yasakliTagOtoJail });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:sohbet_temizle') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { sohbetChannelId: null });
          return await i.update(
            kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme, false, 'Sohbet kanalı kaldırıldı.'),
          );
        }

        if (i.customId === 'kayitkur:rol_kayitsiz') {
          await i.deferUpdate();
          const secilenRolId = i.values[0];
          ayar = kayitAyarGuncelle(etkilesim.guildId, { unregisteredRoleId: secilenRolId });
          const kapatilan = await kayitsizKanalIzinleriniAyarla(
            etkilesim.guild,
            secilenRolId,
            ayar.kayitChannelId,
          );
          return await etkilesim.editReply(
            kurulumPaneliOlustur(
              etkilesim.guild,
              ayar,
              aktifSekme,
              false,
              `Kayıtsız rolünün kayıt kanalı dışındaki (${kapatilan}) kanalda okuma izni kapatıldı.`,
            ),
          );
        }

        if (i.customId === 'kayitkur:rol_yetkili') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { staffRoleId: i.values[0] });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:rol_erkek') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { erkekRoleId: i.values[0] });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:rol_kiz') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { kizRoleId: i.values[0] });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }
        if (i.customId === 'kayitkur:rol_uye') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { uyeRoleId: i.values[0] });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }

        if (i.customId === 'kayitkur:kanal_kayit') {
          await i.deferUpdate();
          const secilenKanalId = i.values[0];
          ayar = kayitAyarGuncelle(etkilesim.guildId, { kayitChannelId: secilenKanalId });
          let not = 'Kayıt kanalı güncellendi.';
          if (ayar.unregisteredRoleId) {
            await kayitsizKanalIzinleriniAyarla(
              etkilesim.guild,
              ayar.unregisteredRoleId,
              secilenKanalId,
            );
            not = 'Kayıt kanalı güncellendi ve kayıtsız rolü izinleri senkronize edildi.';
          }
          return await etkilesim.editReply(
            kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme, false, not),
          );
        }

        if (i.customId === 'kayitkur:kanal_sohbet') {
          ayar = kayitAyarGuncelle(etkilesim.guildId, { sohbetChannelId: i.values[0] });
          return await i.update(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme));
        }

        if (i.customId === 'kayitkur:metin_modal') {
          const modalId = `kayitkur:metin:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Tag & İsim Formatı Ayarları')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('tag')
                  .setLabel('Sunucu Tagı (Boş bırakılırsa tag eklenmez)')
                  .setStyle(TextInputStyle.Short)
                  .setValue(ayar.tag || '')
                  .setPlaceholder('Örn: ★ veya ZMB')
                  .setMaxLength(10)
                  .setRequired(false),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('separator')
                  .setLabel('İsim ve Yaş Arası Sembol (Örn: | , • , ・ , -)')
                  .setStyle(TextInputStyle.Short)
                  .setValue(ayar.separator || '|')
                  .setPlaceholder('|')
                  .setMaxLength(5)
                  .setRequired(true),
              ),
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('unregistered_name')
                  .setLabel('Oto-İsim (Örn: Kayıtsız veya Kayıtsız | {username})')
                  .setStyle(TextInputStyle.Short)
                  .setValue(ayar.unregisteredName || '')
                  .setPlaceholder('Boş bırakılırsa değişmez')
                  .setMaxLength(32)
                  .setRequired(false),
              ),
            );

          await i.showModal(modal);
          const yanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
              time: 90_000,
            })
            .catch(() => null);

          if (!yanit) return;

          const tag = yanit.fields.getTextInputValue('tag').trim();
          const separator = yanit.fields.getTextInputValue('separator').trim() || '|';
          const unregisteredName = yanit.fields.getTextInputValue('unregistered_name').trim();

          ayar = kayitAyarGuncelle(etkilesim.guildId, { tag, separator, unregisteredName });
          return await yanit.update(
            kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme, false, 'Format ayarları kaydedildi.'),
          );
        }

        if (i.customId === 'kayitkur:yasaklitag_modal') {
          const modalId = `kayitkur:ytag:${Date.now()}`;
          const modal = new ModalBuilder()
            .setCustomId(modalId)
            .setTitle('Yasaklı Tag Yönetimi')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                  .setCustomId('yasakli_taglar')
                  .setLabel('Yasaklı Taglar (Virgülle ayırarak yaz)')
                  .setStyle(TextInputStyle.Paragraph)
                  .setValue(ayar.bannedTags.join(', '))
                  .setPlaceholder('Örn: 1903, ⸸, 么 (Temizlemek için boş bırak)')
                  .setMaxLength(500)
                  .setRequired(false),
              ),
            );

          await i.showModal(modal);
          const yanit = await i
            .awaitModalSubmit({
              filter: (m) => m.customId === modalId && m.user.id === etkilesim.user.id,
              time: 90_000,
            })
            .catch(() => null);

          if (!yanit) return;

          const ham = yanit.fields.getTextInputValue('yasakli_taglar');
          const liste = [
            ...new Set(
              ham
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            ),
          ];

          ayar = kayitAyarGuncelle(etkilesim.guildId, { bannedTags: liste });
          return await yanit.update(
            kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme, false, 'Yasaklı tag listesi güncellendi.'),
          );
        }
      } catch (err) {
        console.error('[kayitkur] etkileşim hatası:', err);
      }
    });

    toplayici.on('end', () => {
      etkilesim
        .editReply(kurulumPaneliOlustur(etkilesim.guild, ayar, aktifSekme, true))
        .catch(() => {});
    });
  },
};
