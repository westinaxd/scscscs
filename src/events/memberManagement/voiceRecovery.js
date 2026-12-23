
const { Events } = require('discord.js');
const {
  recoverVoiceSessions,
} = require('../../modules/memberManagement/voiceTracker');

module.exports = function (client) {
  client.once(Events.ClientReady, () => {
    try {
      recoverVoiceSessions(client);
      console.log('[MemberManagement] Ses oturumları kontrol edildi.');
    } catch (error) {
      console.error('[MemberManagement - VoiceRecovery]', error);
    }
  });
};
