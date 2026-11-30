const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const googleMapsApiKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    '';

  const isInstalled = (pkg) => {
    try {
      require.resolve(`${pkg}/package.json`, { paths: [__dirname] });
      return true;
    } catch {
      return false;
    }
  };

  const plugins = [...(config.plugins || [])];

  // 1. Plugin react-native-maps
  if (isInstalled('react-native-maps')) {
    const mapsPluginIndex = plugins.findIndex(
      (plugin) =>
        plugin === 'react-native-maps' ||
        (Array.isArray(plugin) && plugin[0] === 'react-native-maps'),
    );

    const mapsPluginEntry = [
      'react-native-maps',
      {
        androidGoogleMapsApiKey: googleMapsApiKey,
      },
    ];

    if (mapsPluginIndex >= 0) {
      plugins[mapsPluginIndex] = mapsPluginEntry;
    } else {
      plugins.push(mapsPluginEntry);
    }
  }

  // 2. Plugin expo-location
  if (isInstalled('expo-location')) {
    const hasLocationPlugin = plugins.some(
      (plugin) =>
        plugin === 'expo-location' ||
        (Array.isArray(plugin) && plugin[0] === 'expo-location'),
    );

    if (!hasLocationPlugin) {
      plugins.push([
        'expo-location',
        {
          locationWhenInUsePermission:
            'O Mapeei utiliza sua localização para exibir ocorrências próximas na sua região.',
        },
      ]);
    }
  }

  // 3. Plugin expo-notifications
  if (isInstalled('expo-notifications')) {
    const hasNotificationsPlugin = plugins.some(
      (plugin) =>
        plugin === 'expo-notifications' ||
        (Array.isArray(plugin) && plugin[0] === 'expo-notifications'),
    );

    if (!hasNotificationsPlugin) {
      plugins.push([
        'expo-notifications',
        {
          icon: './assets/passeios/logo.png',
          color: '#8D2857',
        },
      ]);
    }
  }

  // 4. Plugin expo-splash-screen
  if (isInstalled('expo-splash-screen')) {
    const hasSplashPlugin = plugins.some(
      (plugin) =>
        plugin === 'expo-splash-screen' ||
        (Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'),
    );

    if (!hasSplashPlugin) {
      plugins.push('expo-splash-screen');
    }
  }

  const googleServicesPath =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(path.resolve(__dirname, 'google-services.json'))
      ? './google-services.json'
      : undefined);

  return {
    ...config,
    android: {
      ...config.android,
      googleServicesFile: googleServicesPath,
      config: {
        ...config.android?.config,
        googleMaps: {
          apiKey: googleMapsApiKey,
        },
      },
    },
    plugins,
  };
};
