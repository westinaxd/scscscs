// src/events/kayit.js
const { Events } = require('discord.js');
const { kayitAyarGetir, modernKart, yasakliTagBul } = require('../modules/kayıtManager');
const { jailMember } = require('../modules/jailManager');
const ui = require('../ui');

const E = ui.EMOJIS;
const V2 = 1 << 15; // MessageFlags.IsComponentsV2

function yonelmeEkiGetir(metin) {
  if (!metin) return "'e";

  // Emoji, sembol ve noktalama işaretlerini sondan temizle
  const temiz = String(metin)
    .replace(/<a?:[^:]+:\d+>/g, '')
    .replace(/[^a-zA-ZçğıöşüÇĞIİÖŞÜ0-9]+$/g, '')
    .trim();

  if (!temiz) return "'e";

  const kalinUnluler = ['a', 'ı', 'o', 'u'];
  const inceUnluler = ['e', 'i', 'ö', 'ü'];
  const tumUnluler = [...kalinUnluler, ...inceUnluler];

  // Sonu rakamla bitiyorsa okunuşa göre ünlü belirle
  const rakamSonlari = {
    '0': { unlu: 'ı', unluIleBiter: false }, // sıfır -> 'a
    '1': { unlu: 'i', unluIleBiter: false }, // bir -> 'e
    '2': { unlu: 'i', unluIleBiter: true },  // iki -> 'ye
    '3': { unlu: 'ü', unluIleBiter: false }, // üç -> 'e
    '4': { unlu: 'ö', unluIleBiter: false }, // dört -> 'e
    '5': { unlu: 'e', unluIleBiter: false }, // beş -> 'e
    '6': { unlu: 'ı', unluIleBiter: true },  // altı -> 'ya
    '7': { unlu: 'i', unluIleBiter: true },  // yedi -> 'ye
    '8': { unlu: 'i', unluIleBiter: false }, // sekiz -> 'e
    '9': { unlu: 'u', unluIleBiter: false }, // dokuz -> 'a
  };

  const sonKarakter = temiz.slice(-1);
  if (rakamSonlari[sonKarakter]) {
    // 10, 20, 30, 40, 50, 60, 70, 80, 90, 100 kontrolü
    if (temiz.endsWith('00')) return "'e"; // yüz -> 'e
    if (temiz.endsWith('10')) return "'a"; // on -> 'a
    if (temiz.endsWith('20')) return "'ye"; // yirmi -> 'ye
    if (temiz.endsWith('30')) return "'a"; // otuz -> 'a
    if (temiz.endsWith('40')) return "'a"; // kırk -> 'a
    if (temiz.endsWith('50')) return "'ye"; // elli -> 'ye
    if (temiz.endsWith('60')) return "'a"; // altmış -> 'a
    if (temiz.endsWith('70')) return "'e"; // yetmiş -> 'e
    if (temiz.endsWith('80')) return "'e"; // seksen -> 'e
    if (temiz.endsWith('90')) return "'a"; // doksan -> 'a

    const { unlu, unluIleBiter } = rakamSonlari[sonKarakter];
    const kalinMi = kalinUnluler.includes(unlu);
    return `${unluIleBiter ? "'y" : "'"}${kalinMi ? 'a' : 'e'}`;
  }

  // Son kelimeyi alıp küçük harfe çevir
  const sonKelime = temiz.split(/\s+/).pop().toLocaleLowerCase('tr-TR');
  const harfler = [...sonKelime];
  const sonHarf = harfler[harfler.length - 1];

  // Harf içermeyen veya kısaltma (TR, VIP, DC vb.) kontrolü
  let sonUnlu = null;
  for (let i = harfler.length - 1; i >= 0; i--) {
    if (tumUnluler.includes(harfler[i])) {
      sonUnlu = harfler[i];
      break;
    }
  }

  // Kelimede hiç ünlü yoksa (ör: TR, DC, VIP, KBG) son harfin Türkçe okunuşuna bak
  if (!sonUnlu) {
    const kalinOkunanHarfler = ['a', 'ı', 'k', 'o', 'u']; // ka -> 'ya
    if (sonHarf === 'k') return "'ya";
    return kalinOkunanHarfler.includes(sonHarf) ? "'a" : "'e";
  }

  const unluIleBiter = tumUnluler.includes(sonHarf);
  const kalinMi = kalinUnluler.includes(sonUnlu);

  return `${unluIleBiter ? "'y" : "'"}${kalinMi ? 'a' : 'e'}`;
}

