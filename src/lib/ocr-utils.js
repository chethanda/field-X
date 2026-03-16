/**
 * Utility functions for Aadhaar OCR extraction using ML Kit
 * Supports: Physical card (front/back), e-Aadhaar PDF,
 *           small card, full-page, mAadhaar screenshot, bilingual (Hindi/English)
 */

const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh",
  "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
  "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "NCT of Delhi", "Odisha", "Puducherry", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh",
  "Uttarakhand", "West Bengal",
]

const HINDI_STATE_MAP = {
  "कर्नाटक": "Karnataka",       "महाराष्ट्र": "Maharashtra",
  "तमिल नाडु": "Tamil Nadu",    "तेलंगाना": "Telangana",
  "आंध्र प्रदेश": "Andhra Pradesh", "केरल": "Kerala",
  "गुजरात": "Gujarat",           "राजस्थान": "Rajasthan",
  "उत्तर प्रदेश": "Uttar Pradesh", "बिहार": "Bihar",
  "पश्चिम बंगाल": "West Bengal", "मध्य प्रदेश": "Madhya Pradesh",
  "दिल्ली": "Delhi",             "हरियाणा": "Haryana",
  "पंजाब": "Punjab",             "उत्तराखंड": "Uttarakhand",
  "झारखंड": "Jharkhand",        "छत्तीसगढ़": "Chhattisgarh",
  "असम": "Assam",                "ओडिशा": "Odisha",
  "हिमाचल प्रदेश": "Himachal Pradesh", "गोवा": "Goa",
  "त्रिपुरा": "Tripura",         "मेघालय": "Meghalaya",
  "मणिपुर": "Manipur",           "मिज़ोरम": "Mizoram",
  "नागालैंड": "Nagaland",        "सिक्किम": "Sikkim",
  "अरुणाचल प्रदेश": "Arunachal Pradesh",
}

const NAME_REJECT_PATTERNS = [
  /government\s+of\s+india/i,
  /unique\s+identification/i,
  /भारत\s+सरकार/,
  /aadhaar/i,
  /आधार/,
  /enrollment/i,
  /enrolment/i,
  /e-?aadhaar/i,
  /help\s*line/i,
  /www\./i,
  /\.gov\.in/i,
  /uidai/i,
  /\d{4,}/,
  /^(dob|date|year|yob|male|female|address|village|post|district|state|pin|mobile|phone|s\/o|d\/o|w\/o|c\/o)/i,
  /^\s*$/,
]

// ── OCR noise cleanup ─────────────────────────────────────────────────────────

