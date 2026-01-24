"use client"

import React, { useState, useRef, useEffect } from "react"
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  Image,
  Alert,
  Platform,
  ActivityIndicator,
  PermissionsAndroid,
  KeyboardAvoidingView,
  StatusBar,
  Animated,
  Modal,
  FlatList,
} from "react-native"
import { launchCamera } from "react-native-image-picker"
import * as DocumentPicker from "@react-native-documents/picker"
import TextRecognition from "@react-native-ml-kit/text-recognition"
import Icon from "react-native-vector-icons/Ionicons"
import DateTimePicker from "@react-native-community/datetimepicker"
import { extractAadhaarDetails } from "../lib/ocr-utils"
import { extractAllPdfPages } from "../utils/pdfConverter"

const AddCandidateScreen = ({ navigation, route }) => {
  const { token } = route.params || { token: null };

  // --- CONSTANTS ---
  const BASE_URL = Platform.OS === 'android' 
    ? 'http://192.168.23.80:5000/api/auth' 
    : 'http://127.0.0.1:5000/api/auth';

  const CANDIDATE_API_URL = `${BASE_URL}/candidate`;
  const SPECIAL_SKILL_API_URL = `${BASE_URL}/special-skillz`;

  // --- STATE ---
  const [photo, setPhoto] = useState(null)
  const [processingPhoto, setProcessingPhoto] = useState(false)
  const [aadhaarDocuments, setAadhaarDocuments] = useState([]) 
  const [isProcessingOCR, setIsProcessingOCR] = useState(false)
  const [ocrProgress, setOcrProgress] = useState("")
  
  const [selectedSkills, setSelectedSkills] = useState(null) // Stores 'civil' or 'mechanical'
  
  // New State for Trade Dropdown
  const [tradeOptions, setTradeOptions] = useState([]);
  const [showTradeModal, setShowTradeModal] = useState(false);
  const [loadingTrades, setLoadingTrades] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false)
  
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [showTentativePicker, setShowTentativePicker] = useState(false) 

  const [formData, setFormData] = useState({
    aadhaarNo: "",
    name: "",
    mobile: "",
    alternatePhone: "",
    dob: "",
    gender: "",
    specialSkill: "", // This will store the selected Trade Name
    experience: "",
    region: "",
    district: "",
    uan: "",
    preferredSite: "", 
    tentativeJoiningDate: "", 
  })

  // State to track specific field errors
  const [errors, setErrors] = useState({})

  // --- ANIMATION REFS ---
  const aadhaarAnim = useRef(new Animated.Value(0)).current
  const mobileAnim = useRef(new Animated.Value(0)).current
  const altMobileAnim = useRef(new Animated.Value(0)).current
  const uanAnim = useRef(new Animated.Value(0)).current

  const skills = [
    { id: "civil", label: "Civil" },
    { id: "mechanical", label: "Mechanical" },
  ]

  const genderOptions = ["Male", "Female", "Other"]

  // --- EFFECT: Fetch Trades when Skill Changes ---
  useEffect(() => {
    if (selectedSkills) {
      // Find the label (e.g., "Mechanical") based on id ("mechanical")
      const skillLabel = skills.find(s => s.id === selectedSkills)?.label;
      if (skillLabel) {
        fetchTrades(skillLabel);
      }
      // Reset selected trade when main skill changes
      setFormData(prev => ({ ...prev, specialSkill: "" }));
    } else {
      setTradeOptions([]);
    }
  }, [selectedSkills]);

  const fetchTrades = async (category) => {
    setLoadingTrades(true);
    try {
      const response = await fetch(`${SPECIAL_SKILL_API_URL}?category=${category}`, {
        method: 'GET',
        headers: { 
          'Authorization': token ? `Bearer ${token}` : '',
          'Content-Type': 'application/json' 
        }
      });
      const json = await response.json();
      if (json.status && json.data) {
        setTradeOptions(json.data);
      } else {
        setTradeOptions([]);
      }
    } catch (error) {
      console.error("Failed to fetch trades", error);
      Alert.alert("Error", "Failed to load trade options.");
    } finally {
      setLoadingTrades(false);
    }
  };

  // --- ANIMATION LOGIC ---
  const shakeInput = (animValue) => {
    Animated.sequence([
      Animated.timing(animValue, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 0, duration: 50, useNativeDriver: true })
    ]).start();
  }

  // --- ON BLUR VALIDATION ---
  const handleBlurValidation = (field) => {
    const value = formData[field];
    let errorMsg = null;
    let animRef = null;

    if (field === 'aadhaarNo') {
        if (value.length > 0 && value.length !== 12) {
            errorMsg = "Aadhaar must be 12 digits";
            animRef = aadhaarAnim;
        }
    } else if (field === 'uan') {
        if (value.length > 0 && value.length !== 12) {
            errorMsg = "UAN must be 12 digits";
            animRef = uanAnim;
        }
    } else if (field === 'mobile') {
        if (value.length > 0 && value.length !== 10) {
            errorMsg = "Mobile must be 10 digits";
            animRef = mobileAnim;
        }
    } else if (field === 'alternatePhone') {
        if (value.length > 0 && value.length !== 10) {
            errorMsg = "Alternate No must be 10 digits";
            animRef = altMobileAnim;
        }
    }

    setErrors(prev => ({ ...prev, [field]: errorMsg }));
    if (errorMsg && animRef) shakeInput(animRef);
  }

  // --- INPUT HANDLERS ---
  const handleInputChange = (field, value) => {
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));

    if (['name', 'district', 'region'].includes(field)) {
      const textRegex = /^[a-zA-Z\s]*$/;
      if (!textRegex.test(value)) return;
      if (value.length > 15) return;
    }

    if (['aadhaarNo', 'uan'].includes(field)) {
      const numRegex = /^\d*$/;
      if (!numRegex.test(value)) return;
      if (value.length > 12) return;
    }

    if (['mobile', 'alternatePhone'].includes(field)) {
      const numRegex = /^\d*$/;
      if (!numRegex.test(value)) return;
      if (value.length > 10) return;
    }

    if (field === 'experience') {
      const numRegex = /^\d*$/;
      if (!numRegex.test(value)) return;
      if (value.length > 2) return;
    }

    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  // --- PERMISSIONS ---
  const requestCameraPermission = async () => {
    if (Platform.OS === "android") {
      try {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
          title: "Camera Permission",
          message: "App needs camera access",
          buttonPositive: "OK",
        })
        return granted === PermissionsAndroid.RESULTS.GRANTED
      } catch (err) { return false }
    }
    return true
  }

  // --- OCR LOGIC ---
  const processAadhaarDocuments = async (documents) => {
    if (!documents || documents.length === 0) return;
    try {
      setIsProcessingOCR(true)
      setOcrProgress(`Processing ${documents.length} document(s)...`)
      const allExtractedData = { aadhaarNo: "", name: "", mobile: "", dob: "", gender: "", district: "", region: "" }

      for (let i = 0; i < documents.length; i++) {
        const doc = documents[i]
        try {
          let imagesToProcess = []
          const isPdf = doc.type === 'application/pdf' || (doc.name && doc.name.toLowerCase().endsWith('.pdf'))
          
          if (isPdf) {
            try {
              const convertedImages = await extractAllPdfPages(doc.uri)
              if (convertedImages && convertedImages.length > 0) imagesToProcess = convertedImages
            } catch (pdfError) { continue }
          } else {
            imagesToProcess = [doc.uri]
          }

          for (const imageUri of imagesToProcess) {
            try {
              let ocrUri = imageUri
              if (!ocrUri.startsWith('file://') && !ocrUri.startsWith('content://')) ocrUri = `file://${imageUri}`
              const ocrResult = await TextRecognition.recognize(ocrUri)
              const extractedData = extractAadhaarDetails(ocrResult)
              Object.keys(extractedData).forEach((key) => {
                if (extractedData[key] && !allExtractedData[key]) allExtractedData[key] = extractedData[key]
              })
            } catch (ocrError) {}
          }
        } catch (docError) {}
      }

      setIsProcessingOCR(false)
      setOcrProgress("")

      setFormData((prev) => ({
        ...prev,
        aadhaarNo: prev.aadhaarNo || allExtractedData.aadhaarNo || "",
        name: prev.name || allExtractedData.name || "",
        mobile: prev.mobile || allExtractedData.mobile || "",
        dob: prev.dob || allExtractedData.dob || "",
        gender: prev.gender || allExtractedData.gender || "",
        region: prev.region || allExtractedData.region || "",
        district: prev.district || allExtractedData.district || "",
      }))
      
      setErrors({}) 

      const extractedFields = Object.keys(allExtractedData).filter((key) => allExtractedData[key])
      if (extractedFields.length > 0) {
        Alert.alert("OCR Data Found", `Extracted details found. Please verify.`)
      }
    } catch (error) {
      setIsProcessingOCR(false)
      setOcrProgress("")
      Alert.alert("Processing Error", "Failed to process documents.")
    }
  }

  const processAadhaarImages = async (imageUris) => {
    const documents = imageUris.map(uri => ({
      uri: uri, type: 'image/jpeg', name: `image_${Date.now()}.jpg`
    }))
    await processAadhaarDocuments(documents)
  }

  // --- DOC HANDLERS ---
  const handleCaptureAadhaar = async () => {
    if (aadhaarDocuments.length >= 2) return Alert.alert("Limit Reached", "Max 2 documents allowed.");
    const hasPermission = await requestCameraPermission()
    if (!hasPermission) return
    launchCamera({ mediaType: "photo", quality: 0.8, maxWidth: 1024, maxHeight: 1024, saveToPhotos: false }, (response) => {
      if (response.assets && response.assets.length > 0) {
        const asset = response.assets[0];
        const newDoc = { uri: asset.uri, type: asset.type || 'image/jpeg', name: asset.fileName };
        setAadhaarDocuments(prev => [...prev, newDoc]);
        processAadhaarImages([asset.uri]);
      }
    })
  }

  const handlePickAadhaar = async () => {
    if (aadhaarDocuments.length >= 2) return Alert.alert("Limit Reached", "Max 2 documents allowed.");
    try {
      const results = await DocumentPicker.pick({
        type: [DocumentPicker.types.images, DocumentPicker.types.pdf],
        allowMultipleSelection: true,
        copyTo: "cachesDirectory",
      })
      if (!results || results.length === 0) return
      const selectedDocs = results.slice(0, 2 - aadhaarDocuments.length).map(file => ({
        uri: file.fileCopyUri || file.uri,
        type: file.type || (file.name?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        name: file.name
      }));
      setAadhaarDocuments(prev => [...prev, ...selectedDocs]);
      processAadhaarDocuments(selectedDocs);
    } catch (error) {
      if (!DocumentPicker.isCancel(error)) Alert.alert("Error", "Failed to pick document.")
    }
  }

  const showAadhaarOptions = () => {
    Alert.alert("Add Aadhaar Document", "Choose an option", [
      { text: "Take Photo", onPress: handleCaptureAadhaar },
      { text: "Upload File (Img/PDF)", onPress: handlePickAadhaar },
      { text: "Cancel", style: "cancel" },
    ], { cancelable: true })
  }

  const removeAadhaarDocument = (indexToRemove) => {
    Alert.alert("Remove", "Are you sure?", [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: 'destructive', onPress: () => setAadhaarDocuments(prev => prev.filter((_, index) => index !== indexToRemove)) }
    ])
  }

  const handlePhotoPress = async () => {
    const hasPermission = await requestCameraPermission()
    if (!hasPermission) return
    launchCamera({ mediaType: "photo", cameraType: "front", quality: 0.8 }, (response) => {
      if (response.assets && response.assets.length > 0) setPhoto(response.assets[0].uri)
    })
  }

  // --- DATES ---
  const getDateObject = (dateString) => {
    if (!dateString) return new Date()
    const parts = dateString.split("/")
    return parts.length === 3 ? new Date(parts[2], parts[1] - 1, parts[0]) : new Date()
  }

  const convertDateForAPI = (dateString) => {
    if (!dateString) return "";
    const parts = dateString.split("/");
    return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : dateString;
  };

  const handleDateConfirm = (event, selectedDate) => {
    setShowDatePicker(false)
    if (selectedDate) {
      const formatted = `${String(selectedDate.getDate()).padStart(2,"0")}/${String(selectedDate.getMonth()+1).padStart(2,"0")}/${selectedDate.getFullYear()}`
      handleInputChange("dob", formatted)
    }
  }

  const handleTentativeDateConfirm = (event, selectedDate) => {
    setShowTentativePicker(false)
    if (selectedDate) {
      const formatted = `${String(selectedDate.getDate()).padStart(2,"0")}/${String(selectedDate.getMonth()+1).padStart(2,"0")}/${selectedDate.getFullYear()}`
      handleInputChange("tentativeJoiningDate", formatted)
    }
  }

  // --- SUBMIT ---
  const handleSubmit = async () => {
    const validationErrors = []
    
    // Validations
    if (!formData.aadhaarNo || formData.aadhaarNo.length !== 12) validationErrors.push("Aadhaar No must be exactly 12 digits")
    if (formData.uan && formData.uan.length !== 12) validationErrors.push("UAN must be exactly 12 digits")
    if (!formData.mobile || formData.mobile.length !== 10) validationErrors.push("Mobile No must be exactly 10 digits")
    if (formData.alternatePhone && formData.alternatePhone.length !== 10) validationErrors.push("Alternate Phone must be exactly 10 digits")
    
    if (!photo) validationErrors.push("Candidate Photo is required")
    if (aadhaarDocuments.length < 1) validationErrors.push("At least 1 Aadhaar document is required")
    
    if (!formData.name.trim()) validationErrors.push("Full Name is required")
    if (!formData.region.trim()) validationErrors.push("Region/State is required")
    if (!formData.district.trim()) validationErrors.push("District is required")
    if (!formData.dob) validationErrors.push("Date of Birth is required")
    if (!formData.gender) validationErrors.push("Gender is required")
    if (!selectedSkills) validationErrors.push("Skill selection is required")
    
    // Trade validation (optional if you want to enforce it)
    // if (!formData.specialSkill) validationErrors.push("Trade is required") 

    if (!formData.preferredSite) validationErrors.push("Preferred Site is required")
    if (!formData.tentativeJoiningDate) validationErrors.push("Tentative Joining Date is required")

    if (Object.values(errors).some(e => e !== null)) {
        validationErrors.push("Please fix the highlighted errors before submitting.")
    }

    if (validationErrors.length > 0) {
      Alert.alert("Validation Error", validationErrors.join("\n")); return
    }

    setIsSubmitting(true);
    try {
        const apiFormData = new FormData();
        apiFormData.append('name', formData.name);
        apiFormData.append('mobile', formData.mobile);
        apiFormData.append('alternate_mobile', formData.alternatePhone);
        apiFormData.append('aadhaar_no', formData.aadhaarNo);
        apiFormData.append('gender', formData.gender);
        apiFormData.append('skill', selectedSkills); // 'civil' or 'mechanical'
        apiFormData.append('experience_years', formData.experience);
        apiFormData.append('state', formData.region); 
        apiFormData.append('district', formData.district);
        apiFormData.append('special_skill', formData.specialSkill); // Sends skill_name
        apiFormData.append('uan', formData.uan);
        apiFormData.append('preferred_site', formData.preferredSite);
        apiFormData.append('date_of_birth', convertDateForAPI(formData.dob));
        apiFormData.append('tent_join_date', convertDateForAPI(formData.tentativeJoiningDate));

        apiFormData.append('photo', { uri: photo, type: 'image/jpeg', name: 'candidate_photo.jpg' });

        if (aadhaarDocuments[0]) apiFormData.append('aadhar', { uri: aadhaarDocuments[0].uri, type: aadhaarDocuments[0].type, name: aadhaarDocuments[0].name });
        if (aadhaarDocuments[1]) apiFormData.append('aadhar_1', { uri: aadhaarDocuments[1].uri, type: aadhaarDocuments[1].type, name: aadhaarDocuments[1].name });

        const response = await fetch(CANDIDATE_API_URL, {
            method: 'POST',
            headers: { 'Authorization': token ? `Bearer ${token}` : '', 'Accept': 'application/json' },
            body: apiFormData,
        });

        const result = await response.json();

        if (response.ok) {
             Alert.alert("Success", "Candidate added successfully!", [{
                text: "OK", onPress: () => {
                    setPhoto(null); 
                    setSelectedSkills(null); 
                    setTradeOptions([]);
                    setAadhaarDocuments([])
                    setFormData({ aadhaarNo: "", name: "", mobile: "", alternatePhone: "", dob: "", gender: "", specialSkill: "", experience: "", region: "", district: "", uan: "", preferredSite: "", tentativeJoiningDate: "" })
                    setErrors({})
                }
            }])
        } else {
            Alert.alert("API Error", result.message || "Failed to upload.");
        }
    } catch (error) {
        Alert.alert("Error", "Network request failed.");
    } finally {
        setIsSubmitting(false);
    }
  }

  const isPdf = (doc) => doc.type === 'application/pdf' || (doc.name && doc.name.toLowerCase().endsWith('.pdf'));

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F5F8FC" translucent={true} />
      
      {/* --- HEADER --- */}
      <View style={styles.stickyHeader}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
           <Icon name="arrow-back" size={24} color="#2F6FED" />
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Icon name="person-add" size={20} color="#000" style={{ marginRight: 8 }} />
          <Text style={styles.headerTitle}>Add Candidate</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.keyboardAvoidingView}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          
          {/* --- AADHAAR UPLOAD --- */}
          <View style={styles.sectionContainer}>
            <Text style={styles.label}>Aadhaar Documents <Text style={styles.required}>*</Text></Text>
            <Text style={styles.helperText}>Upload Front & Back (Max 2)</Text>
            
            {aadhaarDocuments.map((doc, index) => (
                <View key={index} style={styles.uploadedFileRow}>
                    <View style={styles.fileInfo}>
                        {isPdf(doc) ? (
                             <View style={[styles.thumbnail, styles.pdfThumbnail]}><Icon name="document-text" size={24} color="#E74C3C" /></View>
                        ) : (
                             <Image source={{ uri: doc.uri }} style={styles.thumbnail} />
                        )}
                        <View style={{marginLeft: 10, flex: 1}}>
                            <Text style={styles.fileName} numberOfLines={1}>{doc.name}</Text>
                        </View>
                    </View>
                    <TouchableOpacity onPress={() => removeAadhaarDocument(index)} style={styles.deleteButton}>
                        <Icon name="trash-outline" size={20} color="#FF4444" />
                    </TouchableOpacity>
                </View>
            ))}

            {aadhaarDocuments.length < 2 && (
              <TouchableOpacity
                style={[styles.uploadBtn, isProcessingOCR && styles.uploadBtnDisabled]}
                onPress={showAadhaarOptions}
                disabled={isProcessingOCR}
              >
                {isProcessingOCR ? <ActivityIndicator size="small" color="#fff" /> : 
                  <View style={{flexDirection: 'row', alignItems: 'center'}}>
                      <Icon name="cloud-upload-outline" size={18} color="#fff" style={{marginRight: 8}} />
                      <Text style={styles.uploadText}>{aadhaarDocuments.length === 0 ? "Upload Aadhaar" : "Add Second Page"}</Text>
                  </View>
                }
              </TouchableOpacity>
            )}
            {ocrProgress ? <Text style={styles.progressText}>{ocrProgress}</Text> : null}
          </View>

          {/* --- AADHAAR INPUT --- */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Aadhaar No. <Text style={styles.required}>*</Text></Text>
            <Animated.View style={{ transform: [{ translateX: aadhaarAnim }] }}>
                <TextInput
                style={[styles.input, errors.aadhaarNo && styles.inputError]}
                placeholder="12 digits"
                value={formData.aadhaarNo}
                onChangeText={(text) => handleInputChange("aadhaarNo", text)}
                onBlur={() => handleBlurValidation('aadhaarNo')}
                keyboardType="numeric"
                maxLength={12}
                />
            </Animated.View>
            {errors.aadhaarNo && <Text style={styles.errorText}>{errors.aadhaarNo}</Text>}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Full Name <Text style={styles.required}>*</Text></Text>
            <TextInput
              style={styles.input}
              placeholder="Max 15 letters"
              value={formData.name}
              onChangeText={(text) => handleInputChange("name", text)}
              autoCapitalize="words"
              maxLength={15}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Mobile Number <Text style={styles.required}>*</Text></Text>
            <Animated.View style={{ transform: [{ translateX: mobileAnim }] }}>
                <TextInput
                style={[styles.input, errors.mobile && styles.inputError]}
                placeholder="10 digits"
                value={formData.mobile}
                onChangeText={(text) => handleInputChange("mobile", text)}
                onBlur={() => handleBlurValidation('mobile')}
                keyboardType="phone-pad"
                maxLength={10}
                />
            </Animated.View>
            {errors.mobile && <Text style={styles.errorText}>{errors.mobile}</Text>}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Alternate Phone Number </Text>
            <Animated.View style={{ transform: [{ translateX: altMobileAnim }] }}>
                <TextInput
                style={[styles.input, errors.alternatePhone && styles.inputError]}
                placeholder="10 digits"
                value={formData.alternatePhone}
                onChangeText={(text) => handleInputChange("alternatePhone", text)}
                onBlur={() => handleBlurValidation('alternatePhone')}
                keyboardType="phone-pad"
                maxLength={10}
                />
            </Animated.View>
            {errors.alternatePhone && <Text style={styles.errorText}>{errors.alternatePhone}</Text>}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Date Of Birth <Text style={styles.required}>*</Text></Text>
            <TouchableOpacity onPress={() => setShowDatePicker(true)} activeOpacity={0.8}>
              <View pointerEvents="none">
                <TextInput style={styles.input} placeholder="DD/MM/YYYY" value={formData.dob} editable={false} />
                <Icon name="calendar-outline" size={20} color="#666" style={styles.calendarIconOverlay} />
              </View>
            </TouchableOpacity>
            {showDatePicker && (
              <DateTimePicker value={getDateObject(formData.dob)} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={handleDateConfirm} maximumDate={new Date()} />
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Gender <Text style={styles.required}>*</Text></Text>
            <View style={styles.radioGroup}>
              {genderOptions.map((option) => (
                <TouchableOpacity key={option} style={styles.radioItem} onPress={() => handleInputChange("gender", option)}>
                  <View style={[styles.radioOuter, formData.gender === option && styles.radioOuterSelected]}>
                    {formData.gender === option && <View style={styles.radioInner} />}
                  </View>
                  <Text style={styles.radioLabel}>{option}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <Text style={styles.sectionTitle}>Photo <Text style={styles.required}>*</Text></Text>
          <TouchableOpacity onPress={handlePhotoPress} style={styles.photoContainer} disabled={processingPhoto}>
            {processingPhoto ? (
              <View style={styles.photoBox}><ActivityIndicator size="large" color="#4F7EDC" /></View>
            ) : photo ? (
              <View style={styles.photoPreviewWrapper}>
                <Image source={{ uri: photo }} style={styles.photoPreview} />
                <View style={styles.photoOverlay}><Text style={styles.retakeText}>Retake</Text></View>
              </View>
            ) : (
              <View style={styles.photoBox}>
                <Icon name="camera-outline" size={40} color="#4F7EDC" />
                <Text style={styles.photoHint}>Candidate Photo</Text>
              </View>
            )}
          </TouchableOpacity>
          {photo && !processingPhoto && (
            <TouchableOpacity onPress={() => setPhoto(null)} style={styles.removePhotoBtn}>
              <Text style={styles.removePhotoText}>Remove Photo</Text>
            </TouchableOpacity>
          )}

          <Text style={styles.sectionTitle}>Skills <Text style={styles.required}>*</Text></Text>
          <View style={styles.radioGroup}>
            {skills.map((skill) => (
              <TouchableOpacity key={skill.id} style={styles.radioItem} onPress={() => setSelectedSkills(skill.id)}>
                <View style={[styles.radioOuter, selectedSkills === skill.id && styles.radioOuterSelected]}>
                  {selectedSkills === skill.id && <View style={styles.radioInner} />}
                </View>
                <Text style={styles.radioLabel}>{skill.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* --- TRADE INPUT (REPLACED WITH DROPDOWN) --- */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Trade (Special Skill)</Text>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => {
                if (!selectedSkills) {
                  Alert.alert("Required", "Please select a Skill (Civil/Mechanical) first.");
                  return;
                }
                setShowTradeModal(true);
              }}
              style={styles.dropdownTrigger}
            >
              <Text style={[styles.dropdownText, !formData.specialSkill && styles.placeholderText]}>
                {formData.specialSkill || "Select Trade"}
              </Text>
              <Icon name="chevron-down" size={20} color="#666" />
            </TouchableOpacity>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Experience (Years) </Text>
            <TextInput 
              style={styles.input} 
              placeholder="Max 2 digits" 
              value={formData.experience} 
              onChangeText={(text) => handleInputChange("experience", text)} 
              keyboardType="numeric" 
              maxLength={2} 
            />
          </View>
          
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Region / State <Text style={styles.required}>*</Text></Text>
            <TextInput
              style={styles.input}
              placeholder="Max 15 letters"
              value={formData.region}
              onChangeText={(text) => handleInputChange("region", text)}
              maxLength={15}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>District <Text style={styles.required}>*</Text></Text>
            <TextInput
              style={styles.input}
              placeholder="Max 15 letters"
              value={formData.district}
              onChangeText={(text) => handleInputChange("district", text)}
              maxLength={15}
            />
          </View>
  
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>UAN Number </Text>
            <Animated.View style={{ transform: [{ translateX: uanAnim }] }}>
                <TextInput
                style={[styles.input, errors.uan && styles.inputError]}
                placeholder="12 digits"
                value={formData.uan}
                onChangeText={(text) => handleInputChange("uan", text)}
                onBlur={() => handleBlurValidation('uan')}
                keyboardType="numeric"
                maxLength={12}
                />
            </Animated.View>
            {errors.uan && <Text style={styles.errorText}>{errors.uan}</Text>}
          </View>

          <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>Preferred Site <Text style={styles.required}>*</Text></Text>
              <TextInput style={styles.input} placeholder="Enter preferred site" value={formData.preferredSite} onChangeText={(text) => handleInputChange("preferredSite", text)} />
          </View>

          <View style={styles.inputGroup}>
              <Text style={styles.fieldLabel}>Tentative Joining Date <Text style={styles.required}>*</Text></Text>
              <TouchableOpacity onPress={() => setShowTentativePicker(true)} activeOpacity={0.8}>
              <View pointerEvents="none">
                  <TextInput style={styles.input} placeholder="DD/MM/YYYY" value={formData.tentativeJoiningDate} editable={false} />
                  <Icon name="calendar-outline" size={20} color="#666" style={styles.calendarIconOverlay} />
              </View>
              </TouchableOpacity>
              {showTentativePicker && (
              <DateTimePicker value={getDateObject(formData.tentativeJoiningDate)} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={handleTentativeDateConfirm} minimumDate={new Date()} />
              )}
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, (isProcessingOCR || isSubmitting) && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isProcessingOCR || isSubmitting}
          >
            <Text style={styles.submitText}>{isProcessingOCR ? "Processing OCR..." : isSubmitting ? "Submitting..." : "Submit Candidate"}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* --- TRADE SELECTION MODAL --- */}
      <Modal visible={showTradeModal} animationType="slide" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Trade</Text>
              <TouchableOpacity onPress={() => setShowTradeModal(false)}>
                <Icon name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>
            
            {loadingTrades ? (
              <ActivityIndicator size="large" color="#4F7EDC" style={{ padding: 20 }} />
            ) : tradeOptions.length > 0 ? (
              <FlatList
                data={tradeOptions}
                keyExtractor={(item) => item.id.toString()}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.modalItem}
                    onPress={() => {
                      handleInputChange("specialSkill", item.skill_name);
                      setShowTradeModal(false);
                    }}
                  >
                    <Text style={[
                      styles.modalItemText, 
                      formData.specialSkill === item.skill_name && styles.modalItemTextSelected
                    ]}>
                      {item.skill_name}
                    </Text>
                    {formData.specialSkill === item.skill_name && (
                      <Icon name="checkmark" size={20} color="#4F7EDC" />
                    )}
                  </TouchableOpacity>
                )}
              />
            ) : (
              <View style={{ padding: 20, alignItems: 'center' }}>
                <Text style={{ color: '#666' }}>No trades found for this category.</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  )
}

export default AddCandidateScreen

const styles = StyleSheet.create({
  container: {
    flex: 1, 
    backgroundColor: "#F5F8FC",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight : 0,
  },
  stickyHeader: {
    backgroundColor: "#F5F8FC",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    zIndex: 10,
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    padding: 5, 
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#000",
  },
  keyboardAvoidingView: {
    flex: 1, 
  },
  scrollContent: {
    padding: 16,
    paddingTop: 10,
    paddingBottom: 40,
  },
  sectionContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: "#333",
  },
  helperText: {
    fontSize: 12,
    color: "#666",
    marginBottom: 10,
  },
  uploadedFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  fileInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  thumbnail: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: '#f0f0f0',
  },
  pdfThumbnail: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FAB1A0'
  },
  fileName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  deleteButton: {
    padding: 8,
  },
  uploadBtn: {
    backgroundColor: "#4CB6C3",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
  },
  uploadBtnDisabled: {
    backgroundColor: "#A0CED1",
    opacity: 0.7,
  },
  uploadText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 14,
  },
  inputGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 6,
    color: "#333",
  },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#C9D6EA",
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: "#000", 
  },
  inputError: {
    borderColor: "#FF4444",
    borderWidth: 1.5,
  },
  errorText: {
    color: "#FF4444",
    fontSize: 12,
    marginTop: 4,
    marginLeft: 2,
    fontWeight: "500"
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginVertical: 10,
    color: "#333",
  },
  required: {
    color: "red",
  },
  photoContainer: {
    alignSelf: "center",
    marginBottom: 15,
  },
  photoBox: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    borderColor: "#4F7EDC",
    borderStyle: "dashed",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F0F5FF",
  },
  photoPreviewWrapper: {
    position: "relative",
  },
  photoPreview: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    borderColor: "#4F7EDC",
  },
  photoOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    borderBottomLeftRadius: 70,
    borderBottomRightRadius: 70,
    paddingVertical: 4,
  },
  retakeText: {
    color: "#fff",
    fontSize: 12,
    textAlign: "center",
    fontWeight: "600",
  },
  photoHint: {
    fontSize: 12,
    color: "#666",
    textAlign: "center",
  },
  removePhotoBtn: {
    alignSelf: "center",
    marginTop: 5,
    paddingHorizontal: 15,
    paddingVertical: 5,
    backgroundColor: "#FF6B6B",
    borderRadius: 6,
    marginBottom: 15,
  },
  removePhotoText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },
  skillsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 12,
  },
  skillItem: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 15,
    marginBottom: 10,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 2,
    borderColor: "#4F7EDC",
    borderRadius: 4,
    marginRight: 8,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  checkboxSelected: {
    backgroundColor: "#4F7EDC",
  },
  checkmark: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "bold",
  },
  skillLabel: {
    fontSize: 14,
    color: "#333",
  },
  submitBtn: {
    backgroundColor: "#4F7EDC",
    paddingVertical: 14,
    borderRadius: 10,
    marginTop: 20,
    marginBottom: 20,
  },
  submitBtnDisabled: {
    backgroundColor: "#A0B8E0",
    opacity: 0.7,
  },
  submitText: {
    color: "#fff",
    textAlign: "center",
    fontSize: 16,
    fontWeight: "700",
  },
  progressText: {
    color: "#2F6FED",
    fontSize: 12,
    textAlign: "center",
    fontWeight: "500",
    marginTop: 5,
  },
  calendarIconOverlay: {
    position: 'absolute',
    right: 12,
    top: 14,
  },
  radioGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 5,
  },
  radioItem: {
    flexDirection: 'row',
    alignItems: "center",
    marginRight: 20,
    marginBottom: 8,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#4F7EDC',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    backgroundColor: '#fff',
  },
  radioOuterSelected: {
    borderColor: '#4F7EDC',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#4F7EDC',
  },
  radioLabel: {
    fontSize: 14,
    color: '#333',
  },

  // --- MODAL STYLES ---
  dropdownTrigger: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#C9D6EA",
    borderRadius: 8,
    padding: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dropdownText: {
    fontSize: 14,
    color: "#000",
  },
  placeholderText: {
    color: "#999",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContainer: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: "60%",
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#333",
  },
  modalItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F5F8FC",
  },
  modalItemText: {
    fontSize: 16,
    color: "#333",
  },
  modalItemTextSelected: {
    color: "#4F7EDC",
    fontWeight: "700",
  },
})