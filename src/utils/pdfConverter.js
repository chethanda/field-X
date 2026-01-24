/**
 * PDF to Image Conversion Utility for React Native (Android Only)
 * Converts PDF files to images for OCR processing
 * 
 * This uses Android's built-in PdfRenderer API via native module
 */

import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';

// Get native PDF converter module
const PDFConverterModule = NativeModules.PDFConverter;
const PDFConverter = NativeModules.PDFConverter; // Declare PDFConverter variable

/**
 * Copy content:// URI to cache directory
 * Required because content:// URIs from Google Drive/Docs storage can't be accessed directly
 * @param {string} contentUri - content:// URI
 * @returns {Promise<string>} - Path to cached file
 */
const copyContentUriToCache = async (contentUri) => {
  try {
    console.log('[v0] Copying content:// URI to cache');
    
    const cacheDir = RNFS.CachesDirectoryPath;
    const fileName = `pdf_${Date.now()}.pdf`;
    const targetPath = `${cacheDir}/${fileName}`;

    // Read content:// URI as base64
    const base64Data = await RNFS.readFile(contentUri, 'base64');
    
    // Write to cache directory
    await RNFS.writeFile(targetPath, base64Data, 'base64');
    
    console.log('[v0] File copied to cache:', targetPath);
    return targetPath;
  } catch (error) {
    console.error('[v0] Error copying content URI:', error.message);
    throw new Error('Could not access PDF file. Ensure read permissions are granted.');
  }
};

/**
 * Convert a single PDF page to an image
 * @param {string} pdfUri - URI of the PDF file (can be file://, absolute path, or content://)
 * @param {number} pageNumber - Page number to convert (1-indexed)
 * @returns {Promise<string>} - URI of the converted image
 */
export const convertPdfPageToImage = async (pdfUri, pageNumber = 1) => {
  try {
    if (Platform.OS !== 'android') {
      console.warn('[v0] PDF conversion is Android-only');
      return null;
    }

    if (!PDFConverterModule) {
      console.error('[v0] PDFConverter native module not available');
      throw new Error('PDF converter native module not installed. Ensure PDFConverterModule.kt is linked.');
    }

    console.log('[v0] Converting PDF page', pageNumber, 'from URI type:', pdfUri.substring(0, 20));

    // Handle different URI types
    let cleanPath = pdfUri;

    // Handle content:// URIs (from Google Drive, Google Docs, etc.)
    if (cleanPath.startsWith('content://')) {
      console.log('[v0] Detected content:// URI, copying to cache first');
      cleanPath = await copyContentUriToCache(cleanPath);
    }

    // Handle file:// URIs
    if (cleanPath.startsWith('file://')) {
      cleanPath = cleanPath.substring(7);
    }

    // Verify file exists
    const exists = await RNFS.exists(cleanPath);
    if (!exists) {
      throw new Error(`PDF file not found at: ${cleanPath}`);
    }

    // Generate output path in cache directory
    const cacheDir = RNFS.CachesDirectoryPath;
    const outputPath = `${cacheDir}/pdf_page_${pageNumber}_${Date.now()}.jpg`;

    console.log('[v0] Converting to JPEG at:', outputPath);

    // Call native module with quality parameter
    const result = await PDFConverterModule.convertPdfPageToImage(
      cleanPath,
      pageNumber,
      outputPath,
      85 // JPEG quality 0-100
    );

    if (result && result.success) {
      console.log('[v0] PDF page converted successfully');
      // Return proper file:// URI for TextRecognition
      const imagePath = result.imagePath || outputPath;
      const fileUri = imagePath.startsWith('file://') ? imagePath : `file://${imagePath}`;
      return fileUri;
    } else {
      throw new Error(result?.error || 'PDF conversion failed during native processing');
    }
  } catch (error) {
    console.error('[v0] PDF conversion error:', error.message);
    throw error;
  }
};

/**
 * Extract all pages from PDF as images
 * Handles content://, file://, and absolute paths
 * @param {string} pdfUri - URI of the PDF file
 * @returns {Promise<Array<string>>} - Array of image paths
 */
export const extractAllPdfPages = async (pdfUri) => {
  try {
    if (Platform.OS !== 'android') {
      console.warn('[v0] PDF extraction is Android-only');
      return [];
    }

    if (!PDFConverterModule) {
      throw new Error('PDF converter native module not installed');
    }

    console.log('[v0] Extracting PDF pages from URI');

    // Handle content:// URIs (from Google Drive, Google Docs, etc.)
    let workingUri = pdfUri;
    if (workingUri.startsWith('content://')) {
      console.log('[v0] Detected content:// URI, copying to cache for processing');
      workingUri = await copyContentUriToCache(workingUri);
    }

    // Get page count
    const pageCount = await getPdfPageCount(workingUri);
    console.log('[v0] PDF has', pageCount, 'pages');

    if (pageCount <= 0) {
      throw new Error('PDF has 0 pages');
    }

    // Convert all pages
    const imageUris = [];
    for (let i = 1; i <= pageCount; i++) {
      try {
        console.log('[v0] Converting page', i, 'of', pageCount);
        const imagePath = await convertPdfPageToImage(workingUri, i);
        if (imagePath) {
          imageUris.push(imagePath);
        }
      } catch (pageError) {
        console.warn('[v0] Failed to convert page', i, ':', pageError.message);
        // Continue with next page instead of failing
      }
    }

    if (imageUris.length === 0) {
      throw new Error('No pages were converted successfully');
    }

    console.log('[v0] Successfully converted', imageUris.length, 'pages');
    return imageUris;
  } catch (error) {
    console.error('[v0] PDF extraction error:', error.message);
    throw error;
  }
};

/**
 * Get number of pages in PDF
 * Handles content://, file://, and absolute paths
 * @param {string} pdfUri - URI of the PDF file
 * @returns {Promise<number>} - Page count
 */
export const getPdfPageCount = async (pdfUri) => {
  try {
    if (!PDFConverter) {
      console.warn('[v0] Cannot get page count - native module unavailable');
      return 1;
    }

    // Handle content:// URIs
    let cleanPath = pdfUri;
    if (cleanPath.startsWith('content://')) {
      console.log('[v0] Copying content:// URI to get page count');
      cleanPath = await copyContentUriToCache(cleanPath);
    }

    // Remove file:// prefix
    if (cleanPath.startsWith('file://')) {
      cleanPath = cleanPath.substring(7);
    }

    // Call native module
    const count = await PDFConverter.getPageCount(cleanPath);
    console.log('[v0] PDF page count:', count);
    return count || 1;
  } catch (error) {
    console.warn('[v0] Error getting page count:', error.message);
    return 1; // Default to 1 page if unable to determine
  }
};

/**
 * Check if native module is available
 */
export const isPdfConverterAvailable = () => {
  return Platform.OS === 'android' && !!PDFConverter;
};