module.exports = function registerKayitEvents(client) {
  client.on(Events.GuildMemberAdd, async (member) => {
    try {
      if (member.user.bot) return;
      const ayar = kayitAyarGetir(member.guild.id);
      if (!ayar.enabled) return;

      // 1. Yasaklı Tag Kontrolü
      const yasakliTag = yasakliTagBul(ayar, member);
      if (yasakliTag) {
        if (ayar.yasakliTagOtoJail) {
          await jailMember({
            guild: member.guild,
            targetMember: member,
            moderatorUser: client.user,
            reason: `Yasaklı Tag (${yasakliTag})`,
            sureMs: null,
            sureEtiket: 'Kalıcı (Tag Çıkarılana Kadar)',
            kanalId: ayar.kayitChannelId,
          }).catch(() => {});
          return;
        }

        if (ayar.kayitChannelId) {
          const kanal = member.guild.channels.cache.get(ayar.kayitChannelId);
          if (kanal) {
            const uyariKart = modernKart({
              baslik: `${E.uyari} Yasaklı Tag Uyarısı!`,
              giris: `<@${member.id}> sunucuya katıldı ancak isminde yasaklı tag (\`${yasakliTag}\`) tespit edildi.`,
              bolumler: [
                {
                  baslik: `${E.info} Bilmen Gerekenler:`,
                  cizgi: false,
                  maddeler: [
                    `• Kayıt olabilmen için kullanıcı adındaki \`${yasakliTag}\` tagını kaldırman gerekiyor.`,
                    `• Tagı kaldırdıktan sonra kayıt yetkililerine bilgi verebilirsin.`,
                  ],
                },
              ],
              altBilgi: `${ui.BRAND.footer} • Yasaklı Tag Koruması`,
            });
            await kanal.send({ components: [uyariKart], flags: V2 }).catch(() => {});
          }
        }
        return;
      }

      // 2. Normal Yeni Üye: Kayıtsız Rolü + Oto İsim
      if (ayar.unregisteredRoleId) {
        await member.roles.add(ayar.unregisteredRoleId, 'Weston: Yeni üye kayıtsız rolü').catch(() => {});
      }
      if (ayar.unregisteredName) {
        await member.setNickname(ayar.unregisteredName).catch(() => {});
      }

      // 3. Kayıt Kanalına Modern Hoş Geldin Kartı
      if (ayar.kayitChannelId) {
        const kayitKanal = member.guild.channels.cache.get(ayar.kayitChannelId);
        if (kayitKanal) {
          const kurulusTs = Math.floor(member.user.createdTimestamp / 1000);
          const guvenliMi = Date.now() - member.user.createdTimestamp > 7 * 24 * 60 * 60 * 1000;
          const sunucuEki = yonelmeEkiGetir(member.guild.name);

          const hosGeldinKart = modernKart({
            baslik: `👋 ${member.guild.name}${sunucuEki} Hoş Geldin, ${member.user.username}!`,
            giris: `Aramıza hoş geldin <@${member.id}>! Seninle birlikte **${member.guild.memberCount}** üyeye ulaştık.`,
            bolumler: [
              {
                baslik: `📌 Bilmen Gerekenler:`,
                cizgi: false,
                maddeler: [
                  `• **Hesap Kuruluşu:** <t:${kurulusTs}:F> (<t:${kurulusTs}:R>)`,
                  `• **Güvenlik Durumu:** ${guvenliMi ? `${E.onay} \`Güvenli Hesap\`` : `${E.uyari} \`Yeni Hesap (Şüpheli)\``}`,
                  `• **Kayıt Formatı:** \`${ayar.ageRequired ? `İsim ${ayar.separator} Yaş` : 'Sadece İsim'}\``,
                  ayar.staffRoleId ? `• Kayıt olmak için <@&${ayar.staffRoleId}> yetkililerini bekleyebilirsin.` : null,
                ].filter(Boolean),
              },
            ],
            kapanis: `Sunucuda keyifli vakit geçirmeni dileriz! ${E.cekilis}`,
            altBilgi: ui.BRAND.footer,
          });

          await kayitKanal.send({ components: [hosGeldinKart], flags: V2 }).catch(() => {});
        }
      }
    } catch (err) {
      console.error('[kayit:guildMemberAdd] hata:', err);
    }
  });
};