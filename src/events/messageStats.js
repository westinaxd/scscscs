
const { Events } = require('discord.js');
const { trackMessage } = require('../modules/memberManagement/messageTracker');

module.exports = {
  name: Events.MessageCreate,

  execute(message) {
    try {
      trackMessage(message);
    } catch (error) {
      console.error('[MemberManagement - MessageStats]', error);
    }
  },
};
