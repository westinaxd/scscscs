// src/commands/restart.js
const { exec } = require('node:child_process');
const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Sistem';
const GIZLI = MessageFlags.Ephemeral;
const AYRAC = '──────────────────────';
const PM2_APP_ADI = 'weston';

const SECENEKLER = {
  both: {
    etiket: 'İkisini Birden (Deploy + Restart)',
    aciklama: 'Önce npm run deploy çalışır, ardından weston PM2 süreci yeniden başlatılır',
    buton: 'Yükle ve Yeniden Başlat',
    emoji: E.westonOnay,
  },
  restart: {
    etiket: 'Sadece PM2 Yeniden Başlat',
    aciklama: 'Komut yüklemeden yalnızca weston PM2 sürecini yeniden başlatır',
    buton: 'PM2 Yeniden Başlat',
    emoji: E.settings,
  },
  deploy: {
    etiket: 'Sadece Komutları Yükle',
    aciklama: 'Botu yeniden başlatmadan yalnızca npm run deploy çalıştırır',
    buton: 'Komutları Yükle',
    emoji: E.liste,
  },
};

function sahipKontrol(userId) {
  const ham = process.env.OWNER_ID || '';
  const idler = ham
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  return idler.includes(userId);
}

function komutCalistir(komut) {
  return new Promise((resolve, reject) => {
    exec(
      komut,
      { cwd: process.cwd(), windowsHide: true, timeout: 45_000 },
      (hata, stdout, stderr) => {
        if (hata) {
          return reject(new Error((stderr || stdout || hata.message || 'Komut başarısız').trim()));
        }
        resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      },
    );
  });
}

function panelOlustur(etkilesim, seciliMod, devreDisi = false) {
  const aktif = SECENEKLER[seciliMod] || SECENEKLER.both;

  const embed = ui
    .embed(MODUL, null, null, ui.BRAND.color)
    .setAuthor({
      name: `${etkilesim.client.user.username} • Yeniden Başlatma & Deploy`,
      iconURL: etkilesim.client.user.displayAvatarURL(),
    })
    .setDescription(
      [
        `${E.developer} **Bot Sahibi:** <@${etkilesim.user.id}>`,
        `${E.info} Menüden **ikisini birden** veya **tek tek** işlemi seçip onay butonuna basabilirsin.`,
        AYRAC,
      ].join('\n'),
    )
    .addFields(
      {
        name: `${aktif.emoji} Seçili İşlem`,
        value: `│ **${aktif.etiket}**`,
        inline: true,
      },
      {
        name: `${E.settings} Hedef Süreç`,
        value: `│ \`${PM2_APP_ADI}\``,
        inline: true,
      },
      {
        name: `${E.liste} Detay`,
        value: `│ \`${aktif.aciklama}\``,
        inline: false,
      },
    );

  const menu = new StringSelectMenuBuilder()
    .setCustomId('restart:mod_sec')
    .setPlaceholder('İşlem modunu seç (İkisi birden / Tek tek)...')
    .setDisabled(devreDisi)
    .addOptions(
      Object.entries(SECENEKLER).map(([anahtar, sec]) => ({
        label: sec.etiket.slice(0, 100),
        description: sec.aciklama.slice(0, 100),
        value: anahtar,
        emoji: sec.emoji,
        default: seciliMod === anahtar,
      })),
    );

  const butonSatiri = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('restart:onayla')
      .setLabel(aktif.buton.slice(0, 80))
      .setEmoji(E.onay)
      .setStyle(ButtonStyle.Danger)
      .setDisabled(devreDisi),
    new ButtonBuilder()
      .setCustomId('restart:iptal')
      .setLabel('İptal')
      .setEmoji(E.cikis)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(devreDisi),
  );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(menu),
      butonSatiri,
    ],
  };
}

module.exports = {
  category: 'sahip',
  data: new SlashCommandBuilder()
    .setName('restart')
    .setDescription('Komut yükleme ve/veya PM2 yeniden başlatma menüsünü açar')
    .setDMPermission(false),

  async execute(etkilesim) {
    try {
      if (!sahipKontrol(etkilesim.user.id)) {
        return await etkilesim.reply({
          embeds: [ui.err(MODUL, 'Bu komut sadece **Bot Sahibi** (`OWNER_ID`) tarafından kullanılabilir.')],
          flags: GIZLI,
        });
      }

      let seciliMod = 'both';

      await etkilesim.reply({
        ...panelOlustur(etkilesim, seciliMod),
        flags: GIZLI,
      });

      const mesaj = await etkilesim.fetchReply();

      const toplayici = mesaj.createMessageComponentCollector({
        filter: (i) => i.customId.startsWith('restart:') && i.user.id === etkilesim.user.id,
        time: 60_000,
      });

      toplayici.on('collect', async (i) => {
        try {
          if (!sahipKontrol(i.user.id)) {
            return await i.reply({
              embeds: [ui.err(MODUL, 'Bu menüyü sadece bot sahibi kullanabilir.')],
              flags: GIZLI,
            });
          }

          if (i.customId === 'restart:mod_sec') {
            seciliMod = i.values[0];
            return await i.update(panelOlustur(etkilesim, seciliMod));
          }

          if (i.customId === 'restart:iptal') {
            toplayici.stop('iptal');
            return await i.update({
              embeds: [ui.info(MODUL, 'İşlem iptal edildi.')],
              components: [],
            });
          }

          if (i.customId === 'restart:onayla') {
            await i.deferUpdate();
            toplayici.stop('tamamlandi');

            if (seciliMod === 'both' || seciliMod === 'deploy') {
              await etkilesim.editReply({
                embeds: [ui.info(MODUL, 'Slash komutları yükleniyor (`npm run deploy`)...')],
                components: [],
              });
              await komutCalistir('npm run deploy');
            }

            if (seciliMod === 'deploy') {
              await etkilesim.editReply({
                embeds: [ui.ok(MODUL, 'Slash komutları yüklendi.')],
                components: [],
              });
              return;
            }

            await etkilesim.editReply({
              embeds: [
                ui.ok(
                  MODUL,
                  seciliMod === 'both'
                    ? `Komutlar yüklendi; \`${PM2_APP_ADI}\` için PM2 yeniden başlatma tetiklendi.`
                    : `\`${PM2_APP_ADI}\` için PM2 yeniden başlatma tetiklendi.`,
                ),
              ],
              components: [],
            });

            setTimeout(() => {
              exec(`pm2 restart ${PM2_APP_ADI} --update-env`, {
                cwd: process.cwd(),
                windowsHide: true,
              });
            }, 600);
          }
        } catch (err) {
          console.error('[restart] hata:', err);
          await etkilesim
            .editReply({
              embeds: [ui.err(MODUL, `İşlem başarısız: \`${String(err.message || err).slice(0, 350)}\``)],
              components: [],
            })
            .catch(() => {});
        }
      });

      toplayici.on('end', (_, sebep) => {
        if (sebep === 'time') {
          etkilesim.editReply(panelOlustur(etkilesim, seciliMod, true)).catch(() => {});
        }
      });
    } catch (err) {
      console.error('[restart] komut hatası:', err);
      if (!etkilesim.replied && !etkilesim.deferred) {
        await etkilesim
          .reply({
            embeds: [ui.err(MODUL, 'Komut çalıştırılırken bir hata oluştu.')],
            flags: GIZLI,
          })
          .catch(() => {});
      }
    }
  },
};