import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { DeviceMemory, Permission, PushDevice } from './push';

const channel = 'default';
const deviceKey = 'push-device';

export const pushDevice: PushDevice = {
  platform: Platform.OS === 'ios' ? 'ios' : 'android',
  async prepare(channelName) {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(channel, {
        name: channelName,
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
  },
  async permission() {
    return (await Notifications.getPermissionsAsync()).status as Permission;
  },
  async ask() {
    return (await Notifications.requestPermissionsAsync()).status as Permission;
  },
  async token() {
    return String((await Notifications.getDevicePushTokenAsync()).data);
  },
};

export function showWhileOpen(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export const deviceMemory: DeviceMemory = {
  read: () => SecureStore.getItemAsync(deviceKey),
  write: (deviceId) => SecureStore.setItemAsync(deviceKey, deviceId),
  clear: () => SecureStore.deleteItemAsync(deviceKey),
};