const cleanText = (text = "") =>
  text
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[''`]/g, "'")
    .replace(/[""]/g, '"')
    .replace(/\r\n|\r/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim()

// ── Normalise every OCR result format ML Kit might return ─────────────────────

const normaliseOcrResult = (ocrResult) => {
  let fullText = ""
  let lines    = []

  if (typeof ocrResult === "string") {
    fullText = cleanText(ocrResult)
  } else if (ocrResult?.blocks) {
    // Sort blocks top-to-bottom for correct reading order on full-page scans
    const sorted = [...ocrResult.blocks].sort(
      (a, b) => (a.frame?.y ?? 0) - (b.frame?.y ?? 0)
    )
    fullText = cleanText(sorted.map((b) => b.text).join("\n"))
    lines    = sorted.flatMap((b) =>
      (b.lines ?? [])
        .sort((x, y) => (x.frame?.y ?? 0) - (y.frame?.y ?? 0))
        .map((l) => l.text)
    )
  } else if (ocrResult?.text) {
    fullText = cleanText(ocrResult.text)
  } else if (Array.isArray(ocrResult)) {
    fullText = cleanText(ocrResult.map((b) => b.text).join("\n"))
    lines    = ocrResult.flatMap((b) =>
      b.lines ? b.lines.map((l) => l.text) : [b.text]
    )
  } else {
    console.warn("[Aadhaar OCR] Unknown OCR result format")
    fullText = ""
    lines    = []
  }

  if (!lines.length) lines = fullText.split("\n")
  lines = lines.map((l) => cleanText(l)).filter((l) => l.length > 0)

  return { fullText, lines }
}

// ── Field extractors ──────────────────────────────────────────────────────────

/**
 * Aadhaar number — 12 digits only (no masked/asterisk support):
 *   1234 5678 9012  (standard spaced)
 *   1234-5678-9012  (hyphenated)
 *   123456789012    (continuous, PDF / full-page)
 */
const extractAadhaarNo = (fullText) => {
  const patterns = [
    /\b(\d{4})\s+(\d{4})\s+(\d{4})\b/,   // spaced
    /\b(\d{4})-(\d{4})-(\d{4})\b/,        // hyphenated
    /\b(\d{12})\b/,                         // continuous
  ]
  for (const re of patterns) {
    const m = fullText.match(re)
    if (!m) continue
    if (m[1] && m[2] && m[3]) return `${m[1]}${m[2]}${m[3]}`.replace(/\s/g, "")
    return m[1]
  }
  return ""
}

/**
 * VID (16-digit, back of physical card / e-Aadhaar)
 */
const extractVID = (fullText) => {
  const m = fullText.match(/\b(\d{4})\s+(\d{4})\s+(\d{4})\s+(\d{4})\b/)
  return m ? `${m[1]}${m[2]}${m[3]}${m[4]}` : ""
}

/**
 * DOB — all formats seen on Aadhaar cards:
 *   DD/MM/YYYY  DD-MM-YYYY  DD.MM.YYYY
 *   YYYY/MM/DD  YYYY-MM-DD
 *   Single digit day/month: 5/8/1990
 *   DOB: 15/08/1990  |  Year of Birth: 1990  |  जन्म तिथि: 15/08/1990
 */
const extractDOB = (fullText) => {
  const fullDateRe =
    /\b(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})\b|\b(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})\b/
  const fm = fullText.match(fullDateRe)
  if (fm) {
    if (fm[4]) {
      // YYYY-MM-DD → return as DD/MM/YYYY for normalizeToAPIDate in screen
      return `${fm[6].padStart(2, "0")}/${fm[5].padStart(2, "0")}/${fm[4]}`
    }
    return `${fm[1].padStart(2, "0")}/${fm[2].padStart(2, "0")}/${fm[3]}`
  }
  // Year of birth only (elderly / partial cards)
  const yobRe = /(?:year\s+of\s+birth|YOB|DOB|जन्म\s*तिथि)[:\s]+(\d{4})/i
  const ym    = fullText.match(yobRe)
  if (ym) return ym[1]
  return ""
}

/**
 * Gender — handles OCR fragmentation ("M a l e"), Hindi script, all-caps
 */
const extractGender = (fullText) => {
  const noSpace = fullText.replace(/\s+/g, "")
  if (/female/i.test(noSpace) || /महिला/.test(fullText) || /स्त्री/.test(fullText)) return "Female"
  if (/male/i.test(noSpace)   || /पुरुष/.test(fullText))                              return "Male"
  // Single letter on isolated line (rare small card format)
  const lines = fullText.split("\n")
  for (const line of lines) {
    const t = line.trim()
    if (t === "M" || t === "MALE")   return "Male"
    if (t === "F" || t === "FEMALE") return "Female"
  }
  return ""
}

/**
 * Mobile — 10 digits starting 6-9, excludes sub-strings of Aadhaar / VID
 */
const extractMobile = (fullText, aadhaarNo = "", vid = "") => {
  const re      = /\b([6-9]\d{9})\b/g
  const exclude = [aadhaarNo, vid].filter(Boolean)
  let m
  while ((m = re.exec(fullText)) !== null) {
    const num = m[1]
    if (exclude.some((e) => e.includes(num))) continue
    return num
  }
  return ""
}

/**
 * Pincode — 6-digit, last occurrence (address block is always at the bottom)
 */
const extractPincode = (fullText) => {
  const matches = [...fullText.matchAll(/\b([1-9]\d{5})\b/g)].map((m) => m[1])
  return matches.length ? matches[matches.length - 1] : ""
}

/**
 * State + District
 * Strategy order:
 *   1. Hindi state name map (bilingual cards)
 *   2. English state list — longest match first (avoids "Delhi" stealing "NCT of Delhi")
 *   3a. District on same line before state name
 *   3b. Scan up to 4 lines above state line
 */
const extractStateAndDistrict = (lines, fullText) => {
  let region   = ""
  let district = ""

  // Strategy 1 — Hindi
  for (const [hindi, english] of Object.entries(HINDI_STATE_MAP)) {
    if (fullText.includes(hindi)) {
      region = english
      break
    }
  }

  // Strategy 2 — English (longest name first)
  if (!region) {
    const sorted = [...INDIAN_STATES].sort((a, b) => b.length - a.length)
    for (const state of sorted) {
      if (new RegExp(`\\b${state}\\b`, "i").test(fullText)) {
        region = state
        break
      }
    }
  }

  if (!region) return { region, district }

  const stateRe      = new RegExp(`\\b${region}\\b`, "i")
  const stateLineIdx = lines.findIndex((l) => stateRe.test(l))
  if (stateLineIdx < 0) return { region, district }

  const isJunkLine = (s) =>
    !s || s.length < 3 || /^\d{5,}$/.test(s) || stateRe.test(s) ||
    NAME_REJECT_PATTERNS.some((r) => r.test(s))

  // Strategy 3a — same line before state name
  const beforeState = lines[stateLineIdx].split(stateRe)[0].trim()
  if (beforeState.length > 2) {
    const parts     = beforeState.replace(/[,\-–]/g, " ").trim().split(/\s+/)
    const candidate = parts[parts.length - 1]
    if (candidate.length > 2 && !/\d/.test(candidate)) {
      district = toTitleCase(candidate)
      return { region, district }
    }
  }

  // Strategy 3b — scan up to 4 lines above
  for (let i = stateLineIdx - 1; i >= Math.max(0, stateLineIdx - 4); i--) {
    const line = lines[i].trim()
    if (isJunkLine(line)) continue
    const parts     = line.replace(/[,\-–]/g, " ").trim().split(/\s+/)
    const candidate = parts[parts.length - 1]
    if (candidate.length > 2 && !/\d/.test(candidate)) {
      district = toTitleCase(candidate)
      break
    }
  }

  return { region, district }
}

/**
 * Name — multi-strategy cascade:
 *   1. Explicit label: "Name:", "TO", "नाम:"
 *   2. Lines before DOB (most common layout on physical cards)
 *   3. Early-card scan skipping UIDAI header lines
 *   4. Line before S/O, D/O, W/O, C/O relation marker
 */
const extractName = (lines) => {
  const isValid = (s) => {
    if (!s || s.length < 3 || s.length > 60) return false
    // Allow English letters, spaces, dots, hyphens AND Devanagari range
    if (!/^[\u0900-\u097F A-Za-z\s.'\-]+$/.test(s)) return false
    return !NAME_REJECT_PATTERNS.some((r) => r.test(s))
  }

  // Strategy 1 — explicit label
  const labelRe = /^(name|to|नाम)\s*[:\-]?\s*/i
  for (let i = 0; i < lines.length; i++) {
    const lm = lines[i].match(labelRe)
    if (lm) {
      const inline = lines[i].replace(labelRe, "").trim()
      if (isValid(inline))                  return toTitleCase(inline)
      if (isValid(lines[i + 1]?.trim()))    return toTitleCase(lines[i + 1].trim())
    }
  }

  // Strategy 2 — lines before DOB
  const dobRe  = /\b\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4}\b/
  const dobIdx = lines.findIndex((l) => dobRe.test(l))
  if (dobIdx > 0) {
    for (let i = dobIdx - 1; i >= Math.max(0, dobIdx - 3); i--) {
      if (isValid(lines[i].trim())) return toTitleCase(lines[i].trim())
    }
  }

  // Strategy 3 — early lines scan
  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    if (isValid(lines[i].trim())) return toTitleCase(lines[i].trim())
  }

  // Strategy 4 — line before relation marker
  const relationRe = /\b(s\/o|d\/o|w\/o|c\/o)\b/i
  for (let i = 0; i < lines.length; i++) {
    if (relationRe.test(lines[i])) {
      if (i > 0 && isValid(lines[i - 1].trim()))
        return toTitleCase(lines[i - 1].trim())
    }
  }

  return ""
}

// ── Helper ────────────────────────────────────────────────────────────────────

const toTitleCase = (str = "") =>
  str
    .toLowerCase()
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .trim()

// ── MAIN EXPORT — same signature as original, drop-in replacement ─────────────

/**
 * Extracts Aadhaar card details from ML Kit OCR result.
 * Called from AddCandidateScreen via: import { extractAadhaarDetails } from "../lib/ocr-utils"
 *
 * @param {string|Object|Array} ocrResult  — from TextRecognition.recognize()
 * @returns {{ aadhaarNo, name, mobile, dob, gender, district, region, pincode }}
 */
export const extractAadhaarDetails = (ocrResult) => {
  const { fullText, lines } = normaliseOcrResult(ocrResult)

  const aadhaarNo = extractAadhaarNo(fullText)
  const vid       = extractVID(fullText)       // used internally to filter mobile
  const dob       = extractDOB(fullText)
  const gender    = extractGender(fullText)
  const mobile    = extractMobile(fullText, aadhaarNo, vid)
  const pincode   = extractPincode(fullText)
  const name      = extractName(lines)
  const { region, district } = extractStateAndDistrict(lines, fullText)

  // Return exactly the same shape AddCandidateScreen expects
  const result = {
    aadhaarNo,
    name,
    mobile,
    dob,
    gender,
    district,
    region,
    pincode,
  }

  console.log("[Aadhaar OCR] Extracted:", result)
  return result
}

// ── Validators — same exports as original ────────────────────────────────────

/** Only accepts clean 12 digits — no masked/asterisk */
export const validateAadhaarNumber = (aadhaarNo) =>
  /^\d{12}$/.test(aadhaarNo)

export const validatePhoneNumber = (phone) =>
  /^[6-9]\d{9}$/.test(phone)

export const validatePincode = (pincode) =>
  /^[1-9]\d{5}$/.test(pincode)

export const validateDOB = (dob) =>
  /^\d{2}\/\d{2}\/\d{4}$/.test(dob) || /^\d{4}$/.test(dob)

/** Per-field errors object — empty means all valid */
export const validateAadhaarData = (data) => {
  const errors = {}
  if (!validateAadhaarNumber(data.aadhaarNo))
    errors.aadhaarNo = "Invalid Aadhaar number"
  if (data.mobile  && !validatePhoneNumber(data.mobile))
    errors.mobile    = "Invalid mobile number"
  if (data.pincode && !validatePincode(data.pincode))
    errors.pincode   = "Invalid pincode"
  if (data.dob     && !validateDOB(data.dob))
    errors.dob       = "Invalid date of birth"
  return errors
}

// ── Formatters — same exports as original ────────────────────────────────────

/** XXXX XXXX XXXX */
export const formatAadhaarNumber = (aadhaarNo) => {
  if (!aadhaarNo) return ""
  const c = aadhaarNo.replace(/\s/g, "")
  return c.length === 12
    ? `${c.slice(0, 4)} ${c.slice(4, 8)} ${c.slice(8, 12)}`
    : aadhaarNo
}

/** XXXX XXXX 9012 — for display privacy */
export const maskAadhaarNumber = (aadhaarNo) => {
  if (!aadhaarNo) return ""
  const c = aadhaarNo.replace(/\s/g, "")
  return c.length === 12 ? `XXXX XXXX ${c.slice(8, 12)}` : aadhaarNo
}