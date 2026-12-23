const { Events } = require('discord.js');
const {
  sunucuDavetleriniYukle,
  davetOlusturuldu,
  davetSilindi,
  uyeGirdi,
  uyeAyrildi,
} = require('../modules/inviteTracker');

module.exports = function registerInviteEvents(client) {
  client.on(Events.GuildCreate, async (guild) => {
    await sunucuDavetleriniYukle(guild);
  });

  client.on(Events.InviteCreate, (invite) => {
    davetOlusturuldu(invite);
  });

  client.on(Events.InviteDelete, (invite) => {
    davetSilindi(invite);
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    await uyeGirdi(member);
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    await uyeAyrildi(member);
  });
};