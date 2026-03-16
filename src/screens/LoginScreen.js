import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
 TextInput,  TouchableOpacity,
  StyleSheet,
  Image,
  SafeAreaView,
  ActivityIndicator,
  Animated,
  Platform,
  Keyboard,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
} from "react-native";
import axios from "axios";
import Icon from "react-native-vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Geolocation from "react-native-geolocation-service";
import { PermissionsAndroid } from "react-native";
import { jwtDecode } from 'jwt-decode';
import { saveProfileImage, ensureImageDirectory } from '../utils/imageutils';

const BASE_URL = "https://angwfm.vishvin.com/wfms-service";
const ACTIVITY_API = "https://angwfm.vishvin.com/wfms-service/authService/login/userLoginDetails";

const LoginScreen = ({ navigation }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const passwordInputRef = useRef(null);
  const scrollViewRef = useRef(null);

  const emailShake = useRef(new Animated.Value(0)).current;
  const passwordShake = useRef(new Animated.Value(0)).current;
  const emailBorderColor = useRef(new Animated.Value(0)).current;
  const passwordBorderColor = useRef(new Animated.Value(0)).current;

  // ── Token expiry check ───────────────────────────────────────────────────────

  const isTokenExpired = (token) => {
    try {
      const { exp } = jwtDecode(token);
      if (!exp) return false;
      return exp < Date.now() / 1000;
    } catch (e) {
      console.log('[session] Token decode error:', e.message);
      return false;
    }
  };

  const clearSession = async () => {
    await AsyncStorage.multiRemove([
      "userToken",
      "userData",
      "userLoginDetailId",
      "userLoginTime",
      "last_known_location",
      "last_location_update",
      "last_sync_time",
      "last_activity_timestamp",
    ]);
  };

  // ── Session check on mount ───────────────────────────────────────────────────

  useEffect(() => {
    const checkExistingSession = async () => {
      try {
        const token = await AsyncStorage.getItem("userToken");
        const userJson = await AsyncStorage.getItem("userData");
        const storedLoginDetailId = await AsyncStorage.getItem("userLoginDetailId");
        const storedLoginTime = await AsyncStorage.getItem("userLoginTime");

        if (token && userJson) {
          if (isTokenExpired(token)) {
            console.log('[session] Token expired — clearing and staying on login');
            await clearSession();
            return;
          }

          console.log('[session] Token valid — restoring session');
          const userData = JSON.parse(userJson);

          navigation.replace("Dashboard", {
            username: userData.FirstName,
            loginTime: storedLoginTime || "--:--",
            loginLocation: "Restored Session",
            token,
            userId: userData.UserId,
            userEmail: userData.Email,
            userLoginDetailId: storedLoginDetailId,
          });
        }
      } catch (error) {
        console.log('[session] Error checking session:', error);
      } finally {
        setCheckingSession(false);
      }
    };
    checkExistingSession();
  }, []);

  // ── Emoji stripper helper ────────────────────────────────────────────────────

  const stripEmojis = (text) =>
    text.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "");

  // ── Input handlers ───────────────────────────────────────────────────────────

  const onEmailChange = (text) => {
    // Strip spaces and emojis
    const cleanEmail = stripEmojis(text.replace(/\s/g, ""));
    setEmail(cleanEmail);
    if (emailError) {
      setEmailError("");
      Animated.timing(emailBorderColor, { toValue: 0, duration: 300, useNativeDriver: false }).start();
    }
  };

  const onPasswordChange = (text) => {
    // Strip spaces and emojis
    const cleanPassword = stripEmojis(text.replace(/\s/g, ""));
    setPassword(cleanPassword);
    if (passwordError) {
      setPasswordError("");
      Animated.timing(passwordBorderColor, { toValue: 0, duration: 300, useNativeDriver: false }).start();
    }
  };

  const triggerShake = (animValue, borderColorAnim) => {
    Animated.sequence([
      Animated.timing(animValue, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
    Animated.timing(borderColorAnim, { toValue: 1, duration: 300, useNativeDriver: false }).start();
  };

  const validateEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const getCurrentDateTime = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  };

  const requestLocationPermission = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          { title: "Location Permission", message: "This app needs access to your location.", buttonPositive: "OK" }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch { return false; }
    }
    return true;
  };

  const getCurrentLocation = () =>
    new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        (err) => { console.log("Location error:", err); reject(err); },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
      );
    });

  const sendLoginActivity = async (userId, token) => {
    try {
      const hasPermission = await requestLocationPermission();
      if (!hasPermission) return null;
      const location = await getCurrentLocation();
      const response = await axios.post(ACTIVITY_API, {
        flagId: 1,
        UserId: parseInt(userId),
        DeviceDateTime: getCurrentDateTime(),
        Latitude: location.latitude,
        Longitude: location.longitude,
      }, {
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      });
      if (response.data?.status === true) {
        const id = response.data.UserLoginDetailId;
        if (id) {
          await AsyncStorage.setItem("userLoginDetailId", id.toString());
          return id;
        }
      }
      return null;
    } catch (error) {
      console.log("Activity API error:", error.response?.data || error.message);
      return null;
    }
  };

  // ── Login ────────────────────────────────────────────────────────────────────

  const handleLogin = async () => {
    Keyboard.dismiss();
    let isValid = true;

    setEmailError("");
    setPasswordError("");
    Animated.timing(emailBorderColor, { toValue: 0, duration: 300, useNativeDriver: false }).start();
    Animated.timing(passwordBorderColor, { toValue: 0, duration: 300, useNativeDriver: false }).start();

    if (!email || email.trim().length === 0) {
      setEmailError("Email is required");
      triggerShake(emailShake, emailBorderColor);
      isValid = false;
    } else if (!validateEmail(email)) {
      setEmailError("Please enter a valid email address");
      triggerShake(emailShake, emailBorderColor);
      isValid = false;
    }

    if (!password || password.length === 0) {
      setPasswordError("Password is required");
      triggerShake(passwordShake, passwordBorderColor);
      isValid = false;
    }

    if (!isValid) return;

    setLoading(true);
    try {
      const apiResponse = await axios.post(`${BASE_URL}/authService/login`, {
        email: email.trim(),
        password,
      });

      if (apiResponse.data.status === true) {
        const userData = apiResponse.data.user;
        const token = apiResponse.data.token;

        if (userData.RoleId !== 2) {
          setLoading(false);
          Alert.alert("Access Denied", "Authorized Field Executives only.");
          return;
        }

        await ensureImageDirectory();

        let profileImagePath = null;
        if (userData.UserPhoto?.length > 0) {
          try {
            profileImagePath = await saveProfileImage(userData.UserId, userData.UserPhoto[0]);
          } catch (imageError) {
            console.error('Failed to save profile image:', imageError);
          }
        }

        const userDataToStore = { ...userData, hasProfileImage: !!profileImagePath, UserPhoto: undefined };
        await AsyncStorage.setItem("userToken", token || "");
        await AsyncStorage.setItem("userData", JSON.stringify(userDataToStore));

        const now = new Date();
        const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        await AsyncStorage.setItem("userLoginTime", timeString);

        Alert.alert("Getting Location", "Please wait while we get your current location...", [{ text: "OK" }], { cancelable: false });

        const userLoginDetailId = await sendLoginActivity(userData.UserId, token);

        navigation.replace("Dashboard", {
          username: userData.FirstName,
          loginTime: timeString,
          loginLocation: "Detecting...",
          token,
          userId: userData.UserId,
          userEmail: userData.Email,
          userLoginDetailId,
        });
      } else {
        setLoading(false);
        const errorMessage = apiResponse.data.message || "Login failed";
        if (errorMessage.toLowerCase().includes("email")) {
          setEmailError(errorMessage); triggerShake(emailShake, emailBorderColor);
        } else if (errorMessage.toLowerCase().includes("password")) {
          setPasswordError(errorMessage); triggerShake(passwordShake, passwordBorderColor);
        } else {
          setEmailError(errorMessage); setPasswordError(errorMessage);
          triggerShake(emailShake, emailBorderColor); triggerShake(passwordShake, passwordBorderColor);
        }
      }
    } catch (error) {
      setLoading(false);
      if (error.response?.data) {
        const serverMsg = error.response.data.message || "Login failed";
        if (serverMsg.toLowerCase().includes("email")) {
          setEmailError(serverMsg); triggerShake(emailShake, emailBorderColor);
        } else if (serverMsg.toLowerCase().includes("password")) {
          setPasswordError(serverMsg); triggerShake(passwordShake, passwordBorderColor);
        } else {
          setEmailError(serverMsg); setPasswordError(serverMsg);
          triggerShake(emailShake, emailBorderColor); triggerShake(passwordShake, passwordBorderColor);
        }
      } else {
        Alert.alert("Network Error", "Cannot connect to server. Check your IP/Port.");
      }
    }
  };

  // ── Interpolations ───────────────────────────────────────────────────────────

  const emailBorderColorInterpolation = emailBorderColor.interpolate({ inputRange: [0, 1], outputRange: ['#E5E7EB', '#EF4444'] });
  const passwordBorderColorInterpolation = passwordBorderColor.interpolate({ inputRange: [0, 1], outputRange: ['#E5E7EB', '#EF4444'] });

  const handlePasswordFocus = () => {
    setTimeout(() => scrollViewRef.current?.scrollTo({ y: 300, animated: true }), 100);
  };

  if (checkingSession) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#3B6FD8" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flexContainer}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContainer}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View style={styles.innerContainer}>
            <View style={styles.contentWrapper}>
              <Text style={styles.title}>Sourcing Portal</Text>
              <Image source={require("../assets/ang2.png")} style={styles.logo} resizeMode="contain" />
              <View style={styles.card}>

                {/* Email */}
                <Text style={styles.inputLabel}>Email</Text>
                <Animated.View style={{ transform: [{ translateX: emailShake }] }}>
                  <Animated.View style={[styles.inputContainer, { borderColor: emailBorderColorInterpolation }]}>
                    <Icon name="mail-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                    <TextInput
                      style={styles.input}
                      placeholder="Enter your email"
                      placeholderTextColor="#9CA3AF"
                      value={email}
                      onChangeText={onEmailChange}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      returnKeyType="next"
                      onSubmitEditing={() => passwordInputRef.current?.focus()}
                      blurOnSubmit={false}
                    />
                  </Animated.View>
                </Animated.View>
                {emailError ? (
                  <Animated.View style={styles.errorContainer}>
                    <Icon name="alert-circle" size={14} color="#EF4444" />
                    <Text style={styles.errorText}>{emailError}</Text>
                  </Animated.View>
                ) : null}

                {/* Password */}
                <Text style={[styles.inputLabel, styles.passwordLabel]}>Password</Text>
                <Animated.View style={{ transform: [{ translateX: passwordShake }] }}>
                  <Animated.View style={[styles.inputContainer, { borderColor: passwordBorderColorInterpolation }]}>
                    <Icon name="lock-closed-outline" size={20} color="#9CA3AF" style={styles.inputIcon} />
                    <TextInput
                      ref={passwordInputRef}
                      style={styles.input}
                      secureTextEntry={!isPasswordVisible}
                      placeholder="Enter your password"
                      placeholderTextColor="#9CA3AF"
                      value={password}
                      onChangeText={onPasswordChange}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="done"
                      onSubmitEditing={handleLogin}
                      onFocus={handlePasswordFocus}
                    />
                    <TouchableOpacity onPress={() => setIsPasswordVisible(!isPasswordVisible)} style={styles.eyeIcon}>
                      <Icon name={isPasswordVisible ? "eye-off-outline" : "eye-outline"} size={20} color="#6B7280" />
                    </TouchableOpacity>
                  </Animated.View>
                </Animated.View>
                {passwordError ? (
                  <Animated.View style={styles.errorContainer}>
                    <Icon name="alert-circle" size={14} color="#EF4444" />
                    <Text style={styles.errorText}>{passwordError}</Text>
                  </Animated.View>
                ) : null}

                <TouchableOpacity style={styles.forgotPassword}>
                  <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.button, loading && styles.buttonDisabled]}
                  onPress={handleLogin}
                  disabled={loading}
                >
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Login</Text>}
                </TouchableOpacity>

              </View>
            </View>
          </View>

          <View style={styles.footer}>
            <Text style={styles.appName}>ANG FieldX</Text>
            <View style={styles.footerContent}>
              <Image source={require("../assets/VISHLOGO.jpg")} style={styles.footerLogo} resizeMode="contain" />
              <Text style={styles.footerText}>Developed and maintained by Vishvin Technology Pvt Ltd</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F0F4F8" },
  flexContainer: { flex: 1 },
  scrollContainer: { flexGrow: 1, justifyContent: 'space-between' },
  innerContainer: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 40 : 20,
    paddingBottom: 20,
  },
  contentWrapper: { width: '100%', alignItems: 'center' },
  title: { fontSize: 32, fontWeight: "800", textAlign: "center", color: "#1F2937", marginBottom: 10 },
  logo: { width: 280, height: 160, marginTop: 10, marginBottom: 0 },
  card: {
    width: '100%',
    backgroundColor: "#fff",
    borderRadius: 25,
    padding: 24,
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.15,
    shadowRadius: 15,
    marginTop: 10,
  },
  inputLabel: { fontSize: 14, fontWeight: "600", color: "#374151", marginBottom: 6, marginLeft: 4 },
  passwordLabel: { marginTop: 16 },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    height: 55,
    backgroundColor: "#F9FAFB",
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    marginBottom: 4,
    paddingHorizontal: 16,
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, height: "100%", fontSize: 16, color: "#1F2937", padding: 0 },
  eyeIcon: { padding: 8 },
  errorContainer: { flexDirection: "row", alignItems: "center", marginBottom: 8, marginLeft: 5, marginTop: 2 },
  errorText: { color: "#EF4444", fontSize: 12, fontWeight: "500", marginLeft: 4, flex: 1 },
  forgotPassword: { alignSelf: "flex-end", marginBottom: 24, marginTop: 12 },
  forgotPasswordText: { color: "#3B6FD8", fontSize: 14, fontWeight: "600" },
  button: {
    height: 55,
    backgroundColor: "#3B6FD8",
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#3B6FD8",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  buttonDisabled: { backgroundColor: "#9CA3AF", shadowOpacity: 0.1 },
  buttonText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  footer: { paddingVertical: 15, alignItems: "center", backgroundColor: "#F0F4F8", marginTop: 20 },
  appName: { fontSize: 14, fontWeight: "700", color: "#4B5563", marginBottom: 4 },
  footerContent: { flexDirection: "row", alignItems: "center" },
  footerLogo: { width: 20, height: 20, marginRight: 8, borderRadius: 4 },
  footerText: { fontSize: 10, color: "#9CA3AF", fontWeight: "600" },
});

export default LoginScreen;