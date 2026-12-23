require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { Client, GatewayIntentBits, Partials, Collection } = require('discord.js');
const { pm2VeSurecDinleyicileriniBagla } = require('./modules/statusManager');
const { registerStatusRoleEvents } = require('./modules/statusRole');

const DURUM_KANAL_ID = process.env.STATUS_CHANNEL_ID || 'KANAL_ID_BURAYA';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [
    Partials.Message,
    Partials.Channel,
    Partials.GuildMember,
  ],
});

pm2VeSurecDinleyicileriniBagla(client, DURUM_KANAL_ID);

function jsDosyalariniBul(klasorYolu) {
  if (!fs.existsSync(klasorYolu)) return [];
  const sonuc = [];

  for (const giris of fs.readdirSync(klasorYolu, { withFileTypes: true })) {
    const tamYol = path.join(klasorYolu, giris.name);
    if (giris.isDirectory()) {
      sonuc.push(...jsDosyalariniBul(tamYol));
    } else if (giris.isFile() && giris.name.endsWith('.js')) {
      sonuc.push(tamYol);
    }
  }

  return sonuc;
}

// Komutları ve varsa kendi etkileşim işleyicilerini otomatik yükle
client.commands = new Collection();
client.etkilesimYoneticileri = [];
const commandsPath = path.join(__dirname, 'commands');

for (const filePath of jsDosyalariniBul(commandsPath)) {
  const command = require(filePath);
  if (command?.data?.name) {
    client.commands.set(command.data.name, command);
  }

  const isleyici =
    command?.etkilesimIsle ||
    command?.automodEtkilesimIsle ||
    command?.hosgeldinEtkilesimIsle ||
    command?.handleInteraction;

  if (typeof isleyici === 'function') {
    const onek = command.etkilesimOneki || `${command.data?.name}:`;
    client.etkilesimYoneticileri.push({ onek, isleyici });
  }
}

// Eventleri otomatik yükle
const eventsPath = path.join(__dirname, 'events');
for (const filePath of jsDosyalariniBul(eventsPath)) {
  const event = require(filePath);
  if (typeof event === 'function') {
    event(client);
  } else if (event?.name && typeof event.execute === 'function') {
    if (event.once) client.once(event.name, (...args) => event.execute(...args));
    else client.on(event.name, (...args) => event.execute(...args));
  }
}

registerStatusRoleEvents(client);

client.login(process.env.TOKEN);
