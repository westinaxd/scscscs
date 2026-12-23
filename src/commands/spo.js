// src/commands/spo.js
const { SlashCommandBuilder } = require('discord.js');
const { spotifyGoster } = require('./spotify');

module.exports = {
  category: 'kullanici',
  hidden: true,
  data: new SlashCommandBuilder()
    .setName('spo')
    .setDescription('Spotify üzerinde şu an dinlenen şarkıyı gösterir (/spotify kısaltması)')
    .setDMPermission(false)
    .addUserOption((opt) =>
      opt
        .setName('kullanıcı')
        .setDescription('Spotify durumu görüntülenecek kullanıcı (Boş bırakırsan kendin)')
        .setRequired(false),
    ),

  async execute(etkilesim) {
    return spotifyGoster(etkilesim);
  },
};
