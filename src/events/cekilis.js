const { Events, PermissionFlagsBits, MessageFlags } = require('discord.js');
const {
  cekilisleriGetir,
  cekilisKaydet,
  cekilisKartOlustur,
  cekilisiSonuclandir,
  uyeAktiflikGetir,
} = require('../commands/cekilis');
const ui = require('../ui');

const E = ui.EMOJIS;
const MODUL = 'Çekiliş';
const GIZLI = MessageFlags.Ephemeral;
const V2 = ui.V2_FLAG;

const islemKilidi = new Set();

async function suresiDolanlariKontrolEt(client) {
  const simdi = Date.now();

  for (const [, guild] of client.guilds.cache) {
    const tumu = cekilisleriGetir(guild.id);
    const aktifler = Object.values(tumu).filter((c) => c && !c.ended && c.endAt <= simdi);

    for (const cekilis of aktifler) {
      await cekilisiSonuclandir(guild, cekilis, false).catch((err) => {
        console.error('[cekilis:timer] Sonuçlandırma hatası:', err);
      });
    }
  }
}

module.exports = function registerGiveawayEvents(client) {
  const kontrolInterval = setInterval(() => {
    suresiDolanlariKontrolEt(client).catch(() => {});
  }, 10_000);
  kontrolInterval.unref?.();

  client.once(Events.ClientReady, () => {
    suresiDolanlariKontrolEt(client).catch(() => {});
  });

  client.on(Events.InteractionCreate, async (i) => {
    try {
      if (!i.isButton() || !i.guild) return;
      if (!i.customId.startsWith('cekilis:')) return;

      const [, islem, mesajId] = i.customId.split(':');
      if (!mesajId) return;

      const kilitAnahtari = `${i.guild.id}:${mesajId}:${i.user.id}:${islem}`;
      if (islemKilidi.has(kilitAnahtari)) return;
      islemKilidi.add(kilitAnahtari);

      try {
        const tumu = cekilisleriGetir(i.guild.id);
        const cekilis = tumu[mesajId];

        if (!cekilis) {
          return await i.reply(
            ui.kartErr(MODUL, 'Bu çekiliş veritabanında bulunamadı veya silinmiş.', true),
          );
        }

        // KATILIMCILARI GÖRÜNTÜLE
        if (islem === 'katilimcilar') {
          const liste = Array.isArray(cekilis.participants) ? cekilis.participants : [];
          const onizleme =
            liste.length > 0
              ? liste
                  .slice(0, 35)
                  .map((id, idx) => `\`${idx + 1}.\` <@${id}>`)
                  .join(' • ') + (liste.length > 35 ? `\n*...ve +${liste.length - 35} kişi daha*` : '')
              : '*Henüz kimse katılmamış.*';

          return await i.reply(
            ui.kartYanit(
              {
                client: i.client,
                renk: ui.BRAND.color,
                baslik: `${E.cekilisgif || E.cekilis} Katılımcı Listesi (${liste.length})`,
                giris: `${E.hediyegif || E.cekilis} **${cekilis.prize}** çekilişine katılan üyeler:`,
                bolumler: [
                  {
                    baslik: `${E.liste2} Katılanlar:`,
                    cizgi: true,
                    maddeler: [onizleme],
                  },
                ],
                altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
              },
              true,
            ),
          );
        }

        // ÇEKİLİŞE KATIL / ÇIK (ŞART KONTROLLÜ)
        if (islem === 'katil') {
          if (cekilis.ended || cekilis.endAt <= Date.now()) {
            return await i.reply(
              ui.kartWarn(MODUL, 'Bu çekilişin süresi dolduğu için artık katılım alınmıyor.', true),
            );
          }

          if (!Array.isArray(cekilis.participants)) {
            cekilis.participants = [];
          }

          const zatenKatilmis = cekilis.participants.includes(i.user.id);

          if (!zatenKatilmis) {
            const eksikler = [];

            // 1) Rol şartı
            if (cekilis.requiredRoleId && !i.member?.roles?.cache?.has(cekilis.requiredRoleId)) {
              eksikler.push(
                `• ${E.perm} **Zorunlu Rol:** <@&${cekilis.requiredRoleId}> rolüne sahip değilsin.`,
              );
            }

            // 2) Sunucuda kalma süresi şartı
            const minGun = Number(cekilis.minServerDays) || 0;
            if (minGun > 0 && i.member?.joinedTimestamp) {
              const gecenGun = Math.floor(
                (Date.now() - i.member.joinedTimestamp) / (24 * 60 * 60 * 1000),
              );
              if (gecenGun < minGun) {
                eksikler.push(
                  `• ${E.zaman} **Üyelik Süresi:** En az \`${minGun} gün\` gerekli (Senin: \`${gecenGun} gün\`).`,
                );
              }
            }

            // 3) Mesaj ve Ses aktifliği şartı (topstats veritabanından)
            const minMesaj = Number(cekilis.minMessages) || 0;
            const minSes = Number(cekilis.minVoiceMinutes) || 0;
            if (minMesaj > 0 || minSes > 0) {
              const stat = uyeAktiflikGetir(i.guild.id, i.user.id);
              if (minMesaj > 0 && stat.mesaj < minMesaj) {
                eksikler.push(
                  `• ${E.kod} **Mesaj Şartı:** En az \`${minMesaj.toLocaleString('tr-TR')} mesaj\` gerekli (Senin: \`${stat.mesaj.toLocaleString('tr-TR')}\`).`,
                );
              }
              if (minSes > 0 && stat.sesDakika < minSes) {
                eksikler.push(
                  `• ${E.ses} **Ses Şartı:** En az \`${minSes.toLocaleString('tr-TR')} dakika\` ses aktifliği gerekli (Senin: \`${stat.sesDakika.toLocaleString('tr-TR')} dk\`).`,
                );
              }
            }

            if (eksikler.length > 0) {
              return await i.reply(
                ui.kartYanit(
                  {
                    client: i.client,
                    renk: ui.BRAND.err,
                    baslik: `${E.red} Katılım Şartları Sağlanmadı`,
                    giris: `**${cekilis.prize}** çekilişine katılmak için aşağıdaki şartları tamamlamalısın:`,
                    bolumler: [
                      {
                        baslik: `${E.uyari} Eksik Şartların:`,
                        cizgi: true,
                        maddeler: eksikler,
                      },
                    ],
                    altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
                  },
                  true,
                ),
              );
            }

            cekilis.participants.push(i.user.id);
          } else {
            cekilis.participants = cekilis.participants.filter((id) => id !== i.user.id);
          }

          cekilisKaydet(i.guild.id, cekilis);

          await i.message
            .edit({
              components: cekilisKartOlustur(cekilis, false),
              flags: V2,
              allowedMentions: { parse: [] },
            })
            .catch(() => {});

          return await i.reply(
            zatenKatilmis
              ? ui.kartInfo(MODUL, `**${cekilis.prize}** çekilişinden katılımın geri çekildi.`, true)
              : ui.kartOk(
                  MODUL,
                  `${E.hediyegif || E.cekilis} **${cekilis.prize}** çekilişine başarıyla katıldın! Bol şans!`,
                  true,
                ),
          );
        }

        // YENİDEN ÇEK (REROLL)
        if (islem === 'reroll') {
          if (!i.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
            return await i.reply(
              ui.kartErr(
                MODUL,
                'Çekilişi yeniden çekmek için **Sunucuyu Yönet** yetkisine sahip olmalısın.',
                true,
              ),
            );
          }

          await i.deferReply({ flags: GIZLI });
          await cekilisiSonuclandir(i.guild, cekilis, true);

          const onayKart = ui.kart({
            client: i.client,
            renk: ui.BRAND.ok,
            baslik: `${E.onay} Yeni Kazanan Belirlendi`,
            giris: `${E.cekilisgif || E.cekilis} **${cekilis.prize}** çekilişi için yeniden çekim tamamlandı.`,
            altBilgi: `${ui.BRAND.footer} • ${MODUL}`,
          });

          return await i.editReply({
            components: [onayKart],
            flags: V2,
          });
        }
      } finally {
        islemKilidi.delete(kilitAnahtari);
      }
    } catch (err) {
      console.error('[cekilis:interaction] hata:', err);
    }
  });
};
