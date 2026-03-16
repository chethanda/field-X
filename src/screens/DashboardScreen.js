import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  PermissionsAndroid,
  Alert,
  AppState,
  Image,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "react-native-vector-icons/Ionicons";
import Geolocation from "react-native-geolocation-service";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import BackgroundFetch from "react-native-background-fetch";

const CANDIDATE_KPI_API =
  "https://angwfm.vishvin.com/wfms-service/candidateList/candidateKpi";
const ACTIVITY_API =
  "https://angwfm.vishvin.com/wfms-service/authService/login/userLoginDetails";

// ─── Utilities ────────────────────────────────────────────────────────────────

const getFormattedTime = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const getCurrentDateTime = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
};

const reverseGeocode = async (latitude, longitude) => {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`;
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timeout")), 8000)
    );
    const response = await Promise.race([
      fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "CandidateApp/1.0" },
      }),
      timeout,
    ]);
    if (!response.ok) throw new Error("Geocode failed");
    const data = await response.json();
    const addr = data.address || {};
    const name =
      addr.suburb ||
      addr.town ||
      addr.city ||
      addr.village ||
      addr.county ||
      "";
    if (name) return name.trim();
    if (data.display_name) {
      const parts = data.display_name.split(",");
      if (parts.length >= 2) return parts[1].trim();
    }
    return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
  } catch {
    return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
  }
};

// ─── Component ────────────────────────────────────────────────────────────────

const DashboardScreen = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const {
    username = "Guest",
    loginTime = "--:--",
    loginLocation = "Unknown",
    token = null,
    userId = null,
    userEmail = null,
    userLoginDetailId = null,
  } = route.params || {};

  // ── State
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewRefreshing, setOverviewRefreshing] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [currentLocation, setCurrentLocation] = useState(loginLocation);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState("--:--");
  const [syncStatus, setSyncStatus] = useState("Idle");
  const [loginDetailId, setLoginDetailId] = useState(userLoginDetailId);
  const [stats, setStats] = useState({
    total_candidates: 0,
    uploaded_this_month: 0,
    uploaded_today: 0,
    onboarded: 0,
  });

  // ── Refs
  const appStateRef = useRef(AppState.currentState);
  const foregroundTimerRef = useRef(null);
  const FOREGROUND_SYNC_INTERVAL = 30 * 60 * 1000; // 30 minutes

  const activityOptions = ["Add Candidate", "Marketing", "Mobilisation"];

  // ─── Core: send location to API ───────────────────────────────────────────

  const sendRefreshLocation = useCallback(
    async (latitude, longitude, detailId) => {
      const id = detailId || loginDetailId;
      if (!id) return false;
      try {
        const response = await axios.post(
          ACTIVITY_API,
          {
            flagId: 4,
            UserLoginDetailId: parseInt(id),
            RefreshLatitude: latitude,
            RefreshLongitude: longitude,
            RefreshedAt: getCurrentDateTime(),
          },
          {
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
          }
        );
        return response.data?.status === true;
      } catch {
        return false;
      }
    },
    [loginDetailId, token]
  );

  // ─── Core: perform a full location sync ───────────────────────────────────

  const performLocationSync = useCallback(
    (detailId) => {
      return new Promise((resolve) => {
        Geolocation.getCurrentPosition(
          async (position) => {
            const { latitude, longitude } = position.coords;
            const now = Date.now();
            try {
              const address = await reverseGeocode(latitude, longitude);
              await AsyncStorage.setItem("last_known_location", address);
              await AsyncStorage.setItem("last_location_update", String(now));

              const success = await sendRefreshLocation(latitude, longitude, detailId);

              if (success) {
                await AsyncStorage.setItem("last_sync_time", String(now));
                await AsyncStorage.setItem("last_sync_status", "success");
              } else {
                await AsyncStorage.setItem("last_sync_status", "api_error");
              }

              resolve({ success, address, latitude, longitude });
            } catch (error) {
              await AsyncStorage.setItem("last_sync_status", "network_error");
              resolve({ success: false, error: error.message });
            }
          },
          async (error) => {
            await AsyncStorage.setItem("last_sync_status", "location_error");
            resolve({ success: false, error: error.message });
          },
          { enableHighAccuracy: false, timeout: 15000, maximumAge: 120000 }
        );
      });
    },
    [sendRefreshLocation]
  );

  // ─── Read sync status from AsyncStorage and update UI ─────────────────────

  const loadSyncStatusFromStorage = useCallback(async () => {
    try {
      const lastSync = await AsyncStorage.getItem("last_sync_time");
      const status = await AsyncStorage.getItem("last_sync_status");
      const cachedLocation = await AsyncStorage.getItem("last_known_location");

      if (lastSync) {
        setLastSyncTime(
          new Date(parseInt(lastSync)).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })
        );
      }
      if (status) {
        const statusMap = {
          success: "Sync completed",
          api_error: "API error",
          network_error: "Network error",
          location_error: "Location error",
          idle: "Idle",
        };
        setSyncStatus(statusMap[status] || status);
      }
      if (cachedLocation) setCurrentLocation(cachedLocation);
    } catch (_) {}
  }, []);

  // ─── Initialize BackgroundFetch (WorkManager) ─────────────────────────────

  const initBackgroundFetch = useCallback(async () => {
    try {
      const status = await BackgroundFetch.configure(
        {
          minimumFetchInterval: 30,
          stopOnTerminate: false,
          startOnBoot: true,
          enableHeadless: true,
          forceAlarmManager: false,
          requiredNetworkType: BackgroundFetch.NETWORK_TYPE_ANY,
        },
        async (taskId) => {
          console.log("[BackgroundFetch] Foreground task:", taskId);
          const storedDetailId =
            loginDetailId ||
            (await AsyncStorage.getItem("userLoginDetailId"));
          if (token && storedDetailId) {
            const result = await performLocationSync(storedDetailId);
            updateUIFromSyncResult(result);
          }
          BackgroundFetch.finish(taskId);
        },
        async (taskId) => {
          console.warn("[BackgroundFetch] Timeout:", taskId);
          BackgroundFetch.finish(taskId);
        }
      );
      console.log("[BackgroundFetch] Configured, status:", status);
    } catch (error) {
      console.error("[BackgroundFetch] Init error:", error);
    }
  }, [loginDetailId, token, performLocationSync]);

  // ─── Update UI after a sync result ────────────────────────────────────────

  const updateUIFromSyncResult = (result) => {
    if (!result) return;
    const timeStr = getFormattedTime();
    if (result.success) {
      setSyncStatus("Sync completed");
      setLastSyncTime(timeStr);
      if (result.address) setCurrentLocation(result.address);
    } else {
      setSyncStatus(result.error ? `Error: ${result.error}` : "Sync failed");
      setLastSyncTime(timeStr);
    }
  };

  // ─── Foreground timer ─────────────────────────────────────────────────────

  const startForegroundTimer = useCallback(() => {
    if (foregroundTimerRef.current) clearInterval(foregroundTimerRef.current);
    foregroundTimerRef.current = setInterval(async () => {
      if (appStateRef.current !== "active") return;
      console.log("[Foreground Timer] Syncing...");
      setSyncStatus("Syncing...");
      const storedDetailId =
        loginDetailId || (await AsyncStorage.getItem("userLoginDetailId"));
      if (token && storedDetailId) {
        const result = await performLocationSync(storedDetailId);
        updateUIFromSyncResult(result);
      }
    }, FOREGROUND_SYNC_INTERVAL);
  }, [loginDetailId, token, performLocationSync]);

  // ─── AppState handler ─────────────────────────────────────────────────────

  const handleAppStateChange = useCallback(
    async (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (prevState.match(/inactive|background/) && nextState === "active") {
        console.log("[AppState] App resumed");
        await loadSyncStatusFromStorage();

        const lastSync = await AsyncStorage.getItem("last_sync_time");
        const now = Date.now();
        const GAP = 25 * 60 * 1000;

        if (!lastSync || now - parseInt(lastSync) > GAP) {
          console.log("[AppState] Gap detected — triggering immediate sync");
          setSyncStatus("Resuming sync...");
          setIsUpdatingLocation(true);
          const storedDetailId =
            loginDetailId || (await AsyncStorage.getItem("userLoginDetailId"));
          if (token && storedDetailId) {
            const result = await performLocationSync(storedDetailId);
            updateUIFromSyncResult(result);
          }
          setIsUpdatingLocation(false);
        }
      }
    },
    [loginDetailId, token, performLocationSync, loadSyncStatusFromStorage]
  );

  // ─── Location update (with permission check) ──────────────────────────────

  const updateLocationInBackground = async (detailId) => {
    try {
      setIsUpdatingLocation(true);
      setSyncStatus("Getting location...");

      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );
      let granted = hasPermission;
      if (!hasPermission) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        granted = result === PermissionsAndroid.RESULTS.GRANTED;
      }

      if (!granted) {
        Alert.alert(
          "Location Permission Required",
          "Please enable location permissions in settings.",
          [{ text: "OK" }]
        );
        setSyncStatus("Permission denied");
        setLastSyncTime(getFormattedTime());
        setIsUpdatingLocation(false);
        return;
      }

      const resolvedId =
        detailId ||
        loginDetailId ||
        (await AsyncStorage.getItem("userLoginDetailId"));

      setSyncStatus("Fetching position...");
      const result = await performLocationSync(resolvedId);
      updateUIFromSyncResult(result);
    } catch {
      setSyncStatus("Update failed");
      setLastSyncTime(getFormattedTime());
    } finally {
      setIsUpdatingLocation(false);
    }
  };

  // ─── KPI fetching ──────────────────────────────────────────────────────────

  const fetchAllKpiData = async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    try {
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };
      const [totalRes, monthRes, todayRes] = await Promise.all([
        axios.post(CANDIDATE_KPI_API, { flagId: 1, userId: parseInt(userId) }, { headers }),
        axios.post(CANDIDATE_KPI_API, { flagId: 2, userId: parseInt(userId) }, { headers }),
        axios.post(CANDIDATE_KPI_API, { flagId: 3, userId: parseInt(userId) }, { headers }),
      ]);
      setStats({
        total_candidates: totalRes.data?.count || 0,
        uploaded_this_month: monthRes.data?.count || 0,
        uploaded_today: todayRes.data?.count || 0,
        onboarded: 0,
      });
    } catch {
      Alert.alert("Error", "Failed to fetch dashboard statistics");
    } finally {
      setLoading(false);
    }
  };

  const fetchTotalCandidates = async () => {
    try {
      const res = await axios.post(
        CANDIDATE_KPI_API,
        { flagId: 1, userId: parseInt(userId) },
        { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
      );
      if (res.data?.status === true)
        setStats((prev) => ({ ...prev, total_candidates: res.data.count || 0 }));
    } catch {}
  };

  const fetchThisMonthCandidates = async () => {
    try {
      const res = await axios.post(
        CANDIDATE_KPI_API,
        { flagId: 2, userId: parseInt(userId) },
        { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
      );
      if (res.data?.status === true)
        setStats((prev) => ({ ...prev, uploaded_this_month: res.data.count || 0 }));
    } catch {}
  };

  const fetchTodayCandidates = async () => {
    try {
      const res = await axios.post(
        CANDIDATE_KPI_API,
        { flagId: 3, userId: parseInt(userId) },
        { headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` } }
      );
      if (res.data?.status === true)
        setStats((prev) => ({ ...prev, uploaded_today: res.data.count || 0 }));
    } catch {}
  };

  // ─── Refresh KPI + location every time screen comes into focus ────────────
  // Fires on first mount AND every time user navigates back to this screen
  useEffect(() => {
    const unsubscribeFocus = navigation.addListener("focus", async () => {
      console.log("[Focus] Dashboard focused — refreshing KPI + location");
      await fetchAllKpiData();
      const storedDetailId =
        loginDetailId || (await AsyncStorage.getItem("userLoginDetailId"));
      await updateLocationInBackground(storedDetailId);
    });
    return unsubscribeFocus;
  }, [navigation, loginDetailId]);

  // ─── One-time initialization on mount ────────────────────────────────────
  useEffect(() => {
    const initialize = async () => {
      // Resolve loginDetailId
      let resolvedDetailId = userLoginDetailId;
      if (!resolvedDetailId) {
        resolvedDetailId = await AsyncStorage.getItem("userLoginDetailId");
        if (resolvedDetailId) setLoginDetailId(resolvedDetailId);
      }

      // Persist credentials for headless background task
      if (token) await AsyncStorage.setItem("auth_token", token);
      if (userId) await AsyncStorage.setItem("user_id", String(userId));
      if (resolvedDetailId)
        await AsyncStorage.setItem("userLoginDetailId", String(resolvedDetailId));

      // Restore cached UI immediately
      await loadSyncStatusFromStorage();

      // Init background fetch (WorkManager)
      await initBackgroundFetch();

      // Start foreground interval
      startForegroundTimer();
    };

    initialize();

    // AppState listener
    const appStateSub = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      appStateSub.remove();
      if (foregroundTimerRef.current) clearInterval(foregroundTimerRef.current);
    };
  }, []);

  // ─── Manual sync ──────────────────────────────────────────────────────────

  const performManualSync = async () => {
    try {
      setSyncStatus("Manual sync started...");

      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );
      let granted = hasPermission;
      if (!hasPermission) {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        granted = result === PermissionsAndroid.RESULTS.GRANTED;
      }

      if (!granted) {
        setLastSyncTime(getFormattedTime());
        setSyncStatus("Permission denied");
        Alert.alert(
          "Location Permission Required",
          "Please enable location permissions to sync.",
          [{ text: "OK" }]
        );
        return;
      }

      setIsUpdatingLocation(true);
      setSyncStatus("Getting position...");

      const resolvedId =
        loginDetailId || (await AsyncStorage.getItem("userLoginDetailId"));
      const result = await performLocationSync(resolvedId);
      const timeStr = getFormattedTime();

      if (result.success) {
        updateUIFromSyncResult(result);
        Alert.alert("Sync Successful", `Location refreshed at ${timeStr}.`, [
          { text: "OK" },
        ]);
      } else {
        setSyncStatus("Sync failed");
        setLastSyncTime(timeStr);
        Alert.alert(
          "Sync Failed",
          "Could not connect to the server. Please try again.",
          [{ text: "OK" }]
        );
      }
    } catch {
      setSyncStatus("Sync failed");
      setLastSyncTime(getFormattedTime());
      Alert.alert("Sync Failed", "An unexpected error occurred.", [{ text: "OK" }]);
    } finally {
      setIsUpdatingLocation(false);
    }
  };

  // ─── Pull-to-refresh ──────────────────────────────────────────────────────

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAllKpiData();
    await updateLocationInBackground();
    setRefreshing(false);
  }, [token, userId]);

  // ─── Overview card refresh ────────────────────────────────────────────────

  const handleOverviewRefresh = async () => {
    setOverviewRefreshing(true);
    try {
      await Promise.all([
        fetchTotalCandidates(),
        fetchThisMonthCandidates(),
        fetchTodayCandidates(),
      ]);
    } finally {
      setOverviewRefreshing(false);
    }
  };

  // ─── Navigation handlers ──────────────────────────────────────────────────

  const handleActivityPress = () => {
    if (!selectedActivity) {
      Alert.alert("Select Activity", "Please select an activity before proceeding.", [
        { text: "OK" },
      ]);
      return;
    }
    const params = { token, userId, userEmail, userLoginDetailId: loginDetailId };
    if (selectedActivity === "Add Candidate") {
      navigation.navigate("AddCandidate", params);
    } else if (selectedActivity === "Marketing") {
      navigation.navigate("MarketingScreen", params);
    } else if (selectedActivity === "Mobilisation") {
      navigation.navigate("Mobilisation", params);
    }
  };

  const handleuploadedList = () =>
    navigation.navigate("UploadedList", {
      token,
      userId,
      userEmail,
      userLoginDetailId: loginDetailId,
    });

  const handleProfilePress = () =>
    navigation.navigate("Profile", {
      token,
      userId,
      userEmail,
      userLoginDetailId: loginDetailId,
    });

  const handleManualSync = () => {
    Alert.alert(
      "Manual Sync",
      "Do you want to refresh your location now?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Refresh Now", onPress: performManualSync },
      ]
    );
  };

  // ─── Derived helpers ──────────────────────────────────────────────────────

  const getActionIcon = () => {
    if (!selectedActivity) return "hand-left-outline";
    switch (selectedActivity) {
      case "Marketing":    return "megaphone-outline";
      case "Mobilisation": return "people-outline";
      default:             return "person-add-outline";
    }
  };

  const getActionLabel = () => {
    if (!selectedActivity) return "Select Activity";
    return selectedActivity === "Add Candidate" ? "Add New" : selectedActivity;
  };

  const isSyncSuccess =
    syncStatus === "Sync completed" ||
    syncStatus === "Manual sync completed!" ||
    syncStatus === "Location refreshed";
  const isSyncError =
    syncStatus.toLowerCase().includes("error") ||
    syncStatus.toLowerCase().includes("failed") ||
    syncStatus.toLowerCase().includes("denied");
  const isSyncActive =
    syncStatus.includes("Syncing") ||
    syncStatus.includes("Manual sync") ||
    syncStatus.includes("Refreshing") ||
    syncStatus.includes("Resuming") ||
    syncStatus.includes("Getting") ||
    syncStatus.includes("Fetching");

  // ─── Loading screen ───────────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView style={[styles.safeAreaContainer, styles.center]}>
        <ActivityIndicator size="large" color="#3B6FD8" />
        <Text style={{ marginTop: 10, color: "#6B7280" }}>Loading Dashboard...</Text>
      </SafeAreaView>
    );
  }

  // ─── Main render ──────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.safeAreaContainer}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      {/* ── Header: Logo left | Dashboard title + Welcome right ── */}
    <View style={styles.headerContainer}>
  <View style={styles.headerContent}>

    {/* Logo */}
    <View style={styles.logoContainer}>
      <Image
        source={require("../assets/ang1.png")}
        style={styles.headerLogo}
        resizeMode="contain"
      />
    </View>

    {/* Text */}
    <View style={styles.headerTextContainer}>
      <Text style={styles.headerTitle}>Dashboard</Text>
      <Text style={styles.welcomeText}>Welcome, {username} 👋</Text>
    </View>

  </View>
