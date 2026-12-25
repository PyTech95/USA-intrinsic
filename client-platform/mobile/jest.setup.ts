// Stand-ins for the parts of a phone that do not exist in a test run.
/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock("react-native-reanimated", () => require("react-native-reanimated/mock"));
jest.mock("@react-native-async-storage/async-storage", () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("@react-native-community/netinfo", () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(() => Promise.resolve({ isConnected: true, isInternetReachable: true })),
}));
jest.mock("expo-haptics", () => ({ selectionAsync: jest.fn(), notificationAsync: jest.fn(), impactAsync: jest.fn(), NotificationFeedbackType: { Success: "success", Warning: "warning" }, ImpactFeedbackStyle: { Light: "light" } }));
jest.mock("expo-secure-store", () => {
  const data = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: jest.fn(async (key: string) => data.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => { data.set(key, value); }),
    deleteItemAsync: jest.fn(async (key: string) => { data.delete(key); }),
    __data: data,
  };
});
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true }), useLocalSearchParams: () => ({}) }));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(), setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ status: "undetermined" })), requestPermissionsAsync: jest.fn(async () => ({ status: "denied" })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: "ExponentPushToken[test]" })), getLastNotificationResponseAsync: jest.fn(async () => null),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  AndroidImportance: { HIGH: 4 }, AndroidNotificationVisibility: { PRIVATE: 0 },
}));
jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} }, requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: false })), setAudioModeAsync: jest.fn(async () => null),
  useAudioRecorder: () => ({ uri: null, prepareToRecordAsync: jest.fn(async () => null), record: jest.fn(), stop: jest.fn(async () => null) }),
}));
jest.mock("expo-file-system", () => ({ File: class { static downloadFileAsync = jest.fn(); exists = false; delete = jest.fn(); }, Directory: class {}, Paths: { cache: "cache" } }));
jest.mock("expo-image", () => ({ Image: require("react-native").View }));
jest.mock("expo-image-manipulator", () => ({ manipulateAsync: jest.fn(async (uri: string) => ({ uri })), SaveFormat: { JPEG: "jpeg" } }));
jest.mock("expo-image-picker", () => ({ requestCameraPermissionsAsync: jest.fn(async () => ({ granted: false })), launchCameraAsync: jest.fn(async () => ({ canceled: true })), launchImageLibraryAsync: jest.fn(async () => ({ canceled: true })) }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: true })) }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(async () => false), shareAsync: jest.fn() }));
