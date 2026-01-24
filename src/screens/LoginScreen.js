import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  SafeAreaView,
  ActivityIndicator,
  Animated,
  Platform,
  Keyboard,
  PermissionsAndroid,
  Alert,
} from "react-native";
import axios from "axios";
import Geolocation from "react-native-geolocation-service";
import Icon from "react-native-vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";

const BASE_URL = Platform.OS === "android" ? "http://192.168.23.80:5000" : "http://127.0.0.1:5000";
const ACTIVITY_API = "http://192.168.23.80:5000/api/auth/user/activity";

const LoginScreen = ({ navigation }) => {
  const [email, setEmail] = useState("rohith.n@vishvin.com");
  const [password, setPassword] = useState("12345678");
  const [loading, setLoading] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const emailShake = useRef(new Animated.Value(0)).current;
  const passwordShake = useRef(new Animated.Value(0)).current;

  // == UPDATED BACKGROUND SYNC (FIXED GET BODY ERROR) ==
  useEffect(() => {
    const runSilentActivitySync = async () => {
      console.log("[DEBUG] Starting Background Sync Task...");
      try {
        const token = await AsyncStorage.getItem("userToken");
        const userJson = await AsyncStorage.getItem("userData");
        
        if (!token || !userJson) {
          console.log("[DEBUG] Abort: No token or user data found.");
          return;
        }

        const userData = JSON.parse(userJson);
        const lastSent = await AsyncStorage.getItem("last_activity_timestamp");
        const now = Date.now();

        if (lastSent && now - parseInt(lastSent) < 120000) {
          console.log(`[DEBUG] Abort: 2-minute gap not met.`);
          return;
        }

        const hasPermission = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        
        if (!hasPermission) {
          console.log("[DEBUG] Abort: Permission Missing.");
          return;
        }

        Geolocation.getCurrentPosition(
          async (position) => {
            const { latitude, longitude } = position.coords;
            
            // CONSTRUCT URL WITH QUERY PARAMS (NO BODY)
            const finalUrl = `${ACTIVITY_API}?latitude=${latitude}&longitude=${longitude}&user_id=${userData.id}`;
            console.log(`[DEBUG] Attempting GET to: ${finalUrl}`);

            try {
              const response = await fetch(finalUrl, {
                method: "GET",
                headers: {
                  "Content-Type": "application/json",
                  "Authorization": `Bearer ${token}`,
                },
                // REMOVED: body: JSON.stringify(...) - This was the cause of your crash
              });

              console.log("[DEBUG] Server Response Status:", response.status);
              
              if (response.ok) {
                await AsyncStorage.setItem("last_activity_timestamp", Date.now().toString());
                console.log("[DEBUG] Activity Logged Successfully.");
              } else {
                const errBody = await response.text();
                console.log("[DEBUG] Server rejected request:", errBody);
              }
            } catch (err) {
              console.log("[DEBUG] Network Fetch Error:", err.message);
            }
          },
          (err) => console.log("[DEBUG] Geo Error:", err.message),
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
        );
      } catch (e) {
        console.log("[DEBUG] Global Sync Error:", e);
      }
    };

    runSilentActivitySync();
  }, []);

  // == REMAINING LOGIN LOGIC (UNCHANGED) ==
  useEffect(() => {
    const checkLoginStatus = async () => {
      try {
        const userJson = await AsyncStorage.getItem("userData");
        const token = await AsyncStorage.getItem("userToken");
        const savedLocation = await AsyncStorage.getItem("lastLocation");
        if (userJson && token) {
          const userData = JSON.parse(userJson);
          if (userData.role !== "field_promoters") {
            await AsyncStorage.clear();
            return;
          }
          const now = new Date();
          const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
          navigation.replace("Dashboard", { username: userData.name, loginTime: timeString, loginLocation: savedLocation || "Unknown", token, userId: userData.id });
        }
      } catch (e) { console.log("Auto-login error", e); }
    };
    checkLoginStatus();
  }, []);

  const triggerShake = (animValue) => {
    Animated.sequence([
      Animated.timing(animValue, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  const handleLogin = async () => {
    Keyboard.dismiss();
    setLoading(true);
    try {
      const apiResponse = await axios.post(`${BASE_URL}/api/auth/login`, { email, password });
      if (apiResponse.data.status === true) {
        const userData = apiResponse.data.user;
        const token = apiResponse.data.token;
        if (userData.role !== "field_promoters") {
            setLoading(false);
            Alert.alert("Denied", "Authorized users only.");
            return; 
        }
        await AsyncStorage.setItem("userToken", token || ""); 
        await AsyncStorage.setItem("userData", JSON.stringify(userData));
        
        // Navigation Logic
        const now = new Date();
        const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        navigation.replace("Dashboard", { username: userData.name, loginTime: timeString, loginLocation: "Detecting...", token, userId: userData.id });
      } 
    } catch (error) {
      setLoading(false);
      Alert.alert("Login Failed", "Check credentials or network.");
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.innerContainer}>
        <Text style={styles.title}>HRMS Portal</Text>
        <Image source={require("../assets/VISHLOGO.jpg")} style={styles.logo} resizeMode="contain" />
        <View style={styles.card}>
          <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} />
          <View style={styles.passwordContainer}>
            <TextInput style={styles.passwordInput} secureTextEntry={!isPasswordVisible} value={password} onChangeText={setPassword} />
            <TouchableOpacity onPress={() => setIsPasswordVisible(!isPasswordVisible)}>
               <Icon name={isPasswordVisible ? "eye-off-outline" : "eye-outline"} size={20} color="#6B7280" />
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.button} onPress={handleLogin} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Login</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

export default LoginScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F0F4F8" },
  innerContainer: { flex: 1, justifyContent: "center", paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: "800", textAlign: "center", marginBottom: 20, color: "#1F2937" },
  logo: { width: 100, height: 100, alignSelf: "center", marginBottom: 30, borderRadius: 12 },
  card: { backgroundColor: "#fff", borderRadius: 20, padding: 24, elevation: 5 },
  input: { height: 50, backgroundColor: "#F9FAFB", borderRadius: 12, paddingHorizontal: 16, marginBottom: 15, borderWidth: 1, borderColor: "#E5E7EB" },
  passwordContainer: { flexDirection: "row", alignItems: "center", height: 50, backgroundColor: "#F9FAFB", borderRadius: 12, borderWidth: 1, borderColor: "#E5E7EB", paddingRight: 12, marginBottom: 20 },
  passwordInput: { flex: 1, paddingHorizontal: 16 },
  button: { height: 54, backgroundColor: "#3B6FD8", borderRadius: 12, justifyContent: "center", alignItems: "center" },
  buttonText: { color: "#fff", fontSize: 17, fontWeight: "700" },
});