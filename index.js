/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import BackgroundFetch from 'react-native-background-fetch';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Geolocation from 'react-native-geolocation-service';

// ─── Timeout wrapper ──────────────────────────────────────────────────────────
// Races any async operation against a hard deadline.
// Prevents Android from force-killing a hung headless task.

const withTimeout = (promise, ms, label) => {
  const timeout = new Promise((_, reject) =>
    setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms
    )
  );
  return Promise.race([promise, timeout]);
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const getCurrentDateTime = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

const reverseGeocode = async (latitude, longitude) => {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`;
    const response = await withTimeout(
      fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'CandidateApp/1.0' },
      }),
      8000,           // ← 8 sec max for address lookup
      'ReverseGeocode'
    );
    if (!response.ok) throw new Error('Geocode failed');
    const data = await response.json();
    const addr = data.address || {};
    return (
      addr.suburb ||
      addr.town ||
      addr.city ||
      addr.village ||
      addr.county ||
      `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`
    );
  } catch {
    return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
  }
};

// ─── Core sync logic ──────────────────────────────────────────────────────────

const performHeadlessLocationSync = (token, loginDetailId) => {
  return new Promise((resolve) => {
    Geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const now = Date.now();
        try {
          const address = await reverseGeocode(latitude, longitude);
          await AsyncStorage.setItem('last_known_location', address);
          await AsyncStorage.setItem('last_location_update', String(now));

          const response = await withTimeout(
            fetch(
              'https://angwfm.vishvin.com/wfms-service/authService/login/userLoginDetails',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  flagId: 4,
                  UserLoginDetailId: parseInt(loginDetailId),
                  RefreshLatitude: latitude,
                  RefreshLongitude: longitude,
                  RefreshedAt: getCurrentDateTime(),
                }),
              }
            ),
            10000,      // ← 10 sec max for API call
            'LocationAPI'
          );

          const data = await response.json();
          const success = data?.status === true;

          await AsyncStorage.setItem('last_sync_time', String(now));
          await AsyncStorage.setItem(
            'last_sync_status',
            success ? 'success' : 'api_error'
          );

          resolve({ success, address });
        } catch (error) {
          await AsyncStorage.setItem('last_sync_status', 'network_error');
          resolve({ success: false, error: error.message });
        }
      },
      async (error) => {
        await AsyncStorage.setItem('last_sync_status', 'location_error');
        resolve({ success: false, error: error.message });
      },
      {
        enableHighAccuracy: false,
        timeout: 15000,   // ← 15 sec max for GPS fix
        maximumAge: 120000,
      }
    );
  });
};

// ─── Headless Task ────────────────────────────────────────────────────────────

const headlessTask = async (event) => {
  const taskId = event.taskId;
  const isTimeout = event.timeout;

  if (isTimeout) {
    console.warn('[HeadlessTask] Android timeout signal:', taskId);
    BackgroundFetch.finish(taskId);
    return;
  }

  console.log('[HeadlessTask] Running:', taskId);

  try {
    const [token, loginDetailId] = await Promise.all([
      AsyncStorage.getItem('auth_token'),
      AsyncStorage.getItem('userLoginDetailId'),
    ]);

    if (!token || !loginDetailId) {
      console.log('[HeadlessTask] No credentials — skipping');
      BackgroundFetch.finish(taskId);
      return;
    }

    const lastSync = await AsyncStorage.getItem('last_sync_time');
    const MIN_GAP_MS = 25 * 60 * 1000;
    if (lastSync && Date.now() - parseInt(lastSync) < MIN_GAP_MS) {
      console.log('[HeadlessTask] Synced recently — skipping');
      BackgroundFetch.finish(taskId);
      return;
    }

    // ↓ Hard 25-second deadline for the entire sync operation
    // Android gives ~30 sec before force-killing — we finish with 5 sec to spare
    const result = await withTimeout(
      performHeadlessLocationSync(token, loginDetailId),
      25000,          // ← 25 sec max for entire sync
      'HeadlessSync'
    );

    console.log('[HeadlessTask] Sync result:', result);

  } catch (error) {
    // Catches both runtime errors AND timeout rejections from withTimeout()
    console.error('[HeadlessTask] Error or timeout:', error.message);
    await AsyncStorage.setItem('last_sync_status', 'timeout_error');
  } finally {
    // CRITICAL — always call finish() or Android penalizes future executions
    BackgroundFetch.finish(taskId);
  }
};

// ─── App & Headless Task Registration ────────────────────────────────────────

AppRegistry.registerComponent(appName, () => App);
BackgroundFetch.registerHeadlessTask(headlessTask);