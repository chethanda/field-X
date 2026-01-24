import React, { useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  Image,
  Alert,
  Platform,
  ActivityIndicator,
  PermissionsAndroid,
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  Linking,
} from "react-native";
import { launchCamera } from "react-native-image-picker";
import Icon from "react-native-vector-icons/Ionicons";
import ViewShot from "react-native-view-shot"; 
import Geolocation from 'react-native-geolocation-service'; 

const MobilisationScreen = ({ navigation, route }) => {
  // 1. EXTRACT user_id & token
  // If user_id is null here, you MUST update LoginScreen.js and DashboardScreen.js (see previous answer)
  const { token, user_id } = route.params || { token: null, user_id: null };

  const [reason, setReason] = useState("");
  const [originalPhoto, setOriginalPhoto] = useState(null); 
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Location Data State
  const [locationData, setLocationData] = useState(null);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [locationError, setLocationError] = useState(false); 

  const viewShotRef = useRef();

  // 2. CONFIGURATION - MATCHING YOUR POSTMAN SCREENSHOT
  // Note: 'mobilezation' spelling from your screenshot
  const API_IP = "192.168.23.80"; // Your computer's Wi-Fi IP
  const API_URL = `http://${API_IP}:5000/api/mobilezation`;

  // --- PERMISSIONS ---
  const requestPermissions = async () => {
    if (Platform.OS === "android") {
      try {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.CAMERA,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ]);
        return (
          granted[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED &&
          granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === PermissionsAndroid.RESULTS.GRANTED
        );
      } catch (err) {
        return false;
      }
    }
    return true;
  };

  const openLocationSettings = () => {
    if (Platform.OS === 'android') {
      Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
    } else {
      Linking.openSettings();
    }
  };

  const getAddressFromCoordinates = async (latitude, longitude) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
      const response = await fetch(url, { headers: { 'User-Agent': 'MobilisationApp/1.0' } });
      const data = await response.json();
      if (data && data.display_name) return data.display_name;
      return "Address lookup failed";
    } catch (error) {
      console.error("Geocoding Error:", error);
      return "Unable to fetch address";
    }
  };

  const getCurrentLocation = () => {
    setLoadingLocation(true);
    setLocationError(false); 
    setLocationData(null); 
    
    Geolocation.getCurrentPosition(
        async (position) => {
            const { latitude, longitude } = position.coords;
            const now = new Date();
            const dateStr = `${String(now.getDate()).padStart(2,'0')}/${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
            
            const realAddress = await getAddressFromCoordinates(latitude, longitude);

            setLocationData({
                latitude: latitude.toFixed(6),
                longitude: longitude.toFixed(6),
                address: realAddress, 
                dateTime: dateStr,
            });
            setLoadingLocation(false);
            setLocationError(false);
        },
        (error) => {
            console.log(error.code, error.message);
            setLoadingLocation(false);
            setLocationError(true);
            if (error.code === 2) {
                Alert.alert(
                    "GPS Required",
                    "Your GPS is turned off.",
                    [{ text: "Cancel", style: "cancel" }, { text: "Turn On GPS", onPress: openLocationSettings }]
                );
            } else {
                Alert.alert("Error", "Location fetch failed.");
            }
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
    );
  };

  const handleCapturePhoto = async () => {
    const hasPermission = await requestPermissions();
    if (!hasPermission) {
        Alert.alert("Permission Denied", "Camera and Location permissions are required.");
        return;
    }
    getCurrentLocation();

    const options = {
        mediaType: "photo",
        cameraType: "back",
        quality: 1, 
        saveToPhotos: false, 
    };

    launchCamera(options, (response) => {
      if (response.assets && response.assets.length > 0) {
        setOriginalPhoto(response.assets[0]);
      }
    });
  };

  const handleRemovePhoto = () => {
      setOriginalPhoto(null);
      setLocationData(null);
      setLocationError(false);
  };

  // --- 3. SUBMIT HANDLER ---
  const handleSubmit = async () => {
    if (!reason.trim() || !originalPhoto || !locationData) return;

    // VALIDATION: Check for User ID
    if (!user_id) {
        Alert.alert("Error", "User ID is missing. Please re-login.");
        return;
    }

    setIsSubmitting(true);

    try {
        // 1. Create the Watermarked Image
        const watermarkedUri = await viewShotRef.current.capture();

        // 2. Prepare Form Data
        const formData = new FormData();
        
        // Exact keys from your Postman Screenshot:
        formData.append('user_id', String(user_id)); 
        formData.append('description', reason); 
        formData.append('images', {
            uri: watermarkedUri, 
            type: 'image/jpeg',
            name: `geo_tagged_${Date.now()}.jpg`,
        });

        // (Optional) Sending location if needed, though Postman didn't show it
        formData.append('latitude', String(locationData.latitude));
        formData.append('longitude', String(locationData.longitude));
        formData.append('address', locationData.address);

        console.log("Submitting to:", API_URL);

        // 3. Send Request
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: {
                'Authorization': token ? `Bearer ${token}` : '',
                // IMPORTANT: Do NOT set 'Content-Type': 'multipart/form-data'
                // fetch handles boundary automatically
            },
            body: formData,
        });

        const result = await response.json();

        if (response.ok && result.status === true) {
             Alert.alert("Success", result.message || "Mobilization created successfully!", [{
                text: "OK", onPress: () => navigation.goBack()
            }]);
        } else {
            Alert.alert("API Error", result.message || "Failed to submit.");
        }

    } catch (error) {
        console.error("Submit Error:", error);
        Alert.alert("Error", "Failed to connect. Check your internet or server URL.");
    } finally {
        setIsSubmitting(false);
    }
  };

  const isFormValid = reason.trim().length > 0 && originalPhoto !== null && locationData !== null;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F5F8FC" translucent={true} />
      
      <View style={styles.stickyHeader}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
           <Icon name="arrow-back" size={24} color="#2F6FED" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mobilisation</Text>
        <View style={{ width: 30 }} /> 
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.keyboardAvoidingView}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          
          <View style={styles.card}>
            <Text style={styles.label}>Reason / Description <Text style={styles.required}>*</Text></Text>
            <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Enter details..."
                value={reason}
                onChangeText={setReason}
                multiline={true}
                numberOfLines={4}
                textAlignVertical="top"
            />

            <Text style={styles.label}>Geo-Tagged Photo <Text style={styles.required}>*</Text></Text>
            
            {originalPhoto ? (
                <View style={styles.previewWrapper}>
                    <ViewShot ref={viewShotRef} options={{ format: "jpg", quality: 0.8 }} style={styles.shotContainer}>
                        
                        <Image source={{ uri: originalPhoto.uri }} style={styles.previewImage} />
                        
                        {locationData && (
                            <View style={styles.geoOverlay}>
                                <View style={styles.datePill}>
                                    <Text style={styles.dateText}>{locationData.dateTime}</Text>
                                </View>
                                <View style={styles.geoRow}>
                                    <View style={styles.geoInfo}>
                                        <Text style={styles.addressText} numberOfLines={3}>
                                            {locationData.address}
                                        </Text>
                                        <Text style={styles.latLongText}>
                                            Lat: {locationData.latitude}  Long: {locationData.longitude}
                                        </Text>
                                    </View>
                                </View>
                            </View>
                        )}
                        
                        {loadingLocation && (
                             <View style={styles.loadingOverlay}>
                                 <ActivityIndicator size="large" color="#42E695" />
                                 <Text style={styles.overlayText}>Fetching Location...</Text>
                             </View>
                        )}

                        {locationError && !loadingLocation && (
                             <View style={styles.loadingOverlay}>
                                 <Icon name="warning" size={40} color="#EF4444" />
                                 <Text style={styles.overlayText}>Location Failed</Text>
                                 <TouchableOpacity style={styles.retryButton} onPress={getCurrentLocation}>
                                    <Icon name="refresh" size={16} color="#000" />
                                    <Text style={styles.retryText}>Retry GPS</Text>
                                 </TouchableOpacity>
                             </View>
                        )}

                    </ViewShot>

                    <TouchableOpacity style={styles.removeButton} onPress={handleRemovePhoto}>
                        <Icon name="trash-outline" size={20} color="#fff" />
                    </TouchableOpacity>
                </View>
            ) : (
                <TouchableOpacity style={styles.uploadBox} onPress={handleCapturePhoto}>
                    <View style={styles.iconCircle}>
                        <Icon name="camera" size={32} color="#4F7EDC" />
                    </View>
                    <Text style={styles.uploadTitle}>Capture Photo</Text>
                    <Text style={styles.uploadSubtitle}>Click to open camera</Text>
                </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[
                styles.submitBtn, 
                (!isFormValid || isSubmitting) && styles.submitBtnDisabled
            ]}
            onPress={handleSubmit}
            disabled={!isFormValid || isSubmitting}
          >
            {isSubmitting ? (
                 <ActivityIndicator color="#fff" />
            ) : (
                 <Text style={styles.submitText}>
                    {locationError ? "Fix Location Issue" : "Submit Activity"}
                 </Text>
            )}
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default MobilisationScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1, 
    backgroundColor: "#F5F8FC",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 0,
  },
  stickyHeader: {
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    elevation: 2,
  },
  backButton: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#1F2937" },
  keyboardAvoidingView: { flex: 1 },
  scrollContent: { padding: 20 },
  card: {
      backgroundColor: '#fff',
      borderRadius: 12,
      padding: 16,
      elevation: 2,
      marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 8,
    color: "#374151",
    marginTop: 10,
  },
  required: { color: "red" },
  input: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: "#1F2937", 
  },
  textArea: { minHeight: 100 },
  uploadBox: {
      borderWidth: 2,
      borderColor: "#E5E7EB",
      borderStyle: 'dashed',
      borderRadius: 12,
      backgroundColor: "#F9FAFB",
      height: 250,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 5,
  },
  iconCircle: {
      width: 60, height: 60, borderRadius: 30, backgroundColor: "#EFF6FF",
      justifyContent: 'center', alignItems: 'center', marginBottom: 10,
  },
  uploadTitle: { fontSize: 16, fontWeight: "600", color: "#4B5563" },
  uploadSubtitle: { fontSize: 12, color: "#9CA3AF", marginTop: 4 },
  previewWrapper: {
      marginTop: 5,
      borderRadius: 12,
      overflow: 'hidden',
      position: 'relative',
      height: 400, 
  },
  shotContainer: {
      flex: 1,
      backgroundColor: '#000', 
  },
  previewImage: {
      width: '100%',
      height: '100%',
      resizeMode: 'cover',
  },
  geoOverlay: {
      position: 'absolute',
      bottom: 20,
      left: 15,
      right: 15,
      backgroundColor: 'rgba(30, 30, 30, 0.85)',
      borderRadius: 12,
      padding: 15,
      borderLeftWidth: 4,
      borderLeftColor: '#42E695',
  },
  datePill: {
      backgroundColor: '#42E695', 
      alignSelf: 'flex-start',
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 4,
      marginBottom: 10,
  },
  dateText: {
      color: '#000',
      fontWeight: 'bold',
      fontSize: 14,
  },
  geoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
  },
  geoInfo: {
      flex: 1,
      marginRight: 10,
  },
  addressText: {
      color: '#fff',
      fontSize: 13,
      fontWeight: '600',
      marginBottom: 6,
      lineHeight: 18,
  },
  latLongText: {
      color: '#D1D5DB',
      fontSize: 11,
      marginTop: 4,
  },
  loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.6)',
      justifyContent: 'center',
      alignItems: 'center',
  },
  overlayText: {
      color:'#fff', 
      marginTop:10, 
      fontWeight:'bold',
      fontSize: 16, 
      textShadowColor:'black', 
      textShadowRadius: 5
  },
  retryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#42E695',
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      marginTop: 15,
  },
  retryText: {
      color: '#000',
      fontWeight: 'bold',
      marginLeft: 6,
  },
  removeButton: {
      position: 'absolute',
      top: 15,
      right: 15,
      backgroundColor: 'rgba(239, 68, 68, 0.9)',
      padding: 10,
      borderRadius: 25,
      zIndex: 10,
  },
  submitBtn: {
    backgroundColor: "#3B6FD8",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    backgroundColor: "#9CA3AF", 
    opacity: 0.7,
  },
  submitText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
});