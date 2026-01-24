import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  PermissionsAndroid,
  Dimensions,
  Alert,
} from "react-native";
import Icon from "react-native-vector-icons/Ionicons";
import Geolocation from "react-native-geolocation-service";
import AsyncStorage from "@react-native-async-storage/async-storage";

const { width } = Dimensions.get("window");

const DashboardScreen = ({ navigation, route }) => {
  // 1. EXTRACT PARAMS
  const { username, loginTime, loginLocation, token, userId } = route.params || {
    username: "Guest",
    loginTime: "--:--",
    loginLocation: "Unknown",
    token: null,
    userId: null,
  };

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState("Add Candidate");
  const [currentLocation, setCurrentLocation] = useState(loginLocation);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState("--:--");
  const [syncStatus, setSyncStatus] = useState("Idle");

  const [stats, setStats] = useState({
    total_candidates: 0,
    uploaded_today: 0,
    uploaded_this_week: 0,
    uploaded_this_month: 0,
    incomplete_candidates: 0,
  });

  // Use useRef for interval to avoid using 'this' in functional component
  const syncIntervalRef = useRef(null);

  // API Endpoints
  const DASHBOARD_API = 'http://192.168.23.80:5000/api/auth/dashboard/candidates';
  const ACTIVITY_API = 'http://192.168.23.80:5000/api/auth/user/activity';

  const activityOptions = ["Add Candidate", "Marketing", "Mobilisation"];

  useEffect(() => {
    const initialize = async () => {
      await fetchDashboardData();
      
      // Load last sync time
      const lastSync = await AsyncStorage.getItem("last_sync_time");
      if (lastSync) {
        setLastSyncTime(new Date(parseInt(lastSync)).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}));
      }
      
      // Load cached location
      const cachedLocation = await AsyncStorage.getItem("last_known_location");
      if (cachedLocation) {
        setCurrentLocation(cachedLocation);
      }
      
      // Check if we should update location on initial load
      const lastLocationUpdate = await AsyncStorage.getItem("last_location_update");
      const now = Date.now();
      
      // Update location if never updated or if it's been more than 5 minutes
      if (!lastLocationUpdate || (now - parseInt(lastLocationUpdate)) > 300000) {
        await updateLocationInBackground();
      }
      
      // Start background sync interval
      startBackgroundSync();
    };
    
    initialize();
    
    // Cleanup interval on unmount
    return () => {
      if (syncIntervalRef.current) {
        clearInterval(syncIntervalRef.current);
      }
    };
  }, []);

  // Start background sync every 2 minutes
  const startBackgroundSync = () => {
    // Clear any existing interval first
    if (syncIntervalRef.current) {
      clearInterval(syncIntervalRef.current);
    }
    
    // Sync every 2 minutes (120000 ms)
    syncIntervalRef.current = setInterval(async () => {
      console.log("Background sync triggered at:", new Date().toLocaleTimeString());
      await performBackgroundSync();
    }, 120000);
  };

  // Reverse geocoding with simplified Nominatim API
  const reverseGeocode = async (latitude, longitude) => {
    try {
      console.log(`Reverse geocoding coordinates: ${latitude}, ${longitude}`);
      
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`;
      
      // Add timeout to prevent hanging
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Geocoding timeout')), 8000)
      );
      
      const fetchPromise = fetch(url, {
        method: "GET",
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'CandidateApp/1.0',
        },
      });
      
      const response = await Promise.race([fetchPromise, timeoutPromise]);
      
      if (!response.ok) {
        throw new Error(`Geocoding failed with status: ${response.status}`);
      }
      
      const data = await response.json();
      console.log("Geocoding response received:", data);
      
      // Extract the suburb/town/city name (Mountain View)
      let locationName = '';
      
      // Debug: log all parts for troubleshooting
      if (data.display_name) {
        const parts = data.display_name.split(',');
        console.log("Address parts:", parts.map((p, i) => `${i}: ${p.trim()}`));
      }
      
      if (data.address) {
        // Priority 1: Use suburb
        if (data.address.suburb) {
          locationName = data.address.suburb;
          console.log("Found suburb:", locationName);
        } 
        // Priority 2: Use town
        else if (data.address.town) {
          locationName = data.address.town;
          console.log("Found town:", locationName);
        }
        // Priority 3: Use city
        else if (data.address.city) {
          locationName = data.address.city;
          console.log("Found city:", locationName);
        }
        // Priority 4: Use village
        else if (data.address.village) {
          locationName = data.address.village;
          console.log("Found village:", locationName);
        }
        // Priority 5: Use county
        else if (data.address.county) {
          locationName = data.address.county;
          console.log("Found county:", locationName);
        }
      }
      
      // If we couldn't extract from address components, try from display_name
      if (!locationName && data.display_name) {
        const parts = data.display_name.split(',');
        
        // Try to get city/suburb (usually 2nd part: "Amphitheatre Parkway, Mountain View, ...")
        if (parts.length >= 2) {
          // Get the 2nd part (index 1) which should be "Mountain View"
          locationName = parts[1].trim();
          console.log("Extracted from display_name part 1:", locationName);
        }
      }
      
      // If still no name, return coordinates
      if (!locationName.trim()) {
        return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      }
      
      console.log(`Final location extracted: ${locationName}`);
      return locationName.trim();
      
    } catch (error) {
      console.error("Reverse geocoding error:", error.message);
      
      // Fallback to coordinates
      return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
    }
  };

  // Update location and display in UI
  const updateLocationInBackground = async () => {
    try {
      setIsUpdatingLocation(true);
      setSyncStatus("Getting location...");
      
      // Check Android Permissions
      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );

      let status = hasPermission;
      if (!hasPermission) {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        status = granted === PermissionsAndroid.RESULTS.GRANTED;
      }

      if (!status) {
        Alert.alert(
          "Location Permission Required",
          "Please enable location permissions in settings to track your activity.",
          [{ text: "OK" }]
        );
        setIsUpdatingLocation(false);
        setSyncStatus("Permission denied");
        return;
      }

      // Get current position with timeout
      Geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          console.log("Got coordinates:", latitude, longitude);
          
          setSyncStatus("Getting address...");
          
          // Reverse geocode to get address
          try {
            const address = await reverseGeocode(latitude, longitude);
            
            // Update UI with new location
            setCurrentLocation(address);
            setSyncStatus("Location updated");
            
            // Store location for future use
            await AsyncStorage.setItem("last_known_location", address);
            await AsyncStorage.setItem("last_location_update", Date.now().toString());
            
            console.log("Location updated in UI:", address);
            
            // Update last sync time
            const now = new Date();
            const timeStr = now.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            setLastSyncTime(timeStr);
            await AsyncStorage.setItem("last_sync_time", now.getTime().toString());
            
          } catch (geocodeError) {
            console.log("Geocoding failed:", geocodeError);
            const fallbackLocation = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
            setCurrentLocation(fallbackLocation);
            setSyncStatus("Using coordinates");
          }
          
          setIsUpdatingLocation(false);
        },
        (error) => {
          console.log("Geolocation Error:", error.code, error.message);
          setSyncStatus(`Error: ${error.message}`);
          setIsUpdatingLocation(false);
          
          // Fallback to last known location
          AsyncStorage.getItem("last_known_location").then(location => {
            if (location) {
              setCurrentLocation(location);
            }
          });
        },
        { 
          enableHighAccuracy: true, 
          timeout: 10000, 
          maximumAge: 60000,
          distanceFilter: 10 
        }
      );
    } catch (e) {
      console.log("Location update failed:", e);
      setSyncStatus("Update failed");
      setIsUpdatingLocation(false);
    }
  };

  // --- PERFORM BACKGROUND SYNC (Combined location + activity) ---
  const performBackgroundSync = async () => {
    try {
      console.log("=== STARTING BACKGROUND SYNC ===");
      setSyncStatus("Syncing...");
      
      // 1. Check the 2-minute gap for AUTOMATIC sync only
      const lastSentTime = await AsyncStorage.getItem("last_activity_timestamp");
      const now = Date.now();

      // Check if this is being called from manual sync or automatic
      // We'll track this differently - for now, we'll skip this check
      // and just log it for manual sync
      if (lastSentTime && now - parseInt(lastSentTime) < 120000) {
        console.log("Activity Sync: Skipping (2-minute rule for automatic sync)");
        setSyncStatus("Sync skipped (waiting)");
        return;
      }

      // 2. Check Android Permissions
      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );

      let status = hasPermission;
      if (!hasPermission) {
        console.log("Location permission not granted, skipping sync");
        setSyncStatus("No permission");
        return;
      }

      // 3. Get Location
      Geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          console.log("Background sync coordinates:", latitude, longitude);
          
          // 4. Get address for UI (suburb/city name)
          setSyncStatus("Updating location...");
          const address = await reverseGeocode(latitude, longitude);
          setCurrentLocation(address);
          await AsyncStorage.setItem("last_known_location", address);
          await AsyncStorage.setItem("last_location_update", now.toString());
          
          // 5. Send to Activity API
          setSyncStatus("Sending data...");
          try {
            const response = await fetch(
              `${ACTIVITY_API}?latitude=${latitude}&longitude=${longitude}&user_id=${userId}`,
              {
                method: "GET",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${token}`,
                },
              }
            );

            if (response.ok) {
              const result = await response.json();
              console.log("Background sync successful:", result.message || "Activity logged");
              
              // Update sync time
              await AsyncStorage.setItem("last_activity_timestamp", now.toString());
              const timeStr = new Date(now).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
              setLastSyncTime(timeStr);
              await AsyncStorage.setItem("last_sync_time", now.toString());
              
              setSyncStatus("Sync completed");
              
              // Show success toast if in foreground
              if (result.message) {
                console.log("[DEBUG]", result.message);
              }
            } else {
              console.log("Activity API failed with status:", response.status);
              setSyncStatus("API error");
            }
          } catch (apiError) {
            console.log("Activity API error:", apiError);
            setSyncStatus("Network error");
          }
        },
        (error) => {
          console.log("Background geolocation error:", error.message);
          setSyncStatus("Location error");
        },
        { 
          enableHighAccuracy: false, // Save battery in background
          timeout: 8000, 
          maximumAge: 60000 
        }
      );
    } catch (e) {
      console.log("Background sync failed:", e);
      setSyncStatus("Sync failed");
    }
  };

  // --- MANUAL SYNC (NO TIME RESTRICTIONS) ---
  const performManualSync = async () => {
    try {
      console.log("=== STARTING MANUAL SYNC ===");
      setSyncStatus("Manual sync started...");
      
      // 1. Check Android Permissions
      const hasPermission = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );

      let status = hasPermission;
      if (!hasPermission) {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        status = granted === PermissionsAndroid.RESULTS.GRANTED;
      }

      if (!status) {
        Alert.alert(
          "Location Permission Required",
          "Please enable location permissions to sync.",
          [{ text: "OK" }]
        );
        setSyncStatus("Permission denied");
        return;
      }

      // 2. Get Location
      Geolocation.getCurrentPosition(
        async (position) => {
          const { latitude, longitude } = position.coords;
          const now = Date.now();
          console.log("Manual sync coordinates:", latitude, longitude);
          
          // 3. Get address for UI
          setSyncStatus("Getting address...");
          const address = await reverseGeocode(latitude, longitude);
          setCurrentLocation(address);
          await AsyncStorage.setItem("last_known_location", address);
          await AsyncStorage.setItem("last_location_update", now.toString());
          
          // 4. Send to Activity API (NO TIME RESTRICTIONS FOR MANUAL)
          setSyncStatus("Sending to server...");
          try {
            const response = await fetch(
              `${ACTIVITY_API}?latitude=${latitude}&longitude=${longitude}&user_id=${userId}`,
              {
                method: "GET",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${token}`,
                },
              }
            );

            if (response.ok) {
              const result = await response.json();
              console.log("Manual sync successful:", result.message || "Activity logged");
              
              // Update sync time (override any previous timestamp)
              await AsyncStorage.setItem("last_activity_timestamp", now.toString());
              const timeStr = new Date(now).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
              setLastSyncTime(timeStr);
              await AsyncStorage.setItem("last_sync_time", now.toString());
              
              setSyncStatus("Manual sync completed!");
              
              // Show success message
              Alert.alert(
                "Sync Successful",
                "Your location and activity have been synced successfully.",
                [{ text: "OK" }]
              );
              
            } else {
              console.log("Activity API failed with status:", response.status);
              setSyncStatus("API error");
              Alert.alert(
                "Sync Failed",
                "Could not connect to server. Please try again.",
                [{ text: "OK" }]
              );
            }
          } catch (apiError) {
            console.log("Activity API error:", apiError);
            setSyncStatus("Network error");
            Alert.alert(
              "Network Error",
              "Please check your internet connection and try again.",
              [{ text: "OK" }]
            );
          }
        },
        (error) => {
          console.log("Manual sync geolocation error:", error.message);
          setSyncStatus("Location error");
          Alert.alert(
            "Location Error",
            "Could not get your current location. Please try again.",
            [{ text: "OK" }]
          );
        },
        { 
          enableHighAccuracy: true, // Use high accuracy for manual sync
          timeout: 10000, 
          maximumAge: 0 // Always get fresh location for manual sync
        }
      );
    } catch (e) {
      console.log("Manual sync failed:", e);
      setSyncStatus("Sync failed");
      Alert.alert(
        "Sync Failed",
        "An unexpected error occurred. Please try again.",
        [{ text: "OK" }]
      );
    }
  };

  // --- DASHBOARD DATA FETCH ---
  const fetchDashboardData = async () => {
    try {
      const response = await fetch(DASHBOARD_API, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
      });

      const result = await response.json();
      if (response.ok && result.status) {
        setStats(result.data);
      }
    } catch (error) {
      console.error("Dashboard Fetch Error:", error);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchDashboardData();
    await updateLocationInBackground(); // Update location on manual refresh
    setRefreshing(false);
  }, [token]);

  // Manual location update
  const handleLocationUpdate = async () => {
    await updateLocationInBackground();
  };

  // Manual sync trigger
  const handleManualSync = async () => {
    Alert.alert(
      "Manual Sync",
      "Do you want to sync your location now? ",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sync Now", onPress: performManualSync }
      ]
    );
  };

  // --- NAVIGATION HANDLERS ---
  const handleActivityPress = () => {
    if (selectedActivity === "Add Candidate") {
      navigation.navigate("AddCandidate", { token, user_id: userId });
    } else if (selectedActivity === "Marketing") {
      navigation.navigate("MarketingScreen", { token, user_id: userId });
    } else if (selectedActivity === "Mobilisation") {
      navigation.navigate("Mobilisation", { token, user_id: userId });
    }
  };

  const handleuploadedList = () => {
    navigation.navigate("UploadedList", { token, user_id: userId });
  };

  const getActionIcon = () => {
    switch (selectedActivity) {
      case "Marketing": return "megaphone-outline";
      case "Mobilisation": return "people-outline";
      default: return "person-add-outline";
    }
  };

  const getActionLabel = () => {
    return selectedActivity === "Add Candidate" ? "Add New" : selectedActivity;
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color="#3B6FD8" />
        <Text style={{ marginTop: 10, color: "#6B7280" }}>Loading Dashboard...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeAreaContainer}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" translucent={false} />
      
      {/* Header */}
      <View style={styles.headerContainer}>
        <View style={styles.headerContent}>
          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Dashboard</Text>
            <Text style={styles.welcomeText}>Welcome, {username} 👋</Text>
          </View>
          <TouchableOpacity style={styles.notificationBtn}>
            <Icon name="notifications-outline" size={24} color="#5A2D82" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={["#3B6FD8"]} />
        }
      >
        {/* Info Strip */}
        <View style={styles.infoStrip}>
          <View style={styles.infoItem}>
            <Icon name="time-outline" size={16} color="#E11D48" style={styles.infoIcon} />
            <View>
              <Text style={styles.infoLabel}>Login Time</Text>
              <Text style={styles.infoValue}>{loginTime}</Text>
            </View>
          </View>
          <View style={styles.divider} />
          <View style={styles.infoItem}>
            <Icon name="location-outline" size={16} color="#E11D48" style={styles.infoIcon} />
            <View style={styles.locationContainer}>
              <View style={styles.locationHeader}>
                <Text style={styles.infoLabel}>Current Location</Text>
                <TouchableOpacity 
                  onPress={handleLocationUpdate} 
                  disabled={isUpdatingLocation}
                  style={styles.locationRefreshBtn}
                >
                  {isUpdatingLocation ? (
                    <ActivityIndicator size="small" color="#3B6FD8" />
                  ) : (
                    <Icon name="refresh-outline" size={14} color="#3B6FD8" />
                  )}
                </TouchableOpacity>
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

        {/* Sync Status Indicator */}
        <View style={styles.syncContainer}>
          <View style={styles.syncStatusRow}>
               <View style={styles.syncDetails}>
            <Text style={styles.syncDetailText}>
              <Text style={styles.syncLabel}>Last sync: </Text>
              {lastSyncTime}
            </Text>
            <Text style={styles.syncDetailText}>
              <Text style={styles.syncLabel}>Status: </Text>
              <Text style={[
                styles.syncStatusText,
                syncStatus === "Sync completed" && styles.syncSuccess,
                syncStatus === "Manual sync completed!" && styles.syncSuccess,
                syncStatus.includes("Error") && styles.syncError,
                syncStatus.includes("Syncing") && styles.syncActive,
                syncStatus.includes("Manual sync") && styles.syncActive
              ]}>
                {syncStatus}
              </Text>
            </Text>
          </View>
            <TouchableOpacity onPress={handleManualSync} style={styles.manualSyncBtn}>
              <Icon name="play-circle-outline" size={16} color="#10B981" />
              <Text style={styles.manualSyncText}>Sync Now</Text>
            </TouchableOpacity>
          </View>
          
       
        </View>

        {/* Stats Grid */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeader}>Overview</Text>
          <TouchableOpacity onPress={onRefresh} style={styles.refreshButton}>
            <Icon name="refresh-circle" size={26} color="#3B6FD8" />
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardRow}>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>Total No of {"\n"}Candidates Uploaded</Text>
            <Text style={styles.cardValue}>{stats.total_candidates}</Text>
          </View>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>Total No of  {"\n"}Candidates Onboarded</Text>
            <Text style={styles.cardValue}>6</Text>
          </View>
        </View>

        <View style={styles.cardRow}>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>No of Candidates {"\n"}Uploaded this Month</Text>
            <Text style={styles.cardValue}>{stats.uploaded_this_month}</Text>
          </View>
          <View style={[styles.card, styles.blueCard]}>
            <Text style={styles.cardTitle}>No of Candidates {"\n"}Uploaded Today</Text>
            <Text style={styles.cardValue}>{stats.uploaded_today}</Text>
          </View>
        </View>

        {/* Radio Button Group */}
        <View style={styles.radioSection}>
          <Text style={styles.radioSectionTitle}>Select Activity</Text>
          <View style={styles.radioGroupContainer}>
            {activityOptions.map((option) => (
              <TouchableOpacity
                key={option}
                style={styles.radioButtonItem}
                onPress={() => setSelectedActivity(option)}
              >
                <View style={[styles.radioOuterCircle, selectedActivity === option && styles.radioOuterSelected]}>
                  {selectedActivity === option && <View style={styles.radioInnerCircle} />}
                </View>
                <Text style={[styles.radioLabelText, selectedActivity === option && styles.radioLabelSelected]}>
                  {option}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>

      {/* Bottom Navigation */}
      <View style={styles.bottomBar}>
        <TouchableOpacity style={styles.bottomButton} onPress={handleActivityPress}>
          <Icon name={getActionIcon()} size={24} color="#fff" />
          <Text style={styles.bottomText}>{getActionLabel()}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.bottomButton} onPress={handleuploadedList}>
          <Icon name="list-outline" size={24} color="#fff" />
          <Text style={styles.bottomText}>View List</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.bottomButton} onPress={() => navigation.navigate("Profile")}>
          <Icon name="person-circle-outline" size={24} color="#fff" />
          <Text style={styles.bottomText}>Profile</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

export default DashboardScreen;

const styles = StyleSheet.create({
  safeAreaContainer: { 
    flex: 1, 
    backgroundColor: "#F5F8FC",
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  container: { 
    flex: 1, 
    backgroundColor: "#F5F8FC",
  },
  center: { 
    justifyContent: "center", 
    alignItems: "center" 
  },
  scrollContent: { 
    paddingBottom: 100 
  },
  headerContainer: { 
    backgroundColor: "#fff", 
    paddingHorizontal: 20, 
    paddingVertical: 15, 
    borderBottomLeftRadius: 24, 
    borderBottomRightRadius: 24, 
    elevation: 4, 
    marginBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  headerContent: { 
    flexDirection: "row", 
    justifyContent: "space-between", 
    alignItems: "center" 
  },
  headerTextContainer: {
    flex: 1,
  },
  headerTitle: { 
    fontSize: 26, 
    fontWeight: "800", 
    color: "#1F2937" 
  },
  welcomeText: { 
    fontSize: 15, 
    color: "#6B7280", 
    marginTop: 2, 
    fontWeight: "500" 
  },
  notificationBtn: { 
    backgroundColor: "#F3F4F6", 
    padding: 10, 
    borderRadius: 12,
    marginLeft: 10,
  },
  infoStrip: { 
    flexDirection: "row", 
    backgroundColor: "#fff", 
    marginHorizontal: 16, 
    padding: 15, 
    borderRadius: 16, 
    alignItems: "center", 
    marginBottom: 10, 
    borderWidth: 1, 
    borderColor: "rgba(0,0,0,0.03)" 
  },
  infoItem: { 
    flex: 1, 
    flexDirection: "row", 
    alignItems: "flex-start",
  },
  locationContainer: {
    flex: 1,
  },
  locationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  locationRefreshBtn: {
    padding: 4,
  },
  divider: { 
    width: 1, 
    height: "80%", 
    backgroundColor: "#E5E7EB", 
    marginHorizontal: 15 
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
    fontWeight: "700" 
  },
  infoValue: { 
    fontSize: 14, 
    color: "#111827", 
    fontWeight: "600",
    flexShrink: 1,
  },
  updatingText: {
    fontSize: 10,
    color: "#3B6FD8",
    fontStyle: 'italic',
    marginTop: 2,
  },
  syncContainer: {
    backgroundColor: '#F0F7FF',
    marginHorizontal: 16,
    padding: 12,
    borderRadius: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  syncStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  syncInfo: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  syncText: {
    fontSize: 12,
    color: '#3B6FD8',
    fontWeight: '600',
    marginLeft: 6,
  },
  manualSyncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 15,
  },
  manualSyncText: {
    fontSize: 11,
    color: '#10B981',
    fontWeight: '700',
    marginLeft: 4,
  },
  syncDetails: {
    borderTopWidth: 1,
    borderTopColor: '#E0F2FE',
    paddingTop: 8,
  },
  syncDetailText: {
    fontSize: 11,
    color: '#4B5563',
    marginBottom: 4,
  },
  syncLabel: {
    fontWeight: '600',
    color: '#6B7280',
  },
  syncStatusText: {
    fontWeight: '500',
  },
  syncSuccess: {
    color: '#10B981',
  },
  syncError: {
    color: '#EF4444',
  },
  syncActive: {
    color: '#3B6FD8',
    fontWeight: '700',
  },
  sectionHeaderRow: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingHorizontal: 20, 
    marginBottom: 12 
  },
  sectionHeader: { 
    fontSize: 18, 
    fontWeight: "700", 
    color: "#374151" 
  },
  refreshButton: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: '#E6F0FA', 
    paddingVertical: 4, 
    paddingHorizontal: 10, 
    borderRadius: 15 
  },
  refreshText: { 
    color: '#3B6FD8', 
    fontSize: 12, 
    fontWeight: '600', 
    marginLeft: 4 
  },
  cardRow: { 
    flexDirection: "row", 
    justifyContent: "space-between", 
    paddingHorizontal: 20, 
    marginBottom: 15 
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
  blueCard: { 
    backgroundColor: "#5482E3" 
  },
  cardTitle: { 
    color: "#fff", 
    fontSize: 13, 
    fontWeight: "500", 
    textAlign: "center", 
    marginBottom: 8 
  },
  cardValue: { 
    color: "#fff", 
    fontSize: 32, 
    fontWeight: "bold" 
  },
  radioSection: { 
    paddingHorizontal: 20, 
    marginTop: 10, 
    marginBottom: 20 
  },
  radioSectionTitle: { 
    fontSize: 16, 
    fontWeight: "700", 
    color: "#374151", 
    marginBottom: 12 
  },
  radioGroupContainer: { 
    flexDirection: 'row', 
    flexWrap: 'wrap', 
    justifyContent: 'space-between' 
  },
  radioButtonItem: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    marginBottom: 10, 
    marginRight: 10 
  },
  radioOuterCircle: { 
    height: 20, 
    width: 20, 
    borderRadius: 10, 
    borderWidth: 2, 
    borderColor: '#9CA3AF', 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginRight: 8, 
    backgroundColor: '#fff' 
  },
  radioOuterSelected: { 
    borderColor: '#3B6FD8' 
  },
  radioInnerCircle: { 
    height: 10, 
    width: 10, 
    borderRadius: 5, 
    backgroundColor: '#3B6FD8' 
  },
  radioLabelText: { 
    fontSize: 14, 
    color: '#4B5563', 
    fontWeight: '500' 
  },
  radioLabelSelected: { 
    color: '#3B6FD8', 
    fontWeight: '700' 
  },
  bottomBar: { 
    position: "absolute", 
    bottom: 0, 
    left: 0, 
    right: 0, 
    flexDirection: "row", 
    backgroundColor: "#3B6FD8", 
    paddingTop: 15, 
    paddingBottom: Platform.OS === 'ios' ? 35 : 25,
    borderTopLeftRadius: 24, 
    borderTopRightRadius: 24, 
    elevation: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    justifyContent: "space-around" 
  },
  bottomButton: { 
    alignItems: "center", 
    justifyContent: "center" 
  },
  bottomText: { 
    color: "#fff", 
    fontSize: 11, 
    fontWeight: "600", 
    marginTop: 4 
  },
});