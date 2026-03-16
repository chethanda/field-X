import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Constants
const IMAGE_DIRECTORY = `${RNFS.DocumentDirectoryPath}/profile_images`;
const IMAGE_PATH_KEY = 'profile_image_path';

// Ensure the profile images directory exists
export const ensureImageDirectory = async () => {
  try {
    console.log('Checking if image directory exists:', IMAGE_DIRECTORY);
    const exists = await RNFS.exists(IMAGE_DIRECTORY);
    if (!exists) {
      console.log('Creating image directory...');
      await RNFS.mkdir(IMAGE_DIRECTORY);
      console.log('Profile images directory created successfully');
    }
    return true;
  } catch (error) {
    console.error('Error creating image directory:', error);
    return false;
  }
};

// Clean base64 string (remove data:image/jpeg;base64, prefix if present)
export const cleanBase64 = (base64String) => {
  if (!base64String) return null;
  
  const matches = base64String.match(/^data:image\/(png|jpeg|jpg|gif|webp);base64,(.+)$/i);
  
  if (matches && matches.length === 3) {
    console.log('Found data:image prefix, extracting clean base64');
    return matches[2];
  }
  
  console.log('No prefix found, using original string');
  return base64String;
};

// Generate a unique filename for the user
export const getImageFileName = (userId) => {
  const timestamp = Date.now();
  const fileName = `profile_${userId}_${timestamp}.jpg`;
  console.log('Generated filename:', fileName);
  return fileName;
};

// Clean image path to remove any double dots
const cleanImagePath = (path) => {
  if (!path) return null;
  // Replace ALL occurrences of "..jpg" with ".jpg" using global regex
  let cleanedPath = path.replace(/\.\.jpg/g, '.jpg');
  // Also fix any double slashes
  cleanedPath = cleanedPath.replace(/\/+/g, '/');
  return cleanedPath;
};

// Delete any existing profile image before saving new one
const deleteExistingProfileImage = async () => {
  try {
    const existingPath = await AsyncStorage.getItem(IMAGE_PATH_KEY);
    if (existingPath) {
      console.log('Found existing profile image to delete:', existingPath);
      const exists = await RNFS.exists(existingPath);
      if (exists) {
        await RNFS.unlink(existingPath);
        console.log('Deleted existing profile image:', existingPath);
      } else {
        console.log('Existing profile image file does not exist');
      }
    }
  } catch (error) {
    console.error('Error deleting existing profile image:', error);
  }
};

// Save base64 image to file system
export const saveProfileImage = async (userId, base64Image) => {
  try {
    console.log('=== Starting saveProfileImage ===');
    console.log('UserId:', userId);
    console.log('Base64 image length:', base64Image ? base64Image.length : 0);
    
    if (!base64Image) {
      console.log('No image to save');
      return null;
    }

    // Ensure directory exists
    await ensureImageDirectory();

    // Delete any existing profile image first (cleanup)
    await deleteExistingProfileImage();

    // Clean the base64 string
    const cleanImage = cleanBase64(base64Image);
    
    if (!cleanImage) {
      console.log('Failed to clean base64 image');
      return null;
    }
    
    console.log('Cleaned base64 length:', cleanImage.length);
    
    // Generate filename and full path - STORE THIS EXACT PATH
    const fileName = getImageFileName(userId);
    let filePath = `${IMAGE_DIRECTORY}/${fileName}`;
    
    // Clean the path to remove any potential double dots or slashes
    filePath = cleanImagePath(filePath);
    
    console.log('Final file path to save:', filePath);

    // Write the file
    console.log('Writing file to disk...');
    await RNFS.writeFile(filePath, cleanImage, 'base64');
    console.log('Profile image saved successfully to:', filePath);

    // Verify file was written
    const fileExists = await RNFS.exists(filePath);
    console.log('File exists after write:', fileExists);
    
    if (fileExists) {
      const fileStats = await RNFS.stat(filePath);
      console.log('File size:', fileStats.size, 'bytes');
      console.log('File modified time:', fileStats.mtime);
    }

    // Store the EXACT file path in AsyncStorage
    await AsyncStorage.setItem(IMAGE_PATH_KEY, filePath);
    console.log('File path stored in AsyncStorage with key:', IMAGE_PATH_KEY);
    console.log('=== saveProfileImage completed successfully ===');

    return filePath;
  } catch (error) {
    console.error('=== Error in saveProfileImage ===');
    console.error('Error details:', error);
    return null;
  }
};

// Get profile image path from storage
export const getProfileImagePath = async () => {
  try {
    console.log('=== Getting profile image path ===');
    let path = await AsyncStorage.getItem(IMAGE_PATH_KEY);
    console.log('Raw path from AsyncStorage:', path);
    
    if (path) {
      // Clean up any double dots in the path
      const cleanedPath = cleanImagePath(path);
      console.log('Cleaned path:', cleanedPath);
      
      // Verify the file still exists
      console.log('Checking if file exists at:', cleanedPath);
      const exists = await RNFS.exists(cleanedPath);
      console.log('File exists:', exists);
      
      if (!exists) {
        console.log('Profile image file no longer exists, removing from storage');
        await AsyncStorage.removeItem(IMAGE_PATH_KEY);
        return null;
      }
      
      // Get file stats for debugging
      try {
        const stats = await RNFS.stat(cleanedPath);
        console.log('File stats:', {
          size: stats.size,
          mtime: stats.mtime,
          ctime: stats.ctime
        });
      } catch (statsError) {
        console.log('Could not get file stats:', statsError);
      }
      
      console.log('Returning cleaned path:', cleanedPath);
      return cleanedPath;
    }
    
    console.log('No image path found in storage');
    return null;
  } catch (error) {
    console.error('Error getting profile image path:', error);
    return null;
  }
};

// Delete profile image (for logout)
export const deleteProfileImage = async () => {
  try {
    console.log('=== Deleting profile image ===');
    const imagePath = await AsyncStorage.getItem(IMAGE_PATH_KEY);
    console.log('Image path to delete:', imagePath);
    
    if (imagePath) {
      // Clean the path first
      const cleanedPath = cleanImagePath(imagePath);
      console.log('Cleaned path to delete:', cleanedPath);
      
      const exists = await RNFS.exists(cleanedPath);
      console.log('File exists before delete:', exists);
      
      if (exists) {
        await RNFS.unlink(cleanedPath);
        console.log('Profile image deleted successfully:', cleanedPath);
      } else {
        console.log('File does not exist, skipping delete');
      }
      
      await AsyncStorage.removeItem(IMAGE_PATH_KEY);
      console.log('Image path removed from AsyncStorage');
    } else {
      console.log('No image path found in storage to delete');
    }
    
    console.log('=== Delete completed ===');
    return true;
  } catch (error) {
    console.error('Error deleting profile image:', error);
    return false;
  }
};

// List all files in the image directory (for debugging)
export const listImageDirectory = async () => {
  try {
    console.log('=== Listing image directory ===');
    const dirExists = await RNFS.exists(IMAGE_DIRECTORY);
    if (!dirExists) {
      console.log('Image directory does not exist:', IMAGE_DIRECTORY);
      return [];
    }
    
    const files = await RNFS.readDir(IMAGE_DIRECTORY);
    console.log(`Found ${files.length} files in image directory:`);
    files.forEach(file => {
      console.log(` - ${file.name} (${file.size} bytes) - Modified: ${file.mtime}`);
    });
    return files;
  } catch (error) {
    console.error('Error listing image directory:', error);
    return [];
  }
};

// Clear all profile images (for complete cleanup)
export const clearAllProfileImages = async () => {
  try {
    console.log('=== Clearing all profile images ===');
    const dirExists = await RNFS.exists(IMAGE_DIRECTORY);
    if (dirExists) {
      const files = await RNFS.readDir(IMAGE_DIRECTORY);
      console.log(`Found ${files.length} files to delete`);
      
      for (const file of files) {
        await RNFS.unlink(file.path);
        console.log('Deleted:', file.name);
      }
      
      // Also clear the stored path
      await AsyncStorage.removeItem(IMAGE_PATH_KEY);
      console.log('All profile images cleared successfully');
    } else {
      console.log('Image directory does not exist');
    }
    return true;
  } catch (error) {
    console.error('Error clearing all profile images:', error);
    return false;
  }
};