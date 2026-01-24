/**
 * Utility functions for Aadhaar OCR extraction using ML Kit
 */

const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "NCT of Delhi",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
]

/**
 * Extracts Aadhaar card details from ML Kit OCR result
 * @param {Object} ocrResult - Result from TextRecognition.recognize()
 * @returns {Object} Extracted data
 */
export const extractAadhaarDetails = (ocrResult) => {
  let fullText = ""
  let lines = []

  if (typeof ocrResult === "string") {
    // Raw text string
    fullText = ocrResult
    lines = fullText.split("\n").filter((line) => line.trim().length > 0)
  } else if (ocrResult && ocrResult.blocks) {
    // ML Kit blocks array
    fullText = ocrResult.blocks.map((b) => b.text).join("\n")
    lines = ocrResult.blocks.flatMap((b) => b.lines.map((l) => l.text))
  } else if (ocrResult && ocrResult.text) {
    // ML Kit result with text property
    fullText = ocrResult.text
    lines = fullText.split("\n").filter((line) => line.trim().length > 0)
  } else if (Array.isArray(ocrResult)) {
    // Array of blocks
    fullText = ocrResult.map((b) => b.text).join("\n")
    lines = ocrResult.flatMap((b) => (b.lines ? b.lines.map((l) => l.text) : [b.text]))
  } else {
    console.warn("Invalid OCR result format:", ocrResult)
    fullText = ""
    lines = []
  }

  const data = {
    aadhaarNo: "",
    name: "",
    mobile: "",
    dob: "",
    gender: "",
    district: "",
    region: "", // state
    pincode: "",
  }

  const aadhaarRegex = /\b\d{4}\s*\d{4}\s*\d{4}\b|\b\d{12}\b/g
  const aadhaarMatches = fullText.match(aadhaarRegex)
  if (aadhaarMatches && aadhaarMatches.length > 0) {
    // Take the first match and clean it
    data.aadhaarNo = aadhaarMatches[0].replace(/\s/g, "")
  }

  const phoneRegex = /\b[6-9]\d{9}\b/g
  const phoneMatches = fullText.match(phoneRegex)
  if (phoneMatches && phoneMatches.length > 0) {
    // Filter out Aadhaar numbers that might match this pattern
    const validPhone = phoneMatches.find((phone) => phone !== data.aadhaarNo.slice(0, 10))
    if (validPhone) {
      data.mobile = validPhone
    }
  }

  const dobRegex = /\b(\d{2})[/-](\d{2})[/-](\d{4})\b/
  const dobMatch = fullText.match(dobRegex)
  if (dobMatch) {
    data.dob = dobMatch[0].replace(/-/g, "/")
  }

  const genderRegex = /\b(Male|Female|MALE|FEMALE|M\s*a\s*l\s*e|F\s*e\s*m\s*a\s*l\s*e)\b/i
  const genderMatch = fullText.match(genderRegex)
  if (genderMatch) {
    const gender = genderMatch[0].replace(/\s/g, "").toLowerCase()
    data.gender = gender.includes("male") && !gender.includes("female") ? "Male" : "Female"
  }

  const pincodeRegex = /\b[1-9]\d{5}\b/g
  const pincodeMatches = fullText.match(pincodeRegex)
  if (pincodeMatches && pincodeMatches.length > 0) {
    // Take the last match as pincode is usually at the end of address
    data.pincode = pincodeMatches[pincodeMatches.length - 1]
  }

  for (const state of INDIAN_STATES) {
    const stateRegex = new RegExp(state, "i")
    if (stateRegex.test(fullText)) {
      data.region = state

      const stateIndex = lines.findIndex((line) => stateRegex.test(line))
      if (stateIndex >= 0) {
        // Try to extract district from the same line or previous line
        const stateLine = lines[stateIndex]
        const beforeState = stateLine.split(state)[0].trim()

        // If there's text before state on same line, it might be district
        if (beforeState.length > 2) {
          const districtParts = beforeState.split(",")
          if (districtParts.length > 0) {
            data.district = districtParts[districtParts.length - 1].trim()
          }
        } else if (stateIndex > 0) {
          // Check previous line for district
          const prevLine = lines[stateIndex - 1].trim()
          if (prevLine && prevLine.length > 2 && !prevLine.match(/\d{6}/)) {
            const districtParts = prevLine.split(",")
            data.district = districtParts[districtParts.length - 1].trim()
          }
        }
      }
      break
    }
  }

  // Look for name above DOB or after common label patterns
  const dobIndex = lines.findIndex((line) => dobRegex.test(line))
  if (dobIndex > 0) {
    // Name is usually 1-2 lines above DOB
    const potentialName = lines[dobIndex - 1].trim()
    // Validate it's not a label or other data
    if (
      potentialName &&
      potentialName.length > 2 &&
      !potentialName.match(/\d{4}/) &&
      !potentialName.toLowerCase().includes("government") &&
      !potentialName.toLowerCase().includes("india")
    ) {
      data.name = potentialName
    }
  }

  // Fallback: Look for name after common patterns
  if (!data.name) {
    const namePatterns = ["Name", "NAME", "To", "TO"]
    for (const pattern of namePatterns) {
      const patternIndex = lines.findIndex((line) => line.trim() === pattern)
      if (patternIndex !== -1 && lines[patternIndex + 1]) {
        const potentialName = lines[patternIndex + 1].trim()
        if (potentialName && potentialName.length > 2 && !potentialName.match(/\d{4}/)) {
          data.name = potentialName
          break
        }
      }
    }
  }

  console.log("[v0] OCR Extraction Results:", data)
  return data
}

/**
 * Validates extracted Aadhaar number
 * @param {string} aadhaarNo - Aadhaar number to validate
 * @returns {boolean} True if valid
 */
export const validateAadhaarNumber = (aadhaarNo) => {
  return /^\d{12}$/.test(aadhaarNo)
}

/**
 * Validates extracted phone number
 * @param {string} phone - Phone number to validate
 * @returns {boolean} True if valid
 */
export const validatePhoneNumber = (phone) => {
  return /^[6-9]\d{9}$/.test(phone)
}

/**
 * Validates extracted pincode
 * @param {string} pincode - Pincode to validate
 * @returns {boolean} True if valid
 */
export const validatePincode = (pincode) => {
  return /^[1-9]\d{5}$/.test(pincode)
}

/**
 * Formats Aadhaar number with spaces (XXXX XXXX XXXX)
 * @param {string} aadhaarNo - Aadhaar number
 * @returns {string} Formatted Aadhaar number
 */
export const formatAadhaarNumber = (aadhaarNo) => {
  if (!aadhaarNo) return ""
  const cleaned = aadhaarNo.replace(/\s/g, "")
  if (cleaned.length === 12) {
    return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 8)} ${cleaned.slice(8, 12)}`
  }
  return aadhaarNo
}
