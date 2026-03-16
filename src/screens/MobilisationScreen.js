import React, { useState, useEffect, useRef, useCallback, memo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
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
import { SafeAreaView } from "react-native-safe-area-context";
import ViewShot from "react-native-view-shot";
import Geolocation from "react-native-geolocation-service";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Video from "react-native-video";

const { width } = Dimensions.get("window");
const STORAGE_KEY = "MOBILISATION_DRAFT_DATA";
const MAX_MEDIA_PER_COMPONENT = 30;
const API_URL = "https://angwfm.vishvin.com/wfms-service/mobilisation/";

// ─── Emoji filter helper ──────────────────────────────────────────────────────
const removeEmojis = (text) => {
  return text.replace(
    /[\u{1F600}-\u{1F64F}|\u{1F300}-\u{1F5FF}|\u{1F680}-\u{1F6FF}|\u{1F700}-\u{1F77F}|\u{1F780}-\u{1F7FF}|\u{1F800}-\u{1F8FF}|\u{1F900}-\u{1F9FF}|\u{1FA00}-\u{1FA6F}|\u{1FA70}-\u{1FAFF}|\u{2600}-\u{26FF}|\u{2700}-\u{27BF}|\u{FE00}-\u{FE0F}|\u{1F1E0}-\u{1F1FF}|\u{200D}|\u{20E3}|\u{FE0F}|\u{E0020}-\u{E007F}|\u{231A}-\u{231B}|\u{23E9}-\u{23F3}|\u{23F8}-\u{23FA}|\u{25AA}-\u{25AB}|\u{25B6}|\u{25C0}|\u{25FB}-\u{25FE}|\u{2614}-\u{2615}|\u{2648}-\u{2653}|\u{267F}|\u{2693}|\u{26A1}|\u{26AA}-\u{26AB}|\u{26BD}-\u{26BE}|\u{26C4}-\u{26C5}|\u{26CE}|\u{26D4}|\u{26EA}|\u{26F2}-\u{26F3}|\u{26F5}|\u{26FA}|\u{26FD}|\u{2702}|\u{2705}|\u{2708}-\u{270D}|\u{270F}|\u{2712}|\u{2714}|\u{2716}|\u{271D}|\u{2721}|\u{2728}|\u{2733}-\u{2734}|\u{2744}|\u{2747}|\u{274C}|\u{274E}|\u{2753}-\u{2755}|\u{2757}|\u{2763}-\u{2764}|\u{2795}-\u{2797}|\u{27A1}|\u{27B0}|\u{27BF}|\u{2934}-\u{2935}|\u{2B05}-\u{2B07}|\u{2B1B}-\u{2B1C}|\u{2B50}|\u{2B55}|\u{3030}|\u{303D}|\u{3297}|\u{3299}]/gu,
    ""
  );
};

// ─── MediaItem ────────────────────────────────────────────────────────────────

const MediaItem = memo(({ item, componentId, onPreview, onDelete, formatDuration }) => (
  <TouchableOpacity style={styles.gridItemWrapper} onPress={() => onPreview(item)}>
    <View style={styles.mediaCard}>
      {item.type === "photo" ? (
        <Image source={{ uri: item.uri }} style={styles.mediaImage} />
      ) : (
        <View style={styles.videoPreview}>
          <Image source={{ uri: item.uri }} style={styles.mediaImage} resizeMode="cover" />
          <View style={styles.videoOverlay}>
            <Icon name="play-circle" size={40} color="#FFFFFF" />
            <Text style={styles.videoDuration}>{formatDuration(item.duration)}</Text>
          </View>
          <View style={styles.videoBadge}>
            <Icon name="videocam" size={12} color="#FFFFFF" />
            <Text style={styles.videoBadgeText}>VIDEO</Text>
          </View>
        </View>
      )}
      <View style={styles.mediaMeta}>
        <Text style={styles.metaText} numberOfLines={1}>{item.originalLocation}</Text>
        <Text style={styles.metaSubText}>{item.timestamp}</Text>
      </View>
      <TouchableOpacity style={styles.deleteBtn} onPress={() => onDelete(componentId, item.id)}>
        <Icon name="close-circle" size={24} color="#EF4444" />
      </TouchableOpacity>
    </View>
  </TouchableOpacity>
));

// ─── MobilisationComponent ────────────────────────────────────────────────────

const MobilisationComponent = memo(({
  component, index, totalComponents,
  activeComponentId, tempCaptureData,
  onReasonChange, onPhotoCapture, onVideoCapture,
  onDeleteComponent, onPreviewMedia, onDeleteMedia, formatDuration,
  validationError,
}) => {
  const mediaList = component.media || [];
  const missingDescription = validationError?.missingDescription;
  const missingMedia = validationError?.missingMedia;

  return (
    <View style={styles.componentContainer}>
      <View style={styles.componentHeader}>
        <Text style={styles.componentTitle}>Activity #{index + 1}</Text>
        {totalComponents > 1 && (
          <TouchableOpacity onPress={() => onDeleteComponent(component.id)} style={styles.componentDeleteBtn}>
            <Icon name="trash-outline" size={20} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>

      {/* Inline validation banner for this activity */}
      {(missingDescription || missingMedia) && (
        <View style={styles.activityErrorBanner}>
          <Icon name="alert-circle-outline" size={16} color="#B91C1C" style={{ marginRight: 6 }} />
          <Text style={styles.activityErrorText}>
            {missingDescription && missingMedia
              ? "Description and media are required."
              : missingDescription
              ? "Description is required."
              : "At least one photo or video is required."}
          </Text>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.label}>
          Reason / Description <Text style={styles.req}>*</Text>
        </Text>
        <TextInput
          style={[styles.textArea, missingDescription && styles.inputError]}
          placeholder="Describe the mobilisation activity..."
          value={component.reason}
          onChangeText={(text) => {
            // Strip emojis before passing to handler
            const cleaned = removeEmojis(text);
            onReasonChange(component.id, cleaned);
          }}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          blurOnSubmit={false}
        />
        {missingDescription && (
          <Text style={styles.fieldErrorText}>Description is required.</Text>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.mediaHeader}>
          <Text style={styles.label}>
            Media ({mediaList.length}/{MAX_MEDIA_PER_COMPONENT}) <Text style={styles.req}>*</Text>
          </Text>
          <View style={styles.buttonGroup}>
            <TouchableOpacity
              onPress={() => onPhotoCapture(component.id)}
              disabled={activeComponentId !== null || mediaList.length >= MAX_MEDIA_PER_COMPONENT}
              style={[
                styles.mediaBtn,
                styles.photoBtn,
                (activeComponentId !== null || mediaList.length >= MAX_MEDIA_PER_COMPONENT) && styles.disabledMediaBtn,
              ]}
            >
              {activeComponentId === component.id && tempCaptureData?.type === "photo" ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Icon name="camera" size={16} color="#fff" />
              )}
              <Text style={styles.mediaBtnText}>Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onVideoCapture(component.id)}
              disabled={activeComponentId !== null || mediaList.length >= MAX_MEDIA_PER_COMPONENT}
              style={[
                styles.mediaBtn,
                styles.videoBtn,
                (activeComponentId !== null || mediaList.length >= MAX_MEDIA_PER_COMPONENT) && styles.disabledMediaBtn,
              ]}
            >
              {activeComponentId === component.id && tempCaptureData?.type === "video" ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Icon name="videocam" size={16} color="#fff" />
              )}
              <Text style={styles.mediaBtnText}>Video</Text>
            </TouchableOpacity>
          </View>
        </View>

        {mediaList.length === 0 ? (
          <View style={[styles.emptyMediaState, missingMedia && styles.emptyMediaStateError]}>
            <Icon name="images-outline" size={30} color={missingMedia ? "#EF4444" : "#D1D5DB"} />
            <Text style={[styles.emptyMediaText, missingMedia && styles.emptyMediaTextError]}>
              {missingMedia
                ? "Please add at least one photo or video."
                : "No photos or videos added yet."}
            </Text>
          </View>
        ) : (
          <View style={styles.mediaGrid}>
            {mediaList.map((item) => (
              <MediaItem
                key={item.id}
                item={item}
                componentId={component.id}
                onPreview={onPreviewMedia}
                onDelete={onDeleteMedia}
                formatDuration={formatDuration}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );
});

// ─── MobilisationScreen ───────────────────────────────────────────────────────

const MobilisationScreen = ({ navigation, route }) => {
  const { token, userId, user_id } = route.params || {};
  const effectiveUserId = userId || user_id || null;

  const [mobilisationComponents, setMobilisationComponents] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [tempCaptureData, setTempCaptureData] = useState(null);
  const [activeComponentId, setActiveComponentId] = useState(null);

  // Tracks per-activity validation errors: { [componentId]: { missingDescription, missingMedia } }
  const [validationErrors, setValidationErrors] = useState({});

  const scrollViewRef = useRef();

  const createNewComponent = () => ({
    id: Date.now().toString(),
    reason: "",
    media: [],
    createdAt: new Date().toISOString(),
  });

  const normalizeComponent = (comp) => ({
    ...comp,
    media: Array.isArray(comp.media) ? comp.media : [],
    reason: comp.reason || "",
  });

  // Load draft
  useEffect(() => {
    const loadDraft = async () => {
      try {
        const savedData = await AsyncStorage.getItem(STORAGE_KEY);
        if (savedData) {
          const parsed = JSON.parse(savedData);
          if (parsed.mobilisationComponents?.length > 0) {
            setMobilisationComponents(parsed.mobilisationComponents.map(normalizeComponent));
          } else {
            setMobilisationComponents([createNewComponent()]);
          }
        } else {
          setMobilisationComponents([createNewComponent()]);
        }
      } catch {
        setMobilisationComponents([createNewComponent()]);
      } finally {
        setLoadingDraft(false);
      }
    };
    loadDraft();
  }, []);

  // Auto-save draft
  useEffect(() => {
    if (!loadingDraft && mobilisationComponents.length > 0) {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ mobilisationComponents })).catch(() => {});
    }
  }, [mobilisationComponents, loadingDraft]);

  const clearDraft = async () => {
    await AsyncStorage.removeItem(STORAGE_KEY);
    setMobilisationComponents([createNewComponent()]);
  };

  const getAddress = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { headers: { "User-Agent": "MobilisationApp/1.0" } }
      );
      const data = await res.json();
      return data.display_name || `${lat}, ${lng}`;
    } catch {
      return `${lat}, ${lng}`;
    }
  };

  const formatDuration = useCallback((seconds) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }, []);

  // ── PHOTO CAPTURE ─────────────────────────────────────────────────────────

  const handlePhotoCapture = useCallback(async (componentId) => {
    let limitReached = false;
    setMobilisationComponents((prev) => {
      const comp = prev.find((c) => c.id === componentId);
      if (comp && (comp.media || []).length >= MAX_MEDIA_PER_COMPONENT) limitReached = true;
      return prev;
    });
    if (limitReached) {
      Alert.alert("Limit Reached", `Max ${MAX_MEDIA_PER_COMPONENT} items per activity.`);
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
    setActiveComponentId(componentId);
    Geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const now = new Date();
        const dateStr = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const address = await getAddress(latitude, longitude);
        launchCamera({ mediaType: "photo", quality: 1, saveToPhotos: false }, (response) => {
          if (response.didCancel) {
            setActiveComponentId(null);
          } else if (response.assets?.length > 0) {
            setTempCaptureData({
              componentId,
              uri: response.assets[0].uri,
              locationText: address,
              latitude,
              longitude,
              latLong: `Lat: ${latitude.toFixed(6)}  Long: ${longitude.toFixed(6)}`,
              time: dateStr,
              isoTime: now.toISOString(),
              type: "photo",
            });
            // Clear media error for this component when photo is captured
            setValidationErrors((prev) => ({
              ...prev,
              [componentId]: { ...prev[componentId], missingMedia: false },
            }));
          } else {
            setActiveComponentId(null);
          }
        });
      },
      () => { setActiveComponentId(null); Alert.alert("Location Error", "Ensure GPS is ON."); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
    );
  }, []);

  // ── VIDEO CAPTURE ─────────────────────────────────────────────────────────

  const handleVideoCapture = useCallback(async (componentId) => {
    let limitReached = false;
    setMobilisationComponents((prev) => {
      const comp = prev.find((c) => c.id === componentId);
      if (comp && (comp.media || []).length >= MAX_MEDIA_PER_COMPONENT) limitReached = true;
      return prev;
    });
    if (limitReached) {
      Alert.alert("Limit Reached", `Max ${MAX_MEDIA_PER_COMPONENT} items per activity.`);
      return;
    }
    if (Platform.OS === "android") {
      const granted = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.CAMERA,
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      ]);
      if (
        granted[PermissionsAndroid.PERMISSIONS.CAMERA] !== PermissionsAndroid.RESULTS.GRANTED ||
        granted[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] !== PermissionsAndroid.RESULTS.GRANTED ||
        granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] !== PermissionsAndroid.RESULTS.GRANTED
      ) {
        Alert.alert("Permission Denied", "Camera, Mic & Location required.");
        return;
      }
    }
    setActiveComponentId(componentId);
    Geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const now = new Date();
        const dateStr = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const address = await getAddress(latitude, longitude);
        launchCamera(
          { mediaType: "video", videoQuality: "low", durationLimit: 30, saveToPhotos: false },
          (response) => {
            if (response.didCancel) {
              setActiveComponentId(null);
            } else if (response.assets?.length > 0) {
              const asset = response.assets[0];
              setMobilisationComponents((prev) =>
                prev.map((comp) =>
                  comp.id === componentId
                    ? {
                        ...comp,
                        media: [...comp.media, {
                          id: Date.now().toString(),
                          uri: asset.uri,
                          originalLocation: address,
                          latitude,
                          longitude,
                          timestamp: dateStr,
                          isoTime: now.toISOString(),
                          latLong: `Lat: ${latitude.toFixed(6)}  Long: ${longitude.toFixed(6)}`,
                          duration: asset.duration || 0,
                          type: "video",
                        }],
                      }
                    : comp
                )
              );
              // Clear media error for this component when video is added
              setValidationErrors((prev) => ({
                ...prev,
                [componentId]: { ...prev[componentId], missingMedia: false },
              }));
              setActiveComponentId(null);
            } else {
              setActiveComponentId(null);
            }
          }
        );
      },
      () => { setActiveComponentId(null); Alert.alert("Location Error", "Ensure GPS is ON."); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
    );
  }, []);

  // ── WATERMARK via ViewShot (callback ref) ─────────────────────────────────

  const viewShotCallbackRef = useCallback((node) => {
    if (!node || !tempCaptureData) return;
    setTimeout(async () => {
      let finalUri = tempCaptureData.uri;
      try {
        const captured = await node.capture();
        finalUri = captured.startsWith("file://") ? captured : `file://${captured}`;
      } catch {
        // Fall back to raw camera URI silently
      }
      setMobilisationComponents((prev) =>
        prev.map((comp) =>
          comp.id === tempCaptureData.componentId
            ? {
                ...comp,
                media: [...comp.media, {
                  id: Date.now().toString(),
                  uri: finalUri,
                  originalLocation: tempCaptureData.locationText,
                  latitude: tempCaptureData.latitude,
                  longitude: tempCaptureData.longitude,
                  timestamp: tempCaptureData.time,
                  isoTime: tempCaptureData.isoTime,
                  latLong: tempCaptureData.latLong,
                  type: "photo",
                }],
              }
            : comp
        )
      );
      setTempCaptureData(null);
      setActiveComponentId(null);
    }, 800);
  }, [tempCaptureData]);

  // Clear description error as user types
  const handleReasonChange = useCallback((componentId, text) => {
    setMobilisationComponents((prev) =>
      prev.map((comp) => (comp.id === componentId ? { ...comp, reason: text } : comp))
    );
    setValidationErrors((prev) => ({
      ...prev,
      [componentId]: { ...prev[componentId], missingDescription: false },
    }));
  }, []);

  const handleDeleteMedia = useCallback((componentId, mediaId) => {
    Alert.alert("Delete", "Delete this item?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: () =>
          setMobilisationComponents((prev) =>
            prev.map((comp) =>
              comp.id === componentId
                ? { ...comp, media: comp.media.filter((i) => i.id !== mediaId) }
                : comp
            )
          ),
      },
    ]);
  }, []);

  const handleDeleteComponent = useCallback((componentId) => {
    setMobilisationComponents((prev) => {
      if (prev.length <= 1) {
        Alert.alert("Cannot Delete", "At least one activity is required.");
        return prev;
      }
      Alert.alert("Delete Activity", "Delete this activity?", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete", style: "destructive",
          onPress: () => {
            setMobilisationComponents((p) => p.filter((c) => c.id !== componentId));
            setValidationErrors((p) => {
              const next = { ...p };
              delete next[componentId];
              return next;
            });
          },
        },
      ]);
      return prev;
    });
  }, []);

  const handleAddComponent = () => {
    setMobilisationComponents((prev) => [...prev, createNewComponent()]);
    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const handlePreviewMedia = useCallback((item) => {
    setSelectedMedia(item);
    setPreviewVisible(true);
  }, []);

  // ── SUBMIT ────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    // Build per-activity validation errors
    const newErrors = {};
    let hasErrors = false;

    mobilisationComponents.forEach((comp) => {
      const missingDescription = !comp.reason?.trim();
      const missingMedia = (comp.media || []).length === 0;
      if (missingDescription || missingMedia) {
        newErrors[comp.id] = { missingDescription, missingMedia };
        hasErrors = true;
      }
    });

    if (hasErrors) {
      setValidationErrors(newErrors);

      // Build human-readable summary for the alert
      const errorLines = mobilisationComponents
        .map((comp, index) => {
          const err = newErrors[comp.id];
          if (!err) return null;
          const activityLabel = `Activity #${index + 1}`;
          if (err.missingDescription && err.missingMedia) {
            return `• ${activityLabel}: Description and media are required.`;
          } else if (err.missingDescription) {
            return `• ${activityLabel}: Description is required.`;
          } else {
            return `• ${activityLabel}: At least one photo or video is required.`;
          }
        })
        .filter(Boolean);

      Alert.alert("Incomplete Activities", errorLines.join("\n"));
      return;
    }

    // All good — clear errors and proceed
    setValidationErrors({});

    if (!effectiveUserId) {
      Alert.alert("Error", "Session expired. Please re-login.");
      return;
    }

    setIsSubmitting(true);
    setUploadProgress(0);

    try {
      let globalImageIndex = 0;
      let globalVideoIndex = 0;

      const activities = mobilisationComponents.map((component) => {
        const images = [];
        const videos = [];
        (component.media || []).forEach((item) => {
          if (item.type === "photo") {
            images.push({
              fileIndex: globalImageIndex++,
              location: item.originalLocation,
              latitude: item.latitude,
              longitude: item.longitude,
              mobiliSationAt: item.isoTime,
            });
          } else {
            videos.push({
              fileIndex: globalVideoIndex++,
              location: item.originalLocation,
              latitude: item.latitude,
              longitude: item.longitude,
              mobiliSationVideosAt: item.isoTime,
            });
          }
        });
        return { description: component.reason.trim(), images, videos };
      });

      const photoItems = [];
      const videoItems = [];
      mobilisationComponents.forEach((comp) => {
        (comp.media || []).forEach((item) => {
          if (item.type === "photo") photoItems.push(item);
          else videoItems.push(item);
        });
      });

      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", API_URL);
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        xhr.setRequestHeader("Accept", "application/json");
        xhr.timeout = 300000;

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setUploadProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = async () => {
          if (xhr.status === 401 || xhr.status === 403) {
            reject(new Error("SESSION_EXPIRED"));
            return;
          }
          try {
            const result = JSON.parse(xhr.responseText);
            if (result.status === true) {
              await clearDraft();
              Alert.alert("Success", result.message || "Mobilisation activities submitted!", [
                { text: "OK", onPress: () => navigation.goBack() },
              ]);
              resolve();
            } else {
              Alert.alert("Failed", result.message || `Server error (${xhr.status})`);
              resolve();
            }
          } catch {
            Alert.alert("Server Error", `Unexpected response (${xhr.status})`);
            resolve();
          }
        };

        xhr.onerror = () => reject(new Error("Network error. Check WiFi connection."));
        xhr.ontimeout = () => reject(new Error("Upload timed out. Try with smaller files."));

        const formData = new FormData();
        formData.append("CreatedByUserId", String(effectiveUserId));
        formData.append("activities", JSON.stringify(activities));

        photoItems.forEach((item, i) => {
          formData.append("mobilisationImages", {
            uri: item.uri,
            type: "image/jpeg",
            name: `photo_${i}.jpg`,
          });
        });

        videoItems.forEach((item, i) => {
          formData.append("mobilisationVideos", {
            uri: item.uri,
            type: "video/mp4",
            name: `video_${i}.mp4`,
          });
        });

        xhr.send(formData);
      });
    } catch (err) {
      if (err.message === "SESSION_EXPIRED") {
        Alert.alert("Session Expired", "Please login again.", [
          { text: "OK", onPress: () => navigation.goBack() },
        ]);
      } else {
        Alert.alert("Error", err.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── RENDER ────────────────────────────────────────────────────────────────

  if (loadingDraft) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#3B6FD8" />
        <Text style={{ marginTop: 12, color: "#6B7280" }}>Loading...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom", "left", "right"]}>
      <StatusBar barStyle="dark-content" backgroundColor="#F5F8FC" translucent={false} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-back" size={24} color="#1F2937" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mobilisation Activities</Text>
        <TouchableOpacity onPress={handleAddComponent} style={styles.addBtn}>
          <Icon name="add" size={28} color="#3B6FD8" />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled={true}
        >
          {mobilisationComponents.map((component, index) => (
            <MobilisationComponent
              key={component.id}
              component={component}
              index={index}
              totalComponents={mobilisationComponents.length}
              activeComponentId={activeComponentId}
              tempCaptureData={tempCaptureData}
              onReasonChange={handleReasonChange}
              onPhotoCapture={handlePhotoCapture}
              onVideoCapture={handleVideoCapture}
              onDeleteComponent={handleDeleteComponent}
              onPreviewMedia={handlePreviewMedia}
              onDeleteMedia={handleDeleteMedia}
              formatDuration={formatDuration}
              validationError={validationErrors[component.id] || null}
            />
          ))}

          <TouchableOpacity
            style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <View style={{ alignItems: "center" }}>
                <ActivityIndicator color="#fff" />
                <Text style={styles.progressText}>
                  {uploadProgress > 0 ? `Uploading... ${uploadProgress}%` : "Preparing..."}
                </Text>
              </View>
            ) : (
              <Text style={styles.submitText}>Submit All Activities</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Media Preview Modal */}
      {previewVisible && selectedMedia && (
        <View style={styles.previewOverlay}>
          <View style={styles.previewContent}>
            <View style={styles.previewHeader}>
              <Text style={styles.previewTitle}>
                {selectedMedia.type === "video" ? "Video Preview" : "Photo Preview"}
              </Text>
              <TouchableOpacity onPress={() => setPreviewVisible(false)}>
                <Icon name="close" size={24} color="#1F2937" />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.previewBody}>
              {selectedMedia.type === "photo" ? (
                <Image source={{ uri: selectedMedia.uri }} style={styles.previewImage} resizeMode="contain" />
              ) : (
                <View style={styles.previewVideoContainer}>
                  <Video
                    source={{ uri: selectedMedia.uri }}
                    style={styles.previewVideo}
                    controls={true}
                    resizeMode="contain"
                    paused={false}
                  />
                </View>
              )}
              <View style={styles.previewDetails}>
                <Text style={styles.previewLabel}>Location:</Text>
                <Text style={styles.previewText}>{selectedMedia.originalLocation}</Text>
                <Text style={styles.previewLabel}>Coordinates:</Text>
                <Text style={styles.previewText}>{selectedMedia.latLong}</Text>
                <Text style={styles.previewLabel}>Timestamp:</Text>
                <Text style={styles.previewText}>{selectedMedia.timestamp}</Text>
                {selectedMedia.type === "video" && (
                  <>
                    <Text style={styles.previewLabel}>Duration:</Text>
                    <Text style={styles.previewText}>{formatDuration(selectedMedia.duration)}</Text>
                  </>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      )}

      {/* Off-screen ViewShot watermark renderer */}
      {tempCaptureData && (
        <View style={styles.hiddenContainer} pointerEvents="none">
          <ViewShot
            ref={viewShotCallbackRef}
            options={{ format: "jpg", quality: 0.85 }}
            style={styles.watermarkView}
          >
            <Image source={{ uri: tempCaptureData.uri }} style={styles.watermarkImage} />
            <View style={styles.watermarkOverlay}>
              <View style={styles.pill}>
                <Text style={styles.pillText}>{tempCaptureData.time}</Text>
              </View>
              <Text style={styles.overlayAddress} numberOfLines={2}>{tempCaptureData.locationText}</Text>
              <Text style={styles.overlayCoords}>{tempCaptureData.latLong}</Text>
            </View>
          </ViewShot>
        </View>
      )}
    </SafeAreaView>
  );
};

export default MobilisationScreen;

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F8FC",
  },
  centered: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    padding: 16, backgroundColor: "#fff",
    borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  headerTitle: { fontSize: 18, fontWeight: "700", color: "#1F2937" },
  backBtn: { padding: 4 },
  addBtn: { padding: 4 },
  content: { padding: 16, paddingBottom: 40 },

  componentContainer: {
    marginBottom: 24, backgroundColor: "#fff",
    borderRadius: 12, overflow: "hidden", elevation: 3,
  },
  componentHeader: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    padding: 12, backgroundColor: "#F9FAFB",
    borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  componentTitle: { fontSize: 16, fontWeight: "700", color: "#3B6FD8" },
  componentDeleteBtn: { padding: 4 },

  // Per-activity inline error banner
  activityErrorBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF2F2",
    borderLeftWidth: 4,
    borderLeftColor: "#EF4444",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  activityErrorText: {
    fontSize: 13,
    color: "#B91C1C",
    fontWeight: "600",
    flexShrink: 1,
  },

  card: { backgroundColor: "#fff", padding: 16, borderBottomWidth: 1, borderColor: "#E5E7EB" },
  label: { fontSize: 14, fontWeight: "700", color: "#374151", marginBottom: 8 },
  req: { color: "#EF4444" },
  textArea: {
    backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#D1D5DB",
    borderRadius: 8, padding: 12, fontSize: 14, minHeight: 100, color: "#1F2937",
  },
  inputError: {
    borderColor: "#EF4444",
    borderWidth: 1.5,
    backgroundColor: "#FFF5F5",
  },
  fieldErrorText: {
    color: "#EF4444",
    fontSize: 12,
    marginTop: 4,
    fontWeight: "500",
  },

  mediaHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  buttonGroup: { flexDirection: "row", gap: 8 },
  mediaBtn: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  photoBtn: { backgroundColor: "#3B6FD8" },
  videoBtn: { backgroundColor: "#8B5CF6" },
  disabledMediaBtn: { opacity: 0.5 },
  mediaBtnText: { color: "#fff", fontSize: 12, fontWeight: "600", marginLeft: 4 },
  emptyMediaState: { alignItems: "center", paddingVertical: 20 },
  emptyMediaStateError: {
    backgroundColor: "#FFF5F5",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 8,
    paddingVertical: 20,
  },
  emptyMediaText: { color: "#9CA3AF", fontSize: 13, marginTop: 8 },
  emptyMediaTextError: { color: "#EF4444", fontWeight: "600" },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },

  gridItemWrapper: { width: "48%", marginBottom: 12 },
  mediaCard: {
    backgroundColor: "#F3F4F6", borderRadius: 8, overflow: "hidden",
    borderWidth: 1, borderColor: "#E5E7EB", position: "relative",
  },
  mediaImage: { width: "100%", height: 120, resizeMode: "cover" },
  videoPreview: { position: "relative" },
  videoOverlay: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.3)",
  },
  videoDuration: {
    color: "#fff", fontSize: 12, marginTop: 4,
    backgroundColor: "rgba(0,0,0,0.7)", paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 4, fontWeight: "600",
  },
  videoBadge: {
    position: "absolute", top: 8, left: 8,
    backgroundColor: "rgba(139,92,246,0.9)", borderRadius: 4,
    paddingHorizontal: 6, paddingVertical: 2,
    flexDirection: "row", alignItems: "center",
  },
  videoBadgeText: { color: "#fff", fontSize: 8, fontWeight: "700", marginLeft: 2 },
  mediaMeta: { padding: 8 },
  metaText: { fontSize: 10, color: "#374151", fontWeight: "600" },
  metaSubText: { fontSize: 9, color: "#6B7280" },
  deleteBtn: { position: "absolute", top: 4, right: 4, backgroundColor: "#fff", borderRadius: 12 },

  submitBtn: {
    backgroundColor: "#10B981", paddingVertical: 16,
    borderRadius: 12, alignItems: "center", marginTop: 8,
  },
  submitBtnDisabled: { backgroundColor: "#6EE7B7" },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  progressText: { color: "#fff", fontSize: 12, marginTop: 6 },

  previewOverlay: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center",
    alignItems: "center", zIndex: 1000,
  },
  previewContent: {
    backgroundColor: "#fff", borderRadius: 16,
    width: "90%", maxHeight: "80%", overflow: "hidden",
  },
  previewHeader: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    padding: 16, borderBottomWidth: 1, borderColor: "#E5E7EB",
  },
  previewTitle: { fontSize: 18, fontWeight: "700", color: "#1F2937" },
  previewBody: { padding: 16 },
  previewImage: { width: "100%", height: 300, borderRadius: 8 },
  previewVideoContainer: {
    width: "100%", height: 300, backgroundColor: "#000",
    borderRadius: 8, overflow: "hidden",
  },
  previewVideo: { width: "100%", height: "100%" },
  previewDetails: { marginTop: 16 },
  previewLabel: { fontSize: 14, fontWeight: "700", color: "#374151", marginTop: 8 },
  previewText: { fontSize: 14, color: "#6B7280", marginTop: 2 },

  hiddenContainer: { position: "absolute", left: -9999, top: 0, width: 800, height: 1000 },
  watermarkView: { flex: 1, backgroundColor: "#000" },
  watermarkImage: { width: "100%", height: "100%", resizeMode: "cover" },
  watermarkOverlay: {
    position: "absolute", bottom: 40, left: 30, right: 30,
    backgroundColor: "rgba(0,0,0,0.7)", borderRadius: 16, padding: 20,
    borderLeftWidth: 6, borderLeftColor: "#42E695",
  },
  pill: {
    backgroundColor: "#42E695", alignSelf: "flex-start",
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 4, marginBottom: 10,
  },
  pillText: { color: "#000", fontWeight: "bold", fontSize: 20 },
  overlayAddress: { color: "#fff", fontSize: 22, fontWeight: "bold", marginBottom: 8 },
  overlayCoords: { color: "#D1D5DB", fontSize: 18 },
});