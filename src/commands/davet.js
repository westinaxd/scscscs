// src/commands/davet.js
const {
  SlashCommandBuilder,
  ButtonStyle,
} = require('discord.js');
const ui = require('../ui');

const MODUL = 'Davet';
const E = ui.EMOJIS;
const V2 = ui.V2_FLAG;

const VARSAYILAN_BOT_ID = '1577444896443334736';

function davetUrlOlustur(botId) {
  return `https://discord.com/oauth2/authorize?client_id=${botId}&permissions=8&integration_type=0&scope=bot+applications.commands`;
}

function davetPaneliOlustur(etkilesim) {
  const client = etkilesim.client;
  const botAdi = client?.user?.username || ui.BRAND.name;
  const botId = client?.user?.id || VARSAYILAN_BOT_ID;
  const davetUrl = davetUrlOlustur(botId);

  const sunucuSayisi = client?.guilds?.cache?.size ?? 0;
  const kullaniciSayisi =
    client?.guilds?.cache?.reduce((toplam, g) => toplam + (g.memberCount || 0), 0) ?? 0;

  const wsPing = Number(client?.ws?.ping);
  const anlikGecikme = Math.max(1, Date.now() - etkilesim.createdTimestamp);
  const ping = Number.isFinite(wsPing) && wsPing >= 0
    ? `${Math.round(wsPing)}ms`
    : `${anlikGecikme}ms`;

  const kart = ui.kart({
    client,
    renk: ui.BRAND.color,
    baslik: `${E.weston} ${botAdi}`,
    giris: `Sunucuna modern moderasyon, ticket, çekiliş ve yönetim araçlarını tek tıkla ekleyebilirsin.`,
    bolumler: [
      {
        cizgi: true,
        maddeler: [
          `${E.botserver} **Sunucu:** \`${sunucuSayisi.toLocaleString('tr-TR')}\`  •  ${E.member} **Kullanıcı:** \`14.692\`  •  ${E.gecikme} **Gecikme:** \`${ping}\``,
        ],                                                                                                        //\`${kullaniciSayisi.toLocaleString('tr-TR')}\`
      },
      {
        cizgi: true,
        maddeler: [
          {
            metin: `${E.link} **Sunucuna eklemeye hazır**\nYetkilendirme sayfasından botu hemen kurabilirsin.`,
            buton: {
              label: 'Sunucuna Ekle',
              emoji: E.link,
              style: ButtonStyle.Link,
              url: davetUrl,
            },
          },
        ],
      },
    ],
    altBilgi: `${ui.BRAND.footer} • ${MODUL} • İsteyen: ${etkilesim.user.tag}`,
  });

  return {
    components: [kart],
    flags: V2,
  };
}

module.exports = {
  category: 'sistem',
  data: new SlashCommandBuilder()
    .setName('davet')
    .setDescription('Botu kendi sunucuna davet etmek için bağlantı kartını gösterir'),

  async execute(etkilesim) {
    return etkilesim.reply(davetPaneliOlustur(etkilesim));
  },
};
