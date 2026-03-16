import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  Platform,
  Alert,
  ActivityIndicator,
  PermissionsAndroid,
  Image,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import Geolocation from 'react-native-geolocation-service';
import RNFS from 'react-native-fs';
import { getProfileImagePath, deleteProfileImage } from '../utils/imageutils';

// width removed — imported but never used

const ProfileScreens = ({ navigation, route }) => {
  const params = route?.params || {};
  const { 
    token: routeToken, 
    userId: routeUserId, 
    userEmail: routeUserEmail, 
    userLoginDetailId: routeLoginDetailId 
  } = params;

  const [user, setUser] = useState({
    firstName: "",
    lastName: "",
    email: "",
    role: "Field Executive",
    userId: "",
    mobile: "",
  });

  const imagePathRef = useRef(null);
  const loginDetailIdRef = useRef(null);
  const tokenRef = useRef(null); // ref so Authorization header always has latest token
  const [userToken, setUserToken] = useState(null);
  const [userLoginDetailId, setUserLoginDetailId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [logoutStatus, setLogoutStatus] = useState("");  const [hasImage, setHasImage] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [base64Uri, setBase64Uri] = useState(null);

  const isMounted = useRef(true);

  const LOGOUT_API = 'https://angwfm.vishvin.com/wfms-service/authService/login/userLoginDetails';

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  const loadBase64Image = useCallback(async () => {
    const pathToUse = imagePathRef.current;
    if (!pathToUse || base64Uri) return null;
    try {
      const exists = await RNFS.exists(pathToUse);
      if (!exists) return null;
      const base64Image = await RNFS.readFile(pathToUse, 'base64');
      return `data:image/jpeg;base64,${base64Image}`;
    } catch (error) {
      console.error('Error reading image file:', error);
      return null;
    }
  }, [base64Uri]);

  const getRoleName = (roleId) => {
    switch(roleId) {
      case 1: return "Admin";
      case 2: return "Field Executive";
      case 3: return "Manager";
      case 4: return "Supervisor";
      default: return "Field Executive";
    }
  };

  useEffect(() => {
    const loadProfile = async () => {
      try {
        let token = routeToken;
        if (!token) token = await AsyncStorage.getItem("userToken");
        if (isMounted.current) {
          setUserToken(token);
          tokenRef.current = token; // keep ref in sync
        }

        let loginDetailId = routeLoginDetailId;
        if (!loginDetailId) loginDetailId = await AsyncStorage.getItem("userLoginDetailId");
        if (isMounted.current) {
          setUserLoginDetailId(loginDetailId);
          loginDetailIdRef.current = loginDetailId; // keep ref in sync
        }

        const imagePath = await getProfileImagePath();
        imagePathRef.current = imagePath;
        setHasImage(!!imagePath);

        const storedUser = await AsyncStorage.getItem("userData");
        if (storedUser && isMounted.current) {
          const parsedUser = JSON.parse(storedUser);
          const mobileNumber = parsedUser.MobileNumber || parsedUser.MobilNumber || "Not provided";
          setUser({
            firstName: parsedUser.FirstName || "",
            lastName: parsedUser.LastName || "",
            email: parsedUser.Email || routeUserEmail || "No email provided",
            role: getRoleName(parsedUser.RoleId),
            userId: parsedUser.UserId || routeUserId || "",
            mobile: mobileNumber,
          });
        }
      } catch (e) {
        console.log("Error loading profile:", e);
        Alert.alert("Error", "Failed to load profile data");
      } finally {
        if (isMounted.current) setLoading(false);
      }
    };
    loadProfile();
  }, [routeToken, routeUserId, routeUserEmail, routeLoginDetailId]);

  const getCurrentDateTime = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
  };

  const requestLocationPermission = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: "Location Permission",
            message: "This app needs access to your location to log your logout.",
            buttonNeutral: "Ask Me Later",
            buttonNegative: "Cancel",
            buttonPositive: "OK"
          }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (err) {
        console.warn(err);
        return false;
      }
    }
    return true;
  };

  const getCurrentLocation = () => {
    return new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          });
        },
        (error) => {
          console.log("Location error:", error);
          reject(error);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 } // ← fixed: was 10ms
      );
    });
  };

  const callLogoutAPI = async () => {
    const sessionId = loginDetailIdRef.current || userLoginDetailId;
    if (!sessionId) {
      console.log('[logout] No session ID found, skipping API');
      return true;
    }

    try {
      const hasPermission = await requestLocationPermission();
      if (!hasPermission) {
        console.log('[logout] Location permission denied');
        return false;
      }

      setLogoutStatus("📍 Capturing your location...");
      const location = await getCurrentLocation();

      setLogoutStatus("🔄 Notifying server...");
      const currentDateTime = getCurrentDateTime();

      const requestBody = {
        flagId: 3,
        UserIdLoginDetailId: parseInt(sessionId),
        LogOutLatitude: location.latitude,
        LogOutLongitude: location.longitude,
        Loggedout: currentDateTime
      };

      console.log('[logout] Calling logout API with:', requestBody);

      const token = tokenRef.current || userToken;
      const response = await axios.post(LOGOUT_API, requestBody, {
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        timeout: 10000,
      });

      console.log('[logout] API response:', response.data);
      return response.data?.status === true;

    } catch (error) {
      console.log('[logout] API error:', error?.response?.data || error.message);
      return false;
    }
  };

  const handleLogout = () => {
    Alert.alert(
      "Logout",
      "Are you sure you want to logout?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Logout", style: "destructive", onPress: performLogout }
      ]
    );
  };

  const performLogout = async () => {
    setLogoutLoading(true);
    setLogoutStatus("📍 Capturing your location...");

    try {
      const apiSuccess = await callLogoutAPI();

      if (!apiSuccess) {
        setLogoutStatus("");
        Alert.alert(
          "Logout API Failed",
          "Could not notify server about logout. Still logout locally?",
          [
            { text: "Cancel", style: "cancel", onPress: () => setLogoutLoading(false) },
            { text: "Yes", onPress: async () => {
              try {
                await deleteProfileImage();
                await performLocalLogout();
              } catch (e) {
                console.log('[logout] Local logout error:', e);
                setLogoutLoading(false);
                setLogoutStatus("");
                Alert.alert("Error", "Failed to logout locally. Please try again.");
              }
            }}
          ]
        );
        return;
      }

      setLogoutStatus("✅ Logging out...");
      await deleteProfileImage();
      await performLocalLogout();

    } catch (error) {
      console.log('[logout] Unexpected error:', error);
      setLogoutLoading(false);
      setLogoutStatus("");
      Alert.alert("Error", "An error occurred during logout. Please try again.");
    }
  };

  const performLocalLogout = async () => {
    try {
      await AsyncStorage.multiRemove([
        "userToken",
        "userData",
        "userLoginDetailId",
        "userLoginTime",
        "last_known_location",
        "last_location_update",
        "last_sync_time",
        "last_activity_timestamp"
      ]);

      navigation.reset({
        index: 0,
        routes: [{ name: 'Login' }],
      });
    } catch (e) {
      console.log("Local logout failed:", e);
      setLogoutLoading(false);
      Alert.alert("Error", "Failed to clear local data. Please try again.");
    }
  };

  const getFullName = () => {
    if (user.firstName && user.lastName) return `${user.firstName} ${user.lastName}`;
    if (user.firstName) return user.firstName;
    if (user.lastName) return user.lastName;
    return "User";
  };

  const getInitials = () => {
    const fullName = getFullName();
    if (fullName === "User") return "U";
    const nameParts = fullName.split(' ');
    if (nameParts.length >= 2) return `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase();
    return fullName[0].toUpperCase();
  };

  const renderProfileImage = useMemo(() => {
    if (!hasImage || imageError) {
      return (
        <View style={styles.initialsContainer}>
          <Text style={styles.initialsText}>{getInitials()}</Text>
        </View>
      );
    }

    if (base64Uri) {
      return (
        <Image 
          source={{ uri: base64Uri }}
          style={styles.profileImage}
          resizeMode="cover"
        />
      );
    }

    const imageSource = Platform.OS === 'android' 
      ? { uri: `file://${imagePathRef.current}` }
      : { uri: imagePathRef.current };

    return (
      <Image 
        source={imageSource}
        style={styles.profileImage}
        onError={async () => {
          if (!base64Uri && !imageError) {
            const uri = await loadBase64Image();
            if (uri && isMounted.current) {
              setBase64Uri(uri);
              setImageError(false);
            } else {
              setImageError(true);
            }
          }
        }}
        resizeMode="cover"
      />
    );
  }, [hasImage, imageError, base64Uri, user]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, styles.centerContent]} edges={['top', 'left', 'right']}>
        <ActivityIndicator size="large" color="#3B6FD8" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right','bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" translucent={false} />
     <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Icon name="arrow-back" size={24} color="#1F2937" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.content}>
            <View style={styles.avatarSection}>
              <View style={styles.avatarContainer}>
                <View style={styles.avatarCircle}>
                  {renderProfileImage}
                </View>
                <TouchableOpacity style={styles.cameraButton}>
                  <Icon name="camera-outline" size={20} color="#fff" />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.infoSection}>
              <Text style={styles.userName}>{getFullName()}</Text>
              <Text style={styles.userRole}>{user.role}</Text>
              <View style={styles.badgeContainer}>
                <View style={styles.badge}>
                  <Icon name="id-card-outline" size={14} color="#3B6FD8" />
                  <Text style={styles.badgeText}>ID: {user.userId || "N/A"}</Text>
                </View>
                {/* {userLoginDetailId && (
                  // <View style={styles.badge}>
                  //   <Icon name="key-outline" size={14} color="#3B6FD8" />
                  //   <Text style={styles.badgeText}>Session: {userLoginDetailId}</Text>
                  // </View>
                )} */}
              </View>
            </View>

            <View style={styles.contactCard}>
              <View style={styles.contactItem}>
                <View style={styles.iconContainer}>
                  <Icon name="mail-outline" size={22} color="#3B6FD8" />
                </View>
                <View style={styles.contactContent}>
                  <Text style={styles.contactLabel}>Email</Text>
                  <Text style={styles.contactValue}>{user.email}</Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.contactItem}>
                <View style={styles.iconContainer}>
                  <Icon name="call-outline" size={22} color="#3B6FD8" />
                </View>
                <View style={styles.contactContent}>
                  <Text style={styles.contactLabel}>Mobile</Text>
                  <Text style={styles.contactValue}>{user.mobile}</Text>
                </View>
              </View>
            </View>

            <View style={styles.buttonContainer}>
              <TouchableOpacity 
                style={styles.actionButton}
                onPress={() => navigation.navigate('ChangePassword', { 
                  token: userToken, 
                  userId: user.userId, 
                  userEmail: user.email,
                  userLoginDetailId: userLoginDetailId
                })}
                disabled={logoutLoading}
              >
                <Icon name="lock-closed-outline" size={20} color="#fff" />
                <Text style={styles.buttonText}>Change Password</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.actionButton, styles.logoutButton, logoutLoading && styles.disabledButton]}
                onPress={handleLogout}
                disabled={logoutLoading}
              >
                {logoutLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Icon name="log-out-outline" size={20} color="#fff" />
                    <Text style={styles.buttonText}>Logout</Text>
                  </>
                )}
              </TouchableOpacity>
              {logoutStatus ? (
                <Text style={styles.logoutStatusText}>{logoutStatus}</Text>
              ) : null}
            </View>

            <Text style={styles.versionText}>Version 1.0.0</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F8FC' },
  centerContent: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1F2937' },
  backButton: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: { flexGrow: 1 },
  content: { flex: 1, alignItems: 'center', paddingHorizontal: 20, paddingTop: 30, paddingBottom: 20 },
  avatarSection: { alignItems: 'center', marginBottom: 20, width: '100%' },
  avatarContainer: { position: 'relative', marginBottom: 10 },
  avatarCircle: {
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: '#E6F0FA',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
    overflow: 'hidden',
  },
  profileImage: { width: '100%', height: '100%' },
  initialsContainer: { width: '100%', height: '100%', justifyContent: 'center', alignItems: 'center', backgroundColor: '#E6F0FA' },
  initialsText: { fontSize: 48, fontWeight: '700', color: '#3B6FD8' },
  cameraButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#3B6FD8',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  infoSection: { alignItems: 'center', marginBottom: 25, width: '100%' },
  userName: { fontSize: 26, fontWeight: '700', color: '#1F2937', marginBottom: 4, textAlign: 'center' },
  userRole: { fontSize: 16, color: '#3B6FD8', fontWeight: '600', marginBottom: 12, textAlign: 'center' },
  badgeContainer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  badge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#E6F0FA', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, gap: 6 },
  badgeText: { fontSize: 13, color: '#3B6FD8', fontWeight: '600' },
  contactCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 16,
    width: '100%',
    marginBottom: 30,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  contactItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  iconContainer: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E6F0FA', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  contactContent: { flex: 1 },
  contactLabel: { fontSize: 13, color: '#9CA3AF', fontWeight: '500', marginBottom: 2 },
  contactValue: { fontSize: 16, color: '#1F2937', fontWeight: '600' },
  divider: { height: 1, backgroundColor: '#E5E7EB', marginVertical: 4 },
  buttonContainer: { width: '100%', gap: 12 },
  actionButton: {
    backgroundColor: '#3B6FD8',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 10,
    shadowColor: '#3B6FD8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  logoutButton: { backgroundColor: '#DC2626', shadowColor: '#DC2626' },
  disabledButton: { opacity: 0.7 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  logoutStatusText: {
    textAlign: 'center',
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '600',
    marginTop: 8,
  },
  versionText: { marginTop: 30, fontSize: 12, color: '#9CA3AF' },
});

export default ProfileScreens;