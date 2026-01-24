import React, { useState, useEffect, useRef } from "react";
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
  Dimensions,
} from "react-native";
import { launchCamera } from "react-native-image-picker";
import Icon from "react-native-vector-icons/Ionicons";
import ViewShot from "react-native-view-shot";
import Geolocation from "react-native-geolocation-service";
import AsyncStorage from "@react-native-async-storage/async-storage";

const { width } = Dimensions.get("window");
const STORAGE_KEY = "MARKETING_DRAFT_DATA";
const MAX_PHOTOS = 30;

const MarketingScreen = ({ navigation, route }) => {
  // 1. EXTRACT user_id (Crucial for the API to work)
  const { token, user_id } = route.params || { token: null, user_id: null };

  const [reason, setReason] = useState("");
  const [photos, setPhotos] = useState([]);
  
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(true);

  const viewShotRef = useRef();
  const [tempCaptureData, setTempCaptureData] = useState(null);

  // 2. UPDATED API URL TO MATCH POSTMAN SCREENSHOT
  const API_URL = "http://192.168.23.80:5000/api/marketing";

  // --- 1. PERSISTENCE ---
  useEffect(() => {
    const loadDraft = async () => {
      try {
        const savedData = await AsyncStorage.getItem(STORAGE_KEY);
        if (savedData) {
          const parsed = JSON.parse(savedData);
          setReason(parsed.reason || "");
          setPhotos(parsed.photos || []);
        }
      } catch (error) {
        console.error("Failed to load draft", error);
      } finally {
        setLoadingDraft(false);
      }
    };
    loadDraft();
  }, []);

  useEffect(() => {
    if (!loadingDraft) {
      const saveDraft = async () => {
        const data = { reason, photos };
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      };
      saveDraft();
    }
  }, [reason, photos, loadingDraft]);

  const clearDraft = async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    setReason("");
    setPhotos([]);
  };

  // --- 2. LOCATION ---
  const getAddress = async (lat, long) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${long}&zoom=18&addressdetails=1`;
      const response = await fetch(url, { headers: { "User-Agent": "MarketingApp/1.0" } });
      const data = await response.json();
      return data.display_name || "Address not found";
    } catch (e) {
      return "Loc: " + lat + ", " + long;
    }
  };

  // --- 3. CAPTURE ---
  const handleCaptureBtn = async () => {
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert("Limit Reached", `You can only upload ${MAX_PHOTOS} photos.`);
      return;
    }

    if (Platform.OS === "android") {
      const granted = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.CAMERA,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      ]);
      if (
        granted[PermissionsAndroid.PERMISSIONS.CAMERA] !== PermissionsAndroid.RESULTS.GRANTED ||
        granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] !== PermissionsAndroid.RESULTS.GRANTED
      ) {
        Alert.alert("Permission Denied", "Camera & Location are required.");
        return;
      }
    }

    setIsCapturing(true);

    Geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const now = new Date();
        const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        
        const address = await getAddress(latitude, longitude);

        const options = { mediaType: "photo", quality: 1, saveToPhotos: false };
        launchCamera(options, (response) => {
          if (response.didCancel) {
            setIsCapturing(false);
          } else if (response.assets && response.assets.length > 0) {
            setTempCaptureData({
              uri: response.assets[0].uri,
              locationText: address,
              latLong: `Lat: ${latitude.toFixed(6)}  Long: ${longitude.toFixed(6)}`,
              time: dateStr,
            });
          } else {
            setIsCapturing(false);
          }
        });
      },
      (error) => {
        setIsCapturing(false);
        Alert.alert("Location Error", "Ensure GPS is ON and try again.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
    );
  };

  useEffect(() => {
    if (tempCaptureData && viewShotRef.current) {
      const timer = setTimeout(async () => {
        try {
          const watermarkedUri = await viewShotRef.current.capture();
          const newPhoto = {
            id: Date.now().toString(),
            uri: watermarkedUri,
            originalLocation: tempCaptureData.locationText,
            timestamp: tempCaptureData.time,
          };
          setPhotos((prev) => [...prev, newPhoto]);
          setTempCaptureData(null);
          setIsCapturing(false);
        } catch (err) {
          Alert.alert("Error", "Failed to process image.");
          setIsCapturing(false);
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [tempCaptureData]);

  const handleDeletePhoto = (id) => {
    Alert.alert("Delete Photo", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => setPhotos((prev) => prev.filter((p) => p.id !== id)) },
    ]);
  };

  // --- 4. SUBMIT (UPDATED FOR POSTMAN MATCHING) ---
  const handleSubmit = async () => {
    if (!reason.trim()) {
      Alert.alert("Missing Info", "Please enter a Reason/Description.");
      return;
    }
    if (photos.length === 0) {
      Alert.alert("Missing Info", "Please capture at least one photo.");
      return;
    }

    if (!user_id) {
        Alert.alert("Error", "User ID is missing. Please re-login.");
        return;
    }

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      
      // 1. user_id
      formData.append("user_id", String(user_id));
      
      // 2. description (mapped from 'reason')
      formData.append("description", reason);
      
      // 3. total_files (mapped from photos.length)
      formData.append("total_files", photos.length.toString());

      // 4. images (Loop through photos and append with key 'images')
      photos.forEach((p, index) => {
        formData.append("images", {
          uri: p.uri,
          type: "image/jpeg",
          name: `marketing_${index}_${p.id}.jpg`,
        });
      });

      console.log("Submitting to:", API_URL);

      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
          // NOTE: Do NOT set 'Content-Type': 'multipart/form-data' manually
        },
        body: formData,
      });

      const result = await response.json();

      if (response.ok && result.status === true) {
        await clearDraft();
        Alert.alert("Success", result.message || "Marketing activity submitted!", [
          { text: "OK", onPress: () => navigation.goBack() },
        ]);
      } else {
        Alert.alert("Upload Failed", result.message || "Server returned error.");
      }
    } catch (error) {
      console.error("Marketing Submit Error:", error);
      Alert.alert("Network Error", "Check connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- PHOTO ITEM COMPONENT ---
  const PhotoItem = ({ item }) => (
    <View style={styles.gridItemWrapper}>
      <View style={styles.photoCard}>
        <Image source={{ uri: item.uri }} style={styles.photoImage} />
        <View style={styles.photoMeta}>
          <Text style={styles.metaText} numberOfLines={1}>{item.originalLocation}</Text>
          <Text style={styles.metaSubText}>{item.timestamp}</Text>
        </View>
        <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeletePhoto(item.id)}>
          <Icon name="close-circle" size={24} color="#EF4444" />
        </TouchableOpacity>
      </View>
    </View>
  );

  if (loadingDraft) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#3B6FD8" />
        <Text>Restoring Session...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F5F8FC" translucent={true} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Marketing Activity</Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} nestedScrollEnabled={true}>
          
          <View style={styles.card}>
            <Text style={styles.label}>Reason / Description <Text style={styles.req}>*</Text></Text>
            <TextInput
              style={styles.textArea}
              placeholder="Describe the marketing activity..."
              value={reason}
              onChangeText={setReason}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
            />
          </View>

          <View style={styles.card}>
            <View style={styles.photoHeader}>
              <Text style={styles.label}>Photos ({photos.length}/{MAX_PHOTOS}) <Text style={styles.req}>*</Text></Text>
              <TouchableOpacity onPress={handleCaptureBtn} disabled={isCapturing} style={styles.addBtn}>
                 {isCapturing ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="camera" size={20} color="#fff" />}
                 <Text style={styles.addBtnText}>{isCapturing ? "Processing..." : "Add Photo"}</Text>
              </TouchableOpacity>
            </View>

            {photos.length === 0 ? (
              <View style={styles.emptyState}>
                <Icon name="images-outline" size={40} color="#D1D5DB" />
                <Text style={styles.emptyText}>No photos captured yet.</Text>
              </View>
            ) : (
              <ScrollView 
                style={styles.photosScrollView} 
                nestedScrollEnabled={true} 
              >
                <View style={styles.gridContainer}>
                  {photos.map((item) => (
                    <PhotoItem key={item.id} item={item} />
                  ))}
                </View>
              </ScrollView>
            )}
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, (isSubmitting || isCapturing) && styles.disabledBtn]}
            onPress={handleSubmit}
            disabled={isSubmitting || isCapturing}
          >
            {isSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Submit Activity</Text>}
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>

      {/* --- HIDDEN WATERMARK GENERATOR --- */}
      {tempCaptureData && (
        <View style={styles.hiddenContainer} pointerEvents="none">
          <ViewShot ref={viewShotRef} options={{ format: "jpg", quality: 0.8 }} style={styles.watermarkView}>
            <Image source={{ uri: tempCaptureData.uri }} style={styles.watermarkImage} />
            <View style={styles.watermarkOverlay}>
              <View style={styles.pill}><Text style={styles.pillText}>{tempCaptureData.time}</Text></View>
              <Text style={styles.overlayAddress} numberOfLines={2}>{tempCaptureData.locationText}</Text>
              <Text style={styles.overlayCoords}>{tempCaptureData.latLong}</Text>
            </View>
          </ViewShot>
        </View>
      )}
    </SafeAreaView>
  );
};

export default MarketingScreen;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F5F8FC", paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 0 },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    padding: 16, backgroundColor: "#fff", borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#1F2937" },
  backBtn: { padding: 4 },
  
  content: { padding: 16, paddingBottom: 40 },
  
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 16, marginBottom: 16, elevation: 2 },
  label: { fontSize: 14, fontWeight: "700", color: "#374151", marginBottom: 8 },
  req: { color: "#EF4444" },
  
  textArea: {
    backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 8,
    padding: 12, fontSize: 14, minHeight: 100, color: "#1F2937",
  },

  photoHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  addBtn: {
    backgroundColor: "#3B6FD8", flexDirection: "row", alignItems: "center", paddingHorizontal: 12,
    paddingVertical: 6, borderRadius: 20,
  },
  addBtnText: { color: "#fff", fontSize: 12, fontWeight: "600", marginLeft: 4 },
  
  emptyState: { alignItems: "center", paddingVertical: 20 },
  emptyText: { color: "#9CA3AF", fontSize: 13, marginTop: 8 },

  photosScrollView: {
    maxHeight: 400, 
    marginBottom: 10,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  gridItemWrapper: {
    width: '48%', 
    marginBottom: 12,
  },
  photoCard: {
    backgroundColor: "#F3F4F6", borderRadius: 8,
    overflow: "hidden", borderWidth: 1, borderColor: "#E5E7EB", position: "relative",
  },
  photoImage: { width: "100%", height: 120, resizeMode: "cover" },
  photoMeta: { padding: 8 },
  metaText: { fontSize: 10, color: "#374151", fontWeight: "600" },
  metaSubText: { fontSize: 9, color: "#6B7280" },
  deleteBtn: { position: "absolute", top: 4, right: 4, backgroundColor: "#fff", borderRadius: 12 },

  submitBtn: {
    backgroundColor: "#10B981", paddingVertical: 14, borderRadius: 10, alignItems: "center",
  },
  disabledBtn: { backgroundColor: "#A7F3D0" },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },

  hiddenContainer: {
    position: "absolute", left: -9999, top: 0,
    width: 800, height: 1000,
  },
  watermarkView: { flex: 1, backgroundColor: "#000" },
  watermarkImage: { width: "100%", height: "100%", resizeMode: "cover" },
  watermarkOverlay: {
    position: "absolute", bottom: 40, left: 30, right: 30,
    backgroundColor: "rgba(0,0,0,0.7)", borderRadius: 16, padding: 20,
    borderLeftWidth: 6, borderLeftColor: "#42E695",
  },
  pill: { backgroundColor: "#42E695", alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 4, marginBottom: 10 },
  pillText: { color: "#000", fontWeight: "bold", fontSize: 20 },
  overlayAddress: { color: "#fff", fontSize: 22, fontWeight: "bold", marginBottom: 8 },
  overlayCoords: { color: "#D1D5DB", fontSize: 18 },
});