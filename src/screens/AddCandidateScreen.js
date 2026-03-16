"use client"

import React, { useState, useRef, useEffect } from "react"
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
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
import { SafeAreaView } from "react-native-safe-area-context"

// ─────────────────────────────────────────────────────────────────────────────
// DATE NORMALIZER
// Accepts ANY format from OCR and always returns "YYYY-MM-DD" or "" on failure.
//   DD/MM/YYYY  DD-MM-YYYY  DD.MM.YYYY
//   YYYY/MM/DD  YYYY-MM-DD  YYYY.MM.DD
//   D/M/YYYY  (single-digit day/month)
// ─────────────────────────────────────────────────────────────────────────────
const normalizeToAPIDate = (raw = "") => {
  if (!raw) return ""
  const cleaned = raw.trim()
  const parts = cleaned.split(/[\/\-\.\s]+/)
  if (parts.length !== 3) return ""

  const [a, b, c] = parts.map((p) => p.trim())
  let day, month, year

  if (a.length === 4) {
    // YYYY-MM-DD
    year  = parseInt(a, 10)
    month = parseInt(b, 10)
    day   = parseInt(c, 10)
  } else if (c.length === 4) {
    // DD/MM/YYYY
    day   = parseInt(a, 10)
    month = parseInt(b, 10)
    year  = parseInt(c, 10)
  } else {
    // DD/MM/YY fallback
    day   = parseInt(a, 10)
    month = parseInt(b, 10)
    year  = parseInt(c, 10)
    if (year < 100) year += year < 30 ? 2000 : 1900
  }

  if (
    isNaN(day)   || isNaN(month) || isNaN(year) ||
    day   < 1    || day   > 31   ||
    month < 1    || month > 12   ||
    year  < 1900 || year  > 2100
  ) return ""

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

// Display helper: show DD/MM/YYYY in UI, store YYYY-MM-DD in state
const toDisplayDate = (apiDate = "") => {
  if (!apiDate) return ""
  const parts = apiDate.split("-")
  if (parts.length !== 3) return apiDate
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

// ─────────────────────────────────────────────────────────────────────────────

const INITIAL_FORM_DATA = {
  aadhaarNo: "",
  name: "",
  mobile: "",
  alternatePhone: "",
  dob: "",                  // always stored as YYYY-MM-DD internally
  gender: "",
  genderId: null,
  skill: "",
  skillId: null,
  specialSkill: "",
  specialSkillId: null,
  customTrade: "",          // manual entry when "Others" trade is selected
  experience: "",
  region: "",
  district: "",
  uan: "",
  preferredSite: "",
  preferredSiteId: null,
  tentativeJoiningDate: "", // always stored as YYYY-MM-DD internally
}

const AddCandidateScreen = ({ navigation, route }) => {
  const { token, userId, userEmail } = route.params || { token: null, userId: null, userEmail: "" }

  // ── BASE URL — swap to angwfm.vishvin.com after hosting ────────────────────
  const BASE_URL         = "https://angwfm.vishvin.com/wfms-service"
  const DROPDOWN_API_URL = `${BASE_URL}/addCandiDates/addcandiDpDwns`
  const GENDER_API_URL   = `${BASE_URL}/userCreation/userDpwns`
  const SUBMIT_API_URL   = `${BASE_URL}/addCandiDates/submitCandidates`

  // --- STATE ---
  const [photo, setPhoto]                             = useState(null)
  const [processingPhoto, setProcessingPhoto]         = useState(false)
  const [aadhaarDocuments, setAadhaarDocuments]       = useState([])
  const [isProcessingOCR, setIsProcessingOCR]         = useState(false)
  const [ocrProgress, setOcrProgress]                 = useState("")
  const [showOcrWarning, setShowOcrWarning]           = useState(false)

  // Dynamic Dropdown Data
  const [departmentOptions, setDepartmentOptions]     = useState([])
  const [tradeOptions, setTradeOptions]               = useState([])
  const [genderOptions, setGenderOptions]             = useState([])
  const [mainSiteOptions, setMainSiteOptions]         = useState([])

  const [loadingTrades, setLoadingTrades]             = useState(false)
  const [showTradeModal, setShowTradeModal]           = useState(false)
  const [showMainSiteModal, setShowMainSiteModal]     = useState(false)
  const [isSubmitting, setIsSubmitting]               = useState(false)
  const [showDatePicker, setShowDatePicker]           = useState(false)
  const [showTentativePicker, setShowTentativePicker] = useState(false)

  // Track whether "Others" trade option is selected
  const [isOthersTrade, setIsOthersTrade]             = useState(false)

  const [formData, setFormData] = useState(INITIAL_FORM_DATA)
  const [errors, setErrors]     = useState({})

  // --- ANIMATION REFS ---
  const aadhaarAnim   = useRef(new Animated.Value(0)).current
  const mobileAnim    = useRef(new Animated.Value(0)).current
  const altMobileAnim = useRef(new Animated.Value(0)).current
  const uanAnim       = useRef(new Animated.Value(0)).current

  // --- FETCH INITIAL DATA ---
  useEffect(() => {
    if (token) {
      fetchInitialDropdowns()
    } else {
      Alert.alert("Error", "Authentication token not found")
      navigation.goBack()
    }
  }, [token])

  const fetchInitialDropdowns = async () => {
    const { token, userEmail } = route.params
    try {
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      }

      // Fetch Skills / Departments
      const skillRes  = await fetch(DROPDOWN_API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ flagId: 1, requestUserName: userEmail }),
      })
      const skillJson = await skillRes.json()
      if (skillJson.status && skillJson.data) setDepartmentOptions(skillJson.data)

      // Fetch Main Sites
      const siteRes  = await fetch(DROPDOWN_API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ flagId: 3, requestUserName: userEmail }),
      })
      const siteJson = await siteRes.json()
      if (siteJson.status && siteJson.data) setMainSiteOptions(siteJson.data)

      // Fetch Genders
      const genRes  = await fetch(GENDER_API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ flagId: 5, requestUserEmail: userEmail }),
      })
      const genJson = await genRes.json()
      if (genJson.status && genJson.data) setGenderOptions(genJson.data)
    } catch (error) {
      console.error("Fetch Error:", error)
    }
  }

  // --- FETCH TRADES when skill changes ---
  useEffect(() => {
    if (formData.skillId && token) {
      fetchTrades(formData.skillId)
      setFormData((prev) => ({
        ...prev,
        specialSkill: "",
        specialSkillId: null,
        customTrade: "",
      }))
      setIsOthersTrade(false)
    }
  }, [formData.skillId, token])

  const fetchTrades = async (deptId) => {
    setLoadingTrades(true)
    try {
      const response = await fetch(DROPDOWN_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          flagId: 2,
          DepartmentId: deptId,
          requestUserEmail: userEmail,
        }),
      })
      const json = await response.json()
      if (json.status && json.data) setTradeOptions(json.data)
    } catch (error) {
      console.error("Failed to fetch trades", error)
    } finally {
      setLoadingTrades(false)
    }
  }

  // --- ANIMATION ---
  const shakeInput = (animValue) => {
    Animated.sequence([
      Animated.timing(animValue, { toValue: 10,  duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 10,  duration: 50, useNativeDriver: true }),
      Animated.timing(animValue, { toValue: 0,   duration: 50, useNativeDriver: true }),
    ]).start()
  }

  // DOB max = today minus 12 years
  const getMaxDOB = () => {
    const max = new Date()
    max.setFullYear(max.getFullYear() - 12)
    return max
  }

  // --- RESET FORM ---
  const handleResetForm = () => {
    Alert.alert(
      "Reset Form",
      "Are you sure you want to reset all fields? This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          style: "destructive",
          onPress: () => {
            setFormData(INITIAL_FORM_DATA)
            setPhoto(null)
            setAadhaarDocuments([])
            setErrors({})
            setShowOcrWarning(false)
            setOcrProgress("")
            setTradeOptions([])
            setIsOthersTrade(false)
          },
        },
      ]
    )
  }

  // --- VALIDATION on blur ---
  const handleBlurValidation = (field) => {
    const value = formData[field]
    let errorMsg = null
    let animRef  = null

    if (field === "aadhaarNo" && value.length > 0 && value.length !== 12) {
      errorMsg = "Aadhaar must be 12 digits"
      animRef  = aadhaarAnim

    } else if (field === "uan" && value.length > 0 && value.length !== 12) {
      errorMsg = "UAN must be 12 digits"
      animRef  = uanAnim

    } else if (field === "mobile") {
      if (value.length > 0 && value.length !== 10) {
        errorMsg = "Mobile must be 10 digits"
        animRef  = mobileAnim
      } else if (value.length === 10 && formData.alternatePhone && value === formData.alternatePhone) {
        errorMsg = "Mobile and Alternate number cannot be same"
        animRef  = mobileAnim
      } else if (value.length === 10 && !/^[6-9]/.test(value)) {
        errorMsg = "Mobile number must start with 6, 7, 8 or 9"
        animRef  = mobileAnim
      }
      // Clear alternate phone duplicate error if mobile is now different
      if (formData.alternatePhone && value !== formData.alternatePhone) {
        setErrors((prev) => ({
          ...prev,
          alternatePhone:
            prev.alternatePhone === "Mobile and Alternate number cannot be same"
              ? null
              : prev.alternatePhone,
        }))
      }

    } else if (field === "alternatePhone") {
      if (value.length > 0 && value.length !== 10) {
        errorMsg = "Alternate No must be 10 digits"
        animRef  = altMobileAnim                      // ✅ correct ref
      } else if (value.length === 10 && !/^[6-9]/.test(value)) {
        errorMsg = "Mobile number must start with 6, 7, 8 or 9"
        animRef  = altMobileAnim                      // ✅ fixed — was wrongly mobileAnim
      } else if (value.length === 10 && formData.mobile && value === formData.mobile) {
        errorMsg = "Mobile and Alternate number cannot be same"
        animRef  = altMobileAnim                      // ✅ correct ref
      }
    }

    setErrors((prev) => ({ ...prev, [field]: errorMsg }))
    if (errorMsg && animRef) shakeInput(animRef)
  }

  // --- INPUT HANDLER ---
  const handleInputChange = (field, value) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: null }))

    if (["name", "district", "region"].includes(field)) {
      if (!/^[a-zA-Z\s]*$/.test(value)) return
      if (value.length > 15) return
    }

    if (["aadhaarNo", "uan"].includes(field)) {
      if (!/^\d*$/.test(value)) return
      if (value.length > 12) return
    }

    if (["mobile", "alternatePhone"].includes(field)) {
      if (!/^\d*$/.test(value)) return
      if (value.length > 10) return
      if (value.length === 1 && !/[6-9]/.test(value)) return
    }

    if (field === "experience") {
      if (!/^\d*$/.test(value)) return
      if (value.length > 2) return
    }

    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  // --- CAMERA PERMISSION ---
  const requestCameraPermission = async () => {
    if (Platform.OS === "android") {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
          {
            title: "Camera Permission",
            message: "App needs camera access",
            buttonPositive: "OK",
          }
        )
        return granted === PermissionsAndroid.RESULTS.GRANTED
      } catch (err) {
        return false
      }
    }
    return true
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // OCR — normalize date immediately after extraction so stored value is always
  //        YYYY-MM-DD and the API never sees an ambiguous format.
  // ─────────────────────────────────────────────────────────────────────────────
  const processAadhaarDocuments = async (documents) => {
    if (!documents || documents.length === 0) return
    try {
      setIsProcessingOCR(true)
      setOcrProgress(`Processing ${documents.length} document(s)...`)

      const allExtractedData = {
        aadhaarNo: "",
        name: "",
        mobile: "",
        dob: "",
        gender: "",
        district: "",
        region: "",
      }

      for (let i = 0; i < documents.length; i++) {
        const doc = documents[i]
        try {
          let imagesToProcess = []
          const isPdfDoc =
            doc.type === "application/pdf" ||
            (doc.name && doc.name.toLowerCase().endsWith(".pdf"))

          if (isPdfDoc) {
            try {
              const convertedImages = await extractAllPdfPages(doc.uri)
              if (convertedImages && convertedImages.length > 0)
                imagesToProcess = convertedImages
            } catch (pdfError) {
              continue
            }
          } else {
            imagesToProcess = [doc.uri]
          }

          for (const imageUri of imagesToProcess) {
            try {
              let ocrUri = imageUri
              if (
                !ocrUri.startsWith("file://") &&
                !ocrUri.startsWith("content://")
              )
                ocrUri = `file://${imageUri}`
              const ocrResult     = await TextRecognition.recognize(ocrUri)
              const extractedData = extractAadhaarDetails(ocrResult)
              Object.keys(extractedData).forEach((key) => {
                if (extractedData[key] && !allExtractedData[key])
                  allExtractedData[key] = extractedData[key]
              })
            } catch (ocrError) {}
          }
        } catch (docError) {}
      }

      setIsProcessingOCR(false)
      setOcrProgress("")

      // Normalize OCR date to YYYY-MM-DD before storing
      const normalizedDob = normalizeToAPIDate(allExtractedData.dob)

      setFormData((prev) => ({
        ...prev,
        aadhaarNo: prev.aadhaarNo || allExtractedData.aadhaarNo || "",
        name:      prev.name      || allExtractedData.name      || "",
        mobile:    prev.mobile    || allExtractedData.mobile    || "",
        dob:       prev.dob       || normalizedDob              || "",
        gender:    prev.gender    || allExtractedData.gender    || "",
        region:    prev.region    || allExtractedData.region    || "",
        district:  prev.district  || allExtractedData.district  || "",
      }))

      // Match OCR gender string to API gender option
      if (allExtractedData.gender && genderOptions.length > 0) {
        const matched = genderOptions.find(
          (opt) =>
            opt.GenderName.toLowerCase() ===
            allExtractedData.gender.toLowerCase()
        )
        if (matched) {
          setFormData((prev) => ({
            ...prev,
            gender:   matched.GenderName,
            genderId: matched.GenderId,
          }))
        }
      }

      const extractedFields = Object.keys(allExtractedData).filter(
        (key) => allExtractedData[key]
      )
      if (extractedFields.length > 0) setShowOcrWarning(true)
    } catch (error) {
      setIsProcessingOCR(false)
      setOcrProgress("")
      Alert.alert("Processing Error", "Failed to process documents.")
    }
  }

  const processAadhaarImages = async (imageUris) => {
    const documents = imageUris.map((uri) => ({
      uri,
      type: "image/jpeg",
      name: `image_${Date.now()}.jpg`,
    }))
    await processAadhaarDocuments(documents)
  }

  // --- AADHAAR DOCUMENT HANDLERS ---
  const handleCaptureAadhaar = async () => {
    if (aadhaarDocuments.length >= 2)
      return Alert.alert("Limit Reached", "Max 2 documents allowed.")
    const hasPermission = await requestCameraPermission()
    if (!hasPermission) return
    launchCamera(
      {
        mediaType: "photo",
        quality: 0.8,
        maxWidth: 1024,
        maxHeight: 1024,
        saveToPhotos: false,
      },
      (response) => {
        if (response.assets && response.assets.length > 0) {
          const asset  = response.assets[0]
          const newDoc = {
            uri:  asset.uri,
            type: asset.type || "image/jpeg",
            name: asset.fileName,
          }
          setAadhaarDocuments((prev) => [...prev, newDoc])
          processAadhaarImages([asset.uri])
        }
      }
    )
  }

  const handlePickAadhaar = async () => {
    if (aadhaarDocuments.length >= 2)
      return Alert.alert("Limit Reached", "Max 2 documents allowed.")
    try {
      const results = await DocumentPicker.pick({
        type: [DocumentPicker.types.images, DocumentPicker.types.pdf],
        allowMultipleSelection: true,
        copyTo: "cachesDirectory",
      })
      if (!results || results.length === 0) return
      const selectedDocs = results
        .slice(0, 2 - aadhaarDocuments.length)
        .map((file) => ({
          uri:  file.fileCopyUri || file.uri,
          type:
            file.type ||
            (file.name?.toLowerCase().endsWith(".pdf")
              ? "application/pdf"
              : "image/jpeg"),
          name: file.name,
        }))
      setAadhaarDocuments((prev) => [...prev, ...selectedDocs])
      processAadhaarDocuments(selectedDocs)
    } catch (error) {
      if (!DocumentPicker.isCancel(error))
        Alert.alert("Error", "Failed to pick document.")
    }
  }

  const showAadhaarOptions = () => {
    Alert.alert("Add Aadhaar Document", "Choose an option", [
      { text: "Take Photo",            onPress: handleCaptureAadhaar },
      { text: "Upload File (Img/PDF)", onPress: handlePickAadhaar },
      { text: "Cancel", style: "cancel" },
    ])
  }

  // Clear OCR-populated fields when all documents are removed
  const removeAadhaarDocument = (indexToRemove) => {
    Alert.alert("Remove", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          setAadhaarDocuments((prev) => {
            const updated = prev.filter((_, index) => index !== indexToRemove)
            if (updated.length === 0) {
              setFormData((prev) => ({
                ...prev,
                aadhaarNo: "",
                name:      "",
                mobile:    "",
                dob:       "",
                gender:    "",
                genderId:  null,
                region:    "",
                district:  "",
              }))
              setShowOcrWarning(false)
            }
            return updated
          })
        },
      },
    ])
  }

  // --- PHOTO HANDLER ---
  const handlePhotoPress = async () => {
    const hasPermission = await requestCameraPermission()
    if (!hasPermission) return
    setProcessingPhoto(true)
    launchCamera(
      { mediaType: "photo", cameraType: "front", quality: 0.8 },
      (response) => {
        setProcessingPhoto(false)
        if (response.assets && response.assets.length > 0)
          setPhoto(response.assets[0].uri)
      }
    )
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // DATE PICKER HELPERS
  // Internal state always YYYY-MM-DD. Picker reads a JS Date from it.
  // ─────────────────────────────────────────────────────────────────────────────
  const getDateObject = (dateString) => {
    if (!dateString) return getMaxDOB()
    const normalized = normalizeToAPIDate(dateString)
    const parts      = normalized.split("-")
    if (parts.length === 3)
      return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
    return getMaxDOB()
  }

  // DOB confirm — guards against age < 12
  const handleDateConfirm = (event, selectedDate) => {
    setShowDatePicker(false)
    if (selectedDate) {
      if (selectedDate > getMaxDOB()) {
        Alert.alert("Invalid Date", "Candidate must be at least 12 years old.")
        return
      }
      const formatted = `${selectedDate.getFullYear()}-${String(
        selectedDate.getMonth() + 1
      ).padStart(2, "0")}-${String(selectedDate.getDate()).padStart(2, "0")}`
      handleInputChange("dob", formatted)
    }
  }

  const handleTentativeDateConfirm = (event, selectedDate) => {
    setShowTentativePicker(false)
    if (selectedDate) {
      const formatted = `${selectedDate.getFullYear()}-${String(
        selectedDate.getMonth() + 1
      ).padStart(2, "0")}-${String(selectedDate.getDate()).padStart(2, "0")}`
      handleInputChange("tentativeJoiningDate", formatted)
    }
  }

  // Helper: is this trade the "Others" option?
  const isOthersOption = (name = "") =>
    name.trim().toLowerCase() === "others"

  // ─────────────────────────────────────────────────────────────────────────────
  // SUBMIT
  // ─────────────────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const validationErrors = []

    if (!formData.aadhaarNo || formData.aadhaarNo.length !== 12)
      validationErrors.push("Aadhaar No must be exactly 12 digits")
    if (formData.uan && formData.uan.length !== 12)
      validationErrors.push("UAN must be exactly 12 digits")
    if (!formData.mobile || formData.mobile.length !== 10)
      validationErrors.push("Mobile No must be exactly 10 digits")
    if (formData.alternatePhone && formData.alternatePhone.length !== 10)
      validationErrors.push("Alternate Phone must be exactly 10 digits")
    if (
      formData.mobile &&
      formData.alternatePhone &&
      formData.mobile === formData.alternatePhone
    )
      validationErrors.push("Mobile and Alternate Phone number cannot be the same")
    if (!photo)
      validationErrors.push("Candidate Photo is required")
    if (aadhaarDocuments.length < 1)
      validationErrors.push("At least 1 Aadhaar document is required")
    if (!formData.name?.trim())
      validationErrors.push("Full Name is required")
    if (!formData.region?.trim())
      validationErrors.push("Region/State is required")
    if (!formData.district?.trim())
      validationErrors.push("District is required")

    if (!formData.dob) {
      validationErrors.push("Date of Birth is required")
    } else {
      const safeDob = normalizeToAPIDate(formData.dob)
      if (!safeDob) {
        validationErrors.push(
          "Date of Birth format is invalid. Please re-select using the calendar."
        )
      } else if (new Date(safeDob) > getMaxDOB()) {
        validationErrors.push("Candidate must be at least 12 years old")
      }
    }

    if (!formData.genderId)
      validationErrors.push("Gender is required")
    if (!formData.skillId)
      validationErrors.push("Skill selection is required")
    if (isOthersTrade && !formData.customTrade?.trim())
      validationErrors.push("Please enter the trade name for 'Others'")
    if (!formData.preferredSiteId)
      validationErrors.push("Preferred Site is required")
    if (!formData.tentativeJoiningDate)
      validationErrors.push("Tentative Joining Date is required")
    if (Object.values(errors).some((e) => e !== null))
      validationErrors.push("Please fix the highlighted errors before submitting.")

    if (validationErrors.length > 0) {
      Alert.alert("Validation Error", validationErrors.join("\n"))
      return
    }

    setIsSubmitting(true)
    try {
      // Always normalize both dates to YYYY-MM-DD right before the API call
      const apiDob           = normalizeToAPIDate(formData.dob)
      const apiTentativeDate = normalizeToAPIDate(formData.tentativeJoiningDate)

      if (!apiDob) {
        Alert.alert(
          "Date Error",
          "Date of Birth could not be converted. Please re-select using the calendar icon."
        )
        setIsSubmitting(false)
        return
      }
      if (!apiTentativeDate) {
        Alert.alert(
          "Date Error",
          "Tentative Joining Date could not be converted. Please re-select using the calendar icon."
        )
        setIsSubmitting(false)
        return
      }

      const apiFormData = new FormData()
      apiFormData.append("FullName",        formData.name?.trim()               || "")
      apiFormData.append("AadharNumber",    formData.aadhaarNo?.trim()          || "")
      apiFormData.append("MobileNumber",    formData.mobile?.trim()             || "")
      apiFormData.append("AltMobileNumber", formData.alternatePhone?.trim()     || "")
      apiFormData.append("DateOfBirth",     apiDob)                               // ← normalized
      apiFormData.append("GenderId",        formData.genderId?.toString()       || "")
      apiFormData.append("DepartmentId",    formData.skillId?.toString()        || "")
      apiFormData.append("DesignationId",   formData.specialSkillId?.toString() || "")
      apiFormData.append("Experience",      formData.experience?.trim()         || "0")
      apiFormData.append("UANNumber",       formData.uan?.trim()                || "")
      apiFormData.append("MainSitesId",     formData.preferredSiteId?.toString()|| "")
      apiFormData.append("TentJoinDate",    apiTentativeDate)                     // ← normalized
      apiFormData.append("CreatedByUserId", userId.toString())
      apiFormData.append("StateName",       formData.region?.trim()             || "")
      apiFormData.append("DistrictName",    formData.district?.trim()           || "")

      // OtherDesignationName — only sent when "Others" trade is selected
      if (isOthersTrade) {
        apiFormData.append("OtherDesignationName", formData.customTrade?.trim() || "")
      }

      if (photo) {
        apiFormData.append("photo", {
          uri:  photo,
          type: "image/jpeg",
          name: "candidate_photo.jpg",
        })
      }

      aadhaarDocuments.forEach((doc, index) => {
        apiFormData.append("aadharImages", {
          uri:  doc.uri,
          type: doc.type,
          name:
            doc.name ||
            `aadhaar_${index + 1}.${doc.type === "application/pdf" ? "pdf" : "jpg"}`,
        })
      })

      const response = await fetch(SUBMIT_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "multipart/form-data",
        },
        body: apiFormData,
      })

      const result = await response.json()

      if (response.ok && result.status !== false) {
        Alert.alert(
          "Success",
          result.message || "Candidate submitted successfully!",
          [
            {
              text: "OK",
              onPress: () => {
                setPhoto(null)
                setAadhaarDocuments([])
                setFormData(INITIAL_FORM_DATA)
                setErrors({})
                setIsOthersTrade(false)
                navigation.goBack()
              },
            },
          ]
        )
      } else {
        Alert.alert(
          "Submission Failed",
          result.message || "Failed to submit candidate."
        )
      }
    } catch (error) {
      console.error("Submit Error:", error)
      Alert.alert("Error", "Network request failed. Please check your connection.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const isPdf = (doc) =>
    doc.type === "application/pdf" ||
    (doc.name && doc.name.toLowerCase().endsWith(".pdf"))

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle="dark-content"
        backgroundColor="#F5F8FC"
        translucent={false}
      />

      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <View style={styles.stickyHeader}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Icon name="arrow-back" size={24} color="#2F6FED" />
        </TouchableOpacity>

        <View style={styles.headerTitleContainer}>
          <Icon
            name="person-add"
            size={20}
            color="#000"
            style={{ marginRight: 8 }}
          />
          <Text style={styles.headerTitle}>Add Candidate</Text>
        </View>

        <TouchableOpacity
          onPress={handleResetForm}
          style={styles.resetHeaderButton}
          disabled={isSubmitting || isProcessingOCR}
        >
          <Icon name="refresh-outline" size={16} color="#E74C3C" />
          <Text style={styles.resetHeaderText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardAvoidingView}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >

          {/* ── Aadhaar Upload Section ─────────────────────────────────────── */}
          <View style={styles.sectionContainer}>
            <Text style={styles.label}>
              Aadhaar Documents <Text style={styles.required}>*</Text>
            </Text>
            <Text style={styles.helperText}>Upload Front & Back (Max 2)</Text>

            {aadhaarDocuments.map((doc, index) => (
              <View key={index} style={styles.uploadedFileRow}>
                <View style={styles.fileInfo}>
                  {isPdf(doc) ? (
                    <View style={[styles.thumbnail, styles.pdfThumbnail]}>
                      <Icon name="document-text" size={24} color="#E74C3C" />
                    </View>
                  ) : (
                    <Image source={{ uri: doc.uri }} style={styles.thumbnail} />
                  )}
                  <View style={{ marginLeft: 10, flex: 1 }}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {doc.name || `Document ${index + 1}`}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  onPress={() => removeAadhaarDocument(index)}
                  style={styles.deleteButton}
                >
                  <Icon name="trash-outline" size={20} color="#FF4444" />
                </TouchableOpacity>
              </View>
            ))}

            {aadhaarDocuments.length < 2 && (
              <TouchableOpacity
                style={[
                  styles.uploadBtn,
                  isProcessingOCR && styles.uploadBtnDisabled,
                ]}
                onPress={showAadhaarOptions}
                disabled={isProcessingOCR}
              >
                {isProcessingOCR ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Icon
                      name="cloud-upload-outline"
                      size={18}
                      color="#fff"
                      style={{ marginRight: 8 }}
                    />
                    <Text style={styles.uploadText}>
                      {aadhaarDocuments.length === 0
                        ? "Upload Aadhaar"
                        : "Add Second Page"}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            )}
            {ocrProgress ? (
              <Text style={styles.progressText}>{ocrProgress}</Text>
            ) : null}
          </View>

          {/* ── OCR Warning Banner ─────────────────────────────────────────── */}
          {showOcrWarning && (
            <View style={styles.ocrWarningBox}>
              <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
                <Icon name="warning-outline" size={18} color="#856404" />
                <Text style={styles.ocrWarningText}>
                  OCR may extract incorrect details. Please double-check all
                  fields before submitting.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowOcrWarning(false)}>
                <Icon name="close-circle" size={18} color="#856404" />
              </TouchableOpacity>
            </View>
          )}

          {/* ── Aadhaar Number ────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Aadhaar No. <Text style={styles.required}>*</Text>
            </Text>
            <Animated.View style={{ transform: [{ translateX: aadhaarAnim }] }}>
              <TextInput
                style={[styles.input, errors.aadhaarNo && styles.inputError]}
                placeholder="12 digits"
                value={formData.aadhaarNo}
                onChangeText={(t) => handleInputChange("aadhaarNo", t)}
                onBlur={() => handleBlurValidation("aadhaarNo")}
                keyboardType="numeric"
                maxLength={12}
                editable={!isProcessingOCR}
              />
            </Animated.View>
            {errors.aadhaarNo && (
              <Text style={styles.errorText}>{errors.aadhaarNo}</Text>
            )}
          </View>

          {/* ── Full Name ─────────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Full Name <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Enter Full Name"
              value={formData.name}
              onChangeText={(t) => handleInputChange("name", t)}
              maxLength={30}
              autoCapitalize="words"
              editable={!isProcessingOCR}
            />
          </View>

          {/* ── Mobile Number ─────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Mobile Number <Text style={styles.required}>*</Text>
            </Text>
            <Animated.View style={{ transform: [{ translateX: mobileAnim }] }}>
              <TextInput
                style={[styles.input, errors.mobile && styles.inputError]}
                placeholder="10 digits"
                value={formData.mobile}
                onChangeText={(t) => handleInputChange("mobile", t)}
                onBlur={() => handleBlurValidation("mobile")}
                keyboardType="phone-pad"
                maxLength={10}
                editable={!isProcessingOCR}
              />
            </Animated.View>
            {errors.mobile && (
              <Text style={styles.errorText}>{errors.mobile}</Text>
            )}
          </View>

          {/* ── Alternate Phone ───────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Alternate Phone Number</Text>
            <Animated.View
              style={{ transform: [{ translateX: altMobileAnim }] }}
            >
              <TextInput
                style={[
                  styles.input,
                  errors.alternatePhone && styles.inputError,
                ]}
                placeholder="10 digits"
                value={formData.alternatePhone}
                onChangeText={(t) => handleInputChange("alternatePhone", t)}
                onBlur={() => handleBlurValidation("alternatePhone")}
                keyboardType="phone-pad"
                maxLength={10}
                editable={!isProcessingOCR}
              />
            </Animated.View>
            {errors.alternatePhone && (
              <Text style={styles.errorText}>{errors.alternatePhone}</Text>
            )}
          </View>

          {/* ── Date of Birth ─────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Date Of Birth <Text style={styles.required}>*</Text>
            </Text>
            <Text style={styles.dobHint}>
              Candidate must be at least 12 years old.
            </Text>
            <TouchableOpacity
              onPress={() => setShowDatePicker(true)}
              activeOpacity={0.8}
              disabled={isProcessingOCR}
            >
              <View pointerEvents="none">
                {/* Display as DD/MM/YYYY; stored internally as YYYY-MM-DD */}
                <TextInput
                  style={[styles.input, styles.dateInput]}
                  placeholder="DD/MM/YYYY"
                  value={toDisplayDate(formData.dob)}
                  editable={false}
                />
                <Icon
                  name="calendar-outline"
                  size={20}
                  color="#666"
                  style={styles.calendarIconOverlay}
                />
              </View>
            </TouchableOpacity>
            {/* Tiny API-format note so user knows what's being sent */}
            {/* {formData.dob ? (
              <Text style={styles.dateFormatNote}>
                API format:{" "}
                <Text style={{ fontWeight: "700" }}>{formData.dob}</Text>
              </Text>
            ) : null} */}
            {showDatePicker && (
              <DateTimePicker
                value={getDateObject(formData.dob)}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={handleDateConfirm}
                maximumDate={getMaxDOB()}
              />
            )}
          </View>

          {/* ── Gender ───────────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Gender <Text style={styles.required}>*</Text>
            </Text>
            <View style={styles.radioGroup}>
              {genderOptions.length > 0 ? (
                genderOptions.map((option) => (
                  <TouchableOpacity
                    key={option.GenderId}
                    style={styles.radioItem}
                    onPress={() => {
                      handleInputChange("gender",   option.GenderName)
                      handleInputChange("genderId", option.GenderId)
                    }}
                    disabled={isProcessingOCR}
                  >
                    <View
                      style={[
                        styles.radioOuter,
                        formData.genderId === option.GenderId &&
                          styles.radioOuterSelected,
                      ]}
                    >
                      {formData.genderId === option.GenderId && (
                        <View style={styles.radioInner} />
                      )}
                    </View>
                    <Text style={styles.radioLabel}>{option.GenderName}</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <ActivityIndicator size="small" color="#4F7EDC" />
              )}
            </View>
          </View>

          {/* ── Photo ────────────────────────────────────────────────────── */}
          <Text style={styles.sectionTitle}>
            Photo <Text style={styles.required}>*</Text>
          </Text>
          <TouchableOpacity
            onPress={handlePhotoPress}
            style={styles.photoContainer}
            disabled={processingPhoto || isProcessingOCR}
          >
            {processingPhoto ? (
              <View style={styles.photoBox}>
                <ActivityIndicator size="large" color="#4F7EDC" />
              </View>
            ) : photo ? (
              <View style={styles.photoPreviewWrapper}>
                <Image source={{ uri: photo }} style={styles.photoPreview} />
                <View style={styles.photoOverlay}>
                  <Text style={styles.retakeText}>Retake</Text>
                </View>
              </View>
            ) : (
              <View style={styles.photoBox}>
                <Icon name="camera-outline" size={40} color="#4F7EDC" />
                <Text style={styles.photoHint}>Candidate Photo</Text>
              </View>
            )}
          </TouchableOpacity>
          {photo && !processingPhoto && (
            <TouchableOpacity
              onPress={() => setPhoto(null)}
              style={styles.removePhotoBtn}
            >
              <Text style={styles.removePhotoText}>Remove Photo</Text>
            </TouchableOpacity>
          )}

          {/* ── Skills (Department) ───────────────────────────────────────── */}
          <Text style={styles.sectionTitle}>
            Skills (Department) <Text style={styles.required}>*</Text>
          </Text>
          <View style={styles.radioGroup}>
            {departmentOptions.length > 0 ? (
              departmentOptions.map((skill) => (
                <TouchableOpacity
                  key={skill.DepartmentId}
                  style={styles.radioItem}
                  onPress={() => {
                    setFormData((prev) => ({
                      ...prev,
                      skill:         skill.DepartmentName,
                      skillId:       skill.DepartmentId,
                      specialSkill:  "",
                      specialSkillId: null,
                      customTrade:   "",
                    }))
                    setIsOthersTrade(false)
                  }}
                  disabled={isProcessingOCR}
                >
                  <View
                    style={[
                      styles.radioOuter,
                      formData.skillId === skill.DepartmentId &&
                        styles.radioOuterSelected,
                    ]}
                  >
                    {formData.skillId === skill.DepartmentId && (
                      <View style={styles.radioInner} />
                    )}
                  </View>
                  <Text style={styles.radioLabel}>{skill.DepartmentName}</Text>
                </TouchableOpacity>
              ))
            ) : (
              <ActivityIndicator size="small" color="#4F7EDC" />
            )}
          </View>

          {/* ── Trade (Designation) Dropdown ─────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Trade (Designation)</Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                if (!formData.skillId) {
                  Alert.alert("Required", "Please select a Skill first.")
                  return
                }
                setShowTradeModal(true)
              }}
              style={styles.dropdownTrigger}
              disabled={isProcessingOCR}
            >
              <Text
                style={[
                  styles.dropdownText,
                  !formData.specialSkill && styles.placeholderText,
                ]}
              >
                {formData.specialSkill || "Select Trade"}
              </Text>
              <Icon name="chevron-down" size={20} color="#666" />
            </TouchableOpacity>
          </View>

          {/* ── Others — custom trade input (conditional) ─────────────────── */}
          {isOthersTrade && (
            <View style={styles.inputGroup}>
              <View style={styles.othersLabelRow}>
                <Icon
                  name="create-outline"
                  size={15}
                  color="#4F7EDC"
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.fieldLabel,
                    { color: "#4F7EDC", marginBottom: 0 },
                  ]}
                >
                  Specify Trade <Text style={styles.required}>*</Text>
                </Text>
              </View>
              {/* <Text style={styles.othersHint}>
                Sent as{" "}
                <Text style={{ fontWeight: "700" }}>
                  OtherDesignationName
                </Text>{" "}
                to API.
              </Text> */}
              <View style={styles.othersInputWrapper}>
                <Icon
                  name="pencil-outline"
                  size={16}
                  color="#4F7EDC"
                  style={styles.othersInputIcon}
                />
                <TextInput
                  style={styles.othersInput}
                  placeholder="Enter trade name manually"
                  placeholderTextColor="#999"
                  value={formData.customTrade}
                  onChangeText={(t) => {
                    if (/^[a-zA-Z\s.\-]*$/.test(t) && t.length <= 50)
                      handleInputChange("customTrade", t)
                  }}
                  autoCapitalize="words"
                  editable={!isProcessingOCR}
                  returnKeyType="done"
                />
                {formData.customTrade.length > 0 && (
                  <TouchableOpacity
                    onPress={() => handleInputChange("customTrade", "")}
                  >
                    <Icon name="close-circle" size={18} color="#999" />
                  </TouchableOpacity>
                )}
              </View>
              {errors.customTrade && (
                <Text style={styles.errorText}>{errors.customTrade}</Text>
              )}
            </View>
          )}

          {/* ── Experience ───────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>Experience (Years)</Text>
            <TextInput
              style={styles.input}
              placeholder="Max 2 digits"
              value={formData.experience}
              onChangeText={(t) => handleInputChange("experience", t)}
              keyboardType="numeric"
              maxLength={2}
              editable={!isProcessingOCR}
            />
          </View>

          {/* ── Region / State ────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Region / State <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Enter State"
              value={formData.region}
              onChangeText={(t) => handleInputChange("region", t)}
              maxLength={15}
              editable={!isProcessingOCR}
            />
          </View>

          {/* ── District ──────────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              District <Text style={styles.required}>*</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Enter District"
              value={formData.district}
              onChangeText={(t) => handleInputChange("district", t)}
              maxLength={15}
              editable={!isProcessingOCR}
            />
          </View>

          {/* ── UAN Number ───────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>UAN Number</Text>
            <Animated.View style={{ transform: [{ translateX: uanAnim }] }}>
              <TextInput
                style={[styles.input, errors.uan && styles.inputError]}
                placeholder="12 digits"
                value={formData.uan}
                onChangeText={(t) => handleInputChange("uan", t)}
                onBlur={() => handleBlurValidation("uan")}
                keyboardType="numeric"
                maxLength={12}
                editable={!isProcessingOCR}
              />
            </Animated.View>
            {errors.uan && (
              <Text style={styles.errorText}>{errors.uan}</Text>
            )}
          </View>

          {/* ── Preferred Site ────────────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Preferred Site <Text style={styles.required}>*</Text>
            </Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                if (mainSiteOptions.length > 0) {
                  setShowMainSiteModal(true)
                } else {
                  Alert.alert(
                    "Error",
                    "No sites available. Please try again later."
                  )
                }
              }}
              style={styles.dropdownTrigger}
              disabled={isProcessingOCR}
            >
              <Text
                style={[
                  styles.dropdownText,
                  !formData.preferredSite && styles.placeholderText,
                ]}
              >
                {formData.preferredSite || "Select Preferred Site"}
              </Text>
              <Icon name="chevron-down" size={20} color="#666" />
            </TouchableOpacity>
          </View>

          {/* ── Tentative Joining Date ────────────────────────────────────── */}
          <View style={styles.inputGroup}>
            <Text style={styles.fieldLabel}>
              Tentative Joining Date <Text style={styles.required}>*</Text>
            </Text>
            <TouchableOpacity
              onPress={() => setShowTentativePicker(true)}
              activeOpacity={0.8}
              disabled={isProcessingOCR}
            >
              <View pointerEvents="none">
                <TextInput
                  style={[styles.input, styles.dateInput]}
                  placeholder="DD/MM/YYYY"
                  value={toDisplayDate(formData.tentativeJoiningDate)}
                  editable={false}
                />
                <Icon
                  name="calendar-outline"
                  size={20}
                  color="#666"
                  style={styles.calendarIconOverlay}
                />
              </View>
            </TouchableOpacity>
            {showTentativePicker && (
              <DateTimePicker
                value={getDateObject(formData.tentativeJoiningDate)}
                mode="date"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={handleTentativeDateConfirm}
                minimumDate={new Date()}
              />
            )}
          </View>

          {/* ── Submit Button ─────────────────────────────────────────────── */}
          <TouchableOpacity
            style={[
              styles.submitBtn,
              (isSubmitting || isProcessingOCR) && styles.submitBtnDisabled,
            ]}
            onPress={handleSubmit}
            disabled={isSubmitting || isProcessingOCR}
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.submitText}>
                {isProcessingOCR ? "Processing OCR..." : "Submit Candidate"}
              </Text>
            )}
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Trade Modal ───────────────────────────────────────────────────── */}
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
              <ActivityIndicator
                size="large"
                color="#4F7EDC"
                style={{ padding: 20 }}
              />
            ) : tradeOptions.length > 0 ? (
              <FlatList
                data={tradeOptions}
                keyExtractor={(item) =>
                  item.DesignationId?.toString() || Math.random().toString()
                }
                renderItem={({ item }) => {
                  const othersItem = isOthersOption(item.DesignationName)
                  const isSelected = formData.specialSkillId === item.DesignationId
                  return (
                    <TouchableOpacity
                      style={[
                        styles.modalItem,
                        othersItem && styles.modalItemOthers,
                      ]}
                      onPress={() => {
                        const selectedIsOthers = isOthersOption(
                          item.DesignationName
                        )
                        setIsOthersTrade(selectedIsOthers)
                        setFormData((prev) => ({
                          ...prev,
                          specialSkill:   item.DesignationName,
                          specialSkillId: item.DesignationId,
                          customTrade: selectedIsOthers
                            ? prev.customTrade
                            : "",
                        }))
                        setShowTradeModal(false)
                      }}
                    >
                      <View style={styles.modalItemInner}>
                        {othersItem && (
                          <Icon
                            name="create-outline"
                            size={16}
                            color="#4F7EDC"
                            style={{ marginRight: 6 }}
                          />
                        )}
                        <Text
                          style={[
                            styles.modalItemText,
                            isSelected  && styles.modalItemTextSelected,
                            othersItem  && styles.modalItemTextOthers,
                          ]}
                        >
                          {item.DesignationName}
                        </Text>
                      </View>
                      {isSelected && (
                        <Icon name="checkmark" size={20} color="#4F7EDC" />
                      )}
                    </TouchableOpacity>
                  )
                }}
              />
            ) : (
              <View style={{ padding: 20, alignItems: "center" }}>
                <Text style={{ color: "#666" }}>
                  No trades found for this category.
                </Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* ── Main Sites Modal ──────────────────────────────────────────────── */}
      <Modal
        visible={showMainSiteModal}
        animationType="slide"
        transparent={true}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Preferred Site</Text>
              <TouchableOpacity onPress={() => setShowMainSiteModal(false)}>
                <Icon name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {mainSiteOptions.length > 0 ? (
              <FlatList
                data={mainSiteOptions}
                keyExtractor={(item) =>
                  item.MainSitesId?.toString() || Math.random().toString()
                }
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.modalItem}
                    onPress={() => {
                      setFormData((prev) => ({
                        ...prev,
                        preferredSite:   item.MainSitesName,
                        preferredSiteId: item.MainSitesId,
                      }))
                      setShowMainSiteModal(false)
                    }}
                  >
                    <Text
                      style={[
                        styles.modalItemText,
                        formData.preferredSiteId === item.MainSitesId &&
                          styles.modalItemTextSelected,
                      ]}
                    >
                      {item.MainSitesName}
                    </Text>
                    {formData.preferredSiteId === item.MainSitesId && (
                      <Icon name="checkmark" size={20} color="#4F7EDC" />
                    )}
                  </TouchableOpacity>
                )}
              />
            ) : (
              <View style={{ padding: 20, alignItems: "center" }}>
                <Text style={{ color: "#666" }}>No sites available.</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

export default AddCandidateScreen

// ─────────────────────────────────────────────────────────────────────────────
// STYLES
// ─────────────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F5F8FC",
  },
  stickyHeader: {
    backgroundColor: "#F5F8FC",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    zIndex: 10,
  },
  headerTitleContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    padding: 5,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#000",
  },
  resetHeaderButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E74C3C",
    backgroundColor: "#FFF5F5",
    gap: 4,
  },
  resetHeaderText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#E74C3C",
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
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
  dobHint: {
    fontSize: 11,
    color: "#888",
    marginBottom: 6,
    fontStyle: "italic",
  },
  uploadedFileRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  fileInfo: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  thumbnail: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: "#f0f0f0",
  },
  pdfThumbnail: {
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#FFF5F5",
    borderWidth: 1,
    borderColor: "#FAB1A0",
  },
  fileName: {
    fontSize: 14,
    color: "#333",
    fontWeight: "500",
  },
  deleteButton: {
    padding: 8,
  },
  uploadBtn: {
    backgroundColor: "#4CB6C3",
    padding: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
  uploadBtnDisabled: {
    backgroundColor: "#A0CED1",
    opacity: 0.7,
  },
  uploadText: {
    color: "#fff",
    fontWeight: "600",
  },
  ocrWarningBox: {
    backgroundColor: "#FFF3CD",
    borderWidth: 1,
    borderColor: "#FFEEBA",
    padding: 12,
    borderRadius: 8,
    marginBottom: 15,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  ocrWarningText: {
    color: "#856404",
    fontSize: 13,
    marginLeft: 8,
    flex: 1,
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
    color: "#000",
    fontSize: 14,
  },
  dateInput: {
    paddingRight: 40,
  },
  inputError: {
    borderColor: "#FF4444",
    borderWidth: 1.5,
  },
  errorText: {
    color: "#FF4444",
    fontSize: 12,
    marginTop: 4,
  },
  dateFormatNote: {
    fontSize: 10,
    color: "#4F7EDC",
    marginTop: 3,
    marginLeft: 2,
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
  radioGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 5,
  },
  radioItem: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 20,
    marginBottom: 8,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#4F7EDC",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    backgroundColor: "#fff",
  },
  radioOuterSelected: {
    borderColor: "#4F7EDC",
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#4F7EDC",
  },
  radioLabel: {
    fontSize: 14,
    color: "#333",
  },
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
  // Others custom trade input
  othersLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  othersHint: {
    fontSize: 11,
    color: "#888",
    fontStyle: "italic",
    marginBottom: 6,
  },
  othersInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F0F5FF",
    borderWidth: 1.5,
    borderColor: "#4F7EDC",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
  othersInputIcon: {
    marginRight: 8,
  },
  othersInput: {
    flex: 1,
    fontSize: 14,
    color: "#000",
    paddingVertical: 10,
  },
  submitBtn: {
    backgroundColor: "#4F7EDC",
    padding: 14,
    borderRadius: 10,
    marginTop: 20,
    marginBottom: 20,
    alignItems: "center",
    justifyContent: "center",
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
    position: "absolute",
    right: 12,
    top: 14,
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
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F5F8FC",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalItemOthers: {
    backgroundColor: "#F0F5FF",
  },
  modalItemInner: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  modalItemText: {
    fontSize: 16,
    color: "#333",
  },
  modalItemTextSelected: {
    color: "#4F7EDC",
    fontWeight: "700",
  },
  modalItemTextOthers: {
    color: "#4F7EDC",
    fontStyle: "italic",
  },
})