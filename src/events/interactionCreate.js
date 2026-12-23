const { Events, MessageFlags } = require('discord.js');
const ui = require('../ui');
const tempvoice = require('../modules/tempvoice');
const ticket = require('../modules/ticket');

let otomatikYoneticilerKuruldu = false;
const otomatikYoneticiler = [];

function yoneticileriHazirla(client) {
  if (otomatikYoneticilerKuruldu || !client?.commands) return;
  otomatikYoneticilerKuruldu = true;

  for (const command of client.commands.values()) {
    const isleyici =
      command?.etkilesimIsle ||
      command?.automodEtkilesimIsle ||
      command?.hosgeldinEtkilesimIsle ||
      command?.handleInteraction;

    if (typeof isleyici === 'function') {
      const onek = command.etkilesimOneki || `${command.data?.name}:`;
      if (onek === 'tv:' || onek === 'ticket:' || onek === 'music:') continue;
      otomatikYoneticiler.push({ onek, isleyici });
    }
  }
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    try {
      yoneticileriHazirla(interaction.client);

      // Slash komutları
      if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (command) await command.execute(interaction);
        return;
      }

      // Autocomplete
      if (interaction.isAutocomplete()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (command?.autocomplete) await command.autocomplete(interaction);
        return;
      }

      // Buton / modal / menü etkileşimleri: customId ön ekine göre yönlendir
      const id = interaction.customId;
      if (id?.startsWith('tv:')) return await tempvoice.handleInteraction(interaction);
      if (id?.startsWith('ticket:')) return await ticket.handleInteraction(interaction);

      if (
        (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) &&
        id
      ) {
        for (const { onek, isleyici } of otomatikYoneticiler) {
          if (id.startsWith(onek)) {
            const islendi = await isleyici(interaction);
            if (islendi !== false) return;
          }
        }
      }
    } catch (err) {
      console.error(err);
      const msg = {
        embeds: [ui.err('Sistem', 'Beklenmeyen bir hata oluştu. Lütfen tekrar dene.')],
        flags: MessageFlags.Ephemeral,
      };
      if (interaction.replied || interaction.deferred) await interaction.followUp(msg).catch(() => {});
      else await interaction.reply(msg).catch(() => {});
    }
  },
};