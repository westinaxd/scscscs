
const { Events } = require('discord.js');
const {
  getTvConfig,
  createTempChannel,
  deleteIfEmpty,
  refreshPanel,
} = require('../modules/tempvoice');

const {
  trackVoiceState,
} = require('../modules/memberManagement/voiceTracker');

module.exports = {
  name: Events.VoiceStateUpdate,

  async execute(oldState, newState) {
    // SES TAKİP TESTİ
    console.log(
      '[VOICE TEST]',
      oldState.member?.user?.tag,
      oldState.channelId,
      '->',
      newState.channelId
    );

    // Üye ses istatistiklerini kaydet
    try {
      trackVoiceState(oldState, newState);
    } catch (err) {
      console.error('[MemberManagement - VoiceStats]', err);
    }

    // TempVoice işlemleri
    if (oldState.channelId === newState.channelId) return;

    try {
      const cfg = getTvConfig(newState.guild.id);
      if (cfg.enabled === false) {
        if (oldState.channel) await deleteIfEmpty(oldState.channel);
        return;
      }

      if (newState.channelId && newState.channelId === cfg.creatorChannelId) {
        await createTempChannel(newState.member);
      } else if (newState.channel) {
        await refreshPanel(newState.channel);
      }

      if (oldState.channel) {
        await deleteIfEmpty(oldState.channel);
      }
    } catch (err) {
      console.error('[TempVoice]', err);
    }
  },
};
