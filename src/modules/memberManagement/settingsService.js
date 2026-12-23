
const {
  getConfig,
  replaceConfig,
} = require('../../database');

const DEFAULT_SETTINGS = {
  enabled: true,

  messageTracking: {
    enabled: true,
    excludedChannels: [],
    excludedRoles: [],
  },

  voiceTracking: {
    enabled: true,
    excludedChannels: [],
    excludedRoles: [],
  },

  visibility: {
    mode: 'managers',
    allowedRoles: [],
  },

  reports: {
    enabled: false,
    channelId: null,
    daily: false,
    weekly: false,
    monthly: false,
  },

  // 0 = sınırsız saklama
  retentionDays: 0,
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value)
  );
}

function deepMerge(target, source) {
  const result = clone(target);

  if (!isPlainObject(source)) {
    return result;
  }

  for (const [key, value] of Object.entries(source)) {
    if (isPlainObject(value) && isPlainObject(result[key])) {
      result[key] = deepMerge(result[key], value);
    } else {
      result[key] = clone(value);
    }
  }

  return result;
}

function getSettings(guildId) {
  const savedSettings = getConfig(
    guildId,
    'memberManagement',
    {}
  );

  // Eski yetki tarama ayarını kalıcı olarak temizle.
  if (Object.prototype.hasOwnProperty.call(savedSettings, 'permissionScan')) {
    delete savedSettings.permissionScan;

    replaceConfig(
      guildId,
      'memberManagement',
      savedSettings
    );
  }

  return deepMerge(DEFAULT_SETTINGS, savedSettings);
}

function updateSettings(guildId, changes) {
  const current = getSettings(guildId);

  const updated = deepMerge(current, changes);

  // Yetki tarama ayarının tekrar kaydedilmesini engelle.
  delete updated.permissionScan;

  replaceConfig(
    guildId,
    'memberManagement',
    updated
  );

  return getSettings(guildId);
}

function resetSettings(guildId) {
  replaceConfig(
    guildId,
    'memberManagement',
    clone(DEFAULT_SETTINGS)
  );

  return getSettings(guildId);
}

module.exports = {
  DEFAULT_SETTINGS,
  getSettings,
  updateSettings,
  resetSettings,
};
