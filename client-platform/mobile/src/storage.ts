// Where the app keeps things on the device.
//  - secure: the refresh token and the device id, in the Keychain (iPhone) or Keystore (Android).
//  - store: saved copies of lists for offline reading and the outbox of unsent requests.
// The browser preview for developers keeps tokens in memory only: nothing goes into localStorage.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const memory = new Map<string, string>();
const web = Platform.OS === "web";

export const secure = {
  async get(key: string): Promise<string | null> {
    if (web) return memory.get(key) ?? null;
    try { return await SecureStore.getItemAsync(key); } catch { return null; }
  },
  async set(key: string, value: string): Promise<void> {
    if (web) { memory.set(key, value); return; }
    await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async remove(key: string): Promise<void> {
    if (web) { memory.delete(key); return; }
    try { await SecureStore.deleteItemAsync(key); } catch { /* nothing to remove */ }
  },
};

export const store = {
  async get<T>(key: string): Promise<T | null> {
    try { const raw = await AsyncStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
  },
  async set(key: string, value: unknown): Promise<void> {
    try { await AsyncStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is full or unavailable: the app works without the saved copy */ }
  },
  async remove(key: string): Promise<void> {
    try { await AsyncStorage.removeItem(key); } catch { /* nothing to remove */ }
  },
  /** Remove everything saved for the signed-in person (sign-out, or a different person signs in). */
  async clearUserData(): Promise<void> {
    try { const keys = await AsyncStorage.getAllKeys(); await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith("cache:") || k.startsWith("outbox") || k.startsWith("draft:"))); } catch { /* best effort */ }
  },
};
