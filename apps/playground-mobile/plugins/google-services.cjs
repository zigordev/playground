const path = require('node:path');

function googleServices(config) {
  const file = process.env.GOOGLE_SERVICES_FILE;
  if (file === undefined || file === '') {
    return config;
  }
  return { ...config, android: { ...config.android, googleServicesFile: path.resolve(file) } };
}

module.exports = googleServices;