</View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={["#3B6FD8"]}
          />
        }
      >
        {/* ── Info Strip ── */}
        <View style={styles.infoStrip}>
          <View style={styles.infoItem}>
            <Icon
              name="time-outline"
              size={16}
              color="#E11D48"
              style={styles.infoIcon}
            />
            <View>
              <Text style={styles.infoLabel}>Login Time</Text>
              <Text style={styles.infoValue}>{loginTime}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.infoItem}>
            <Icon
              name="location-outline"
              size={16}
              color="#E11D48"
              style={styles.infoIcon}
            />
            <View style={styles.locationContainer}>
              <View style={styles.locationHeader}>
                <Text style={styles.infoLabel}>Current Location</Text>
              </View>
              <Text style={styles.infoValue} numberOfLines={2}>
                {currentLocation}
              </Text>
              {isUpdatingLocation && (
                <Text style={styles.updatingText}>Updating location...</Text>
              )}
            </View>
          </View>
        </View>

        {/* ── Sync Status ── */}
        <View style={styles.syncContainer}>
          <View style={styles.syncStatusRow}>
            <View style={styles.syncDetails}>
              <Text style={styles.syncDetailText}>
                <Text style={styles.syncLabel}>
                  {isSyncError ? "Failed at: " : "Last refresh: "}
                </Text>
                {lastSyncTime}
              </Text>
              <Text style={styles.syncDetailText}>
                <Text style={styles.syncLabel}>Status: </Text>
                <Text
                  style={[
                    styles.syncStatusText,
                    isSyncSuccess && styles.syncSuccess,
                    isSyncError && styles.syncError,
                    isSyncActive && styles.syncActive,
                  ]}
                >
                  {syncStatus}
                </Text>
              </Text>
            </View>
            <TouchableOpacity onPress={handleManualSync} style={styles.manualSyncBtn}>
              <Icon name="play-circle-outline" size={16} color="#10B981" />
              <Text style={styles.manualSyncText}>Refresh Now</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Overview Header ── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeader}>Overview</Text>
          <TouchableOpacity
            onPress={handleOverviewRefresh}
            style={styles.refreshButton}
            disabled={overviewRefreshing}
          >
            {overviewRefreshing ? (
              <ActivityIndicator size="small" color="#3B6FD8" />
            ) : (
              <>
                <Icon name="refresh-circle" size={26} color="#3B6FD8" />
                <Text style={styles.refreshText}>Refresh</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* ── Stats Cards ── */}
        <View style={styles.cardRow}>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>
              Total No of {"\n"}Candidates Uploaded
            </Text>
            <Text style={styles.cardValue}>{stats.total_candidates}</Text>
          </View>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>
              Total No of {"\n"}Candidates Onboarded
            </Text>
            <Text style={styles.cardValue}>{stats.onboarded}</Text>
          </View>
        </View>

        <View style={styles.cardRow}>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>
              No of Candidates {"\n"}Uploaded this Month
            </Text>
            <Text style={styles.cardValue}>{stats.uploaded_this_month}</Text>
          </View>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>
              No of Candidates {"\n"}Uploaded Today
            </Text>
            <Text style={styles.cardValue}>{stats.uploaded_today}</Text>
          </View>
        </View>

        {/* ── Activity Selector with History button on top-right ── */}
        <View style={styles.radioSection}>
          {/* Row: title left | History button right */}
          <View style={styles.activityHeaderRow}>
            <Text style={styles.radioSectionTitle}>Select Activity</Text>
            <TouchableOpacity
              style={styles.historyBtn}
              onPress={() =>
                navigation.navigate("Executivetimeline", {
                  userId,
                  token,
                  userEmail,
                  userLoginDetailId: loginDetailId,
                })
              }
            >
              <Icon name="time-outline" size={16} color="#5A2D82" />
              <Text style={styles.historyBtnText}>History</Text>
            </TouchableOpacity>
          </View>

          {!selectedActivity && (
            <View style={styles.activityHint}>
              <Icon name="information-circle-outline" size={15} color="#F59E0B" />
              <Text style={styles.activityHintText}>
                Please select an activity to get started
              </Text>
            </View>
          )}

          <View style={styles.radioGroupContainer}>
            {activityOptions.map((option) => (
              <TouchableOpacity
                key={option}
                style={styles.radioButtonItem}
                onPress={() => setSelectedActivity(option)}
              >
                <View
                  style={[
                    styles.radioOuterCircle,
                    selectedActivity === option && styles.radioOuterSelected,
                  ]}
                >
                  {selectedActivity === option && (
                    <View style={styles.radioInnerCircle} />
                  )}
                </View>
                <Text
                  style={[
                    styles.radioLabelText,
                    selectedActivity === option && styles.radioLabelSelected,
                  ]}
                >
                  {option}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* ── Bottom Navigation ── */}
      <View
        style={[
          styles.bottomBar,
          { bottom: insets.bottom > 0 ? insets.bottom : 10 },
        ]}
      >
        <TouchableOpacity
          style={[
            styles.bottomButton,
            !selectedActivity && styles.bottomButtonDisabled,
          ]}
          onPress={handleActivityPress}
        >
          <Icon
            name={getActionIcon()}
            size={24}
            color={selectedActivity ? "#fff" : "#FFD580"}
          />
          <Text
            style={[
              styles.bottomText,
              !selectedActivity && styles.bottomTextHighlight,
            ]}
          >
            {getActionLabel()}
          </Text>
          {!selectedActivity && <View style={styles.pulseIndicator} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.bottomButton} onPress={handleuploadedList}>
          <Icon name="list-outline" size={24} color="#fff" />
          <Text style={styles.bottomText}>View List</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.bottomButton} onPress={handleProfilePress}>
          <Icon name="person-circle-outline" size={24} color="#fff" />
          <Text style={styles.bottomText}>Profile</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

export default DashboardScreen;

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safeAreaContainer: { flex: 1, backgroundColor: "#F5F8FC" },
  center: { justifyContent: "center", alignItems: "center" },
  scrollContent: { paddingBottom: 100 },

  // ── Header ──
 headerContainer: {
  backgroundColor: "#fff",
  paddingHorizontal: 20,
  paddingVertical: 14,
  borderBottomLeftRadius: 24,
  borderBottomRightRadius: 24,
  elevation: 4,
  marginBottom: 20,
},

headerContent: {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
},

logoContainer: {
  justifyContent: "center",
  alignItems: "center",
},

headerLogo: {
  width: 110,   // increased
  height: 70,   // increased
},

headerTextContainer: {
  flex: 1,
  alignItems: "flex-end",
},

headerTitle: {
  fontSize: 24,
  fontWeight: "800",
  color: "#1F2937",
},

welcomeText: {
  fontSize: 13,
  color: "#6B7280",
  marginTop: 2,
  fontWeight: "500",
},

  // ── Info strip ──
  infoStrip: {
    flexDirection: "row",
    backgroundColor: "#fff",
    marginHorizontal: 16,
    padding: 15,
    borderRadius: 16,
    alignItems: "center",
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.03)",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  infoItem: { flex: 1, flexDirection: "row", alignItems: "flex-start" },
  locationContainer: { flex: 1 },
  locationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  divider: {
    width: 1,
    height: "80%",
    backgroundColor: "#E5E7EB",
    marginHorizontal: 15,
  },
  infoIcon: {
    backgroundColor: "#FFF0F5",
    padding: 8,
    borderRadius: 8,
    marginRight: 10,
    overflow: "hidden",
    marginTop: 2,
  },
  infoLabel: {
    fontSize: 11,
    color: "#9CA3AF",
    textTransform: "uppercase",
    fontWeight: "700",
  },
  infoValue: { fontSize: 14, color: "#111827", fontWeight: "600", flexShrink: 1 },
  updatingText: { fontSize: 10, color: "#3B6FD8", fontStyle: "italic", marginTop: 2 },

  // ── Sync container ──
  syncContainer: {
    backgroundColor: "#F0F7FF",
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#DBEAFE",
  },
  syncStatusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  manualSyncBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#D1FAE5",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    minWidth: 100,
    justifyContent: "center",
  },
  manualSyncText: { fontSize: 12, color: "#10B981", fontWeight: "700", marginLeft: 4 },
  syncDetails: { flex: 1, marginRight: 10 },
  syncDetailText: { fontSize: 11, color: "#4B5563", marginBottom: 4 },
  syncLabel: { fontWeight: "600", color: "#6B7280" },
  syncStatusText: { fontWeight: "500" },
  syncSuccess: { color: "#10B981" },
  syncError: { color: "#EF4444" },
  syncActive: { color: "#3B6FD8", fontWeight: "700" },

  // ── Section header ──
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionHeader: { fontSize: 18, fontWeight: "700", color: "#374151" },
  refreshButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E6F0FA",
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    minWidth: 80,
    justifyContent: "center",
  },
  refreshText: { color: "#3B6FD8", fontSize: 12, fontWeight: "600", marginLeft: 4 },

  // ── Cards ──
  cardRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 15,
  },
  card: {
    width: "48%",
    borderRadius: 15,
    paddingVertical: 20,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  blueCard: { backgroundColor: "#5482E3" },
  cardTitle: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "500",
    textAlign: "center",
    marginBottom: 8,
  },
  cardValue: { color: "#fff", fontSize: 32, fontWeight: "bold" },

  // ── Activity selector ──
  radioSection: { paddingHorizontal: 20, marginTop: 10, marginBottom: 20 },
  activityHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  radioSectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#374151",
  },
  historyBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0E6FF",
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  historyBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#5A2D82",
    marginLeft: 4,
  },
  activityHint: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginBottom: 12,
  },
  activityHintText: { fontSize: 12, color: "#92400E", fontWeight: "600", marginLeft: 6 },
  radioGroupContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
  },
  radioButtonItem: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    marginRight: 20,
    minWidth: 120,
  },
  radioOuterCircle: {
    height: 20,
    width: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#9CA3AF",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    backgroundColor: "#fff",
  },
  radioOuterSelected: { borderColor: "#3B6FD8" },
  radioInnerCircle: { height: 10, width: 10, borderRadius: 5, backgroundColor: "#3B6FD8" },
  radioLabelText: { fontSize: 14, color: "#4B5563", fontWeight: "500", flexShrink: 1 },
  radioLabelSelected: { color: "#3B6FD8", fontWeight: "700" },

  // ── Bottom bar ──
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    backgroundColor: "#3B6FD8",
    paddingTop: 15,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    elevation: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    justifyContent: "space-around",
  },
  bottomButton: {
    alignItems: "center",
    justifyContent: "center",
    minWidth: 70,
    position: "relative",
  },
  bottomButtonDisabled: { opacity: 0.85 },
  bottomText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 4,
    textAlign: "center",
  },
  bottomTextHighlight: { color: "#FFD580", fontWeight: "700" },
  pulseIndicator: {
    position: "absolute",
    top: -4,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFD580",
  },
});