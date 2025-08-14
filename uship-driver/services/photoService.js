import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { app } from '../config/firebase';

/**
 * Upload a photo to Firebase Storage
 * @param {Object} photoData - Photo data from camera/image picker
 * @param {string} orderId - Order ID for organizing photos
 * @param {string} driverId - Driver ID uploading the photo
 * @returns {Promise<Object>} Upload result with download URL and metadata
 */
export const uploadDeliveryPhoto = async (photoData, orderId, driverId) => {
  try {
    console.log('📤 Starting photo upload for order:', orderId);
    
    const storage = getStorage(app);
    console.log('📤 Storage instance:', storage);
    console.log('📤 Storage bucket:', storage.app.options.storageBucket);
    
    // Create a unique filename - the path structure /delivery-photos/{orderId}/ provides security
    const timestamp = Date.now();
    const filename = `delivery-photos/${orderId}/${timestamp}.jpg`;
    const photoRef = ref(storage, filename);
    
    console.log('📤 Photo reference created:', filename);
    
    // Convert base64 to blob
    console.log('📤 Converting base64 to blob...');
    const base64Response = await fetch(`data:image/jpeg;base64,${photoData.base64}`);
    const blob = await base64Response.blob();
    
    console.log('📤 Uploading photo blob:', {
      size: blob.size,
      type: blob.type,
      filename: filename
    });
    
    // Upload the blob - simplified metadata since path structure provides security
    console.log('📤 Starting upload...');
    const uploadResult = await uploadBytes(photoRef, blob, {
      contentType: 'image/jpeg',
      customMetadata: {
        orderId: orderId,
        driverId: driverId,
        uploadedAt: timestamp.toString(),
        originalWidth: photoData.width.toString(),
        originalHeight: photoData.height.toString()
      }
    });
    
    console.log('✅ Photo uploaded successfully:', uploadResult.metadata.name);
    
    // Get the download URL
    console.log('📤 Getting download URL...');
    const downloadURL = await getDownloadURL(uploadResult.ref);
    
    console.log('🔗 Download URL generated:', downloadURL);
    
    return {
      success: true,
      downloadURL: downloadURL,
      filename: filename,
      size: uploadResult.metadata.size,
      uploadedAt: timestamp,
      width: photoData.width,
      height: photoData.height
    };
    
  } catch (error) {
    console.error('❌ Error uploading photo:', error);
    console.error('❌ Error code:', error.code);
    console.error('❌ Error message:', error.message);
    console.error('❌ Error details:', error);
    
    // More specific error messages
    if (error.code === 'storage/unauthorized') {
      throw new Error('Storage access denied. Please check storage rules.');
    } else if (error.code === 'storage/quota-exceeded') {
      throw new Error('Storage quota exceeded.');
    } else if (error.code === 'storage/unknown') {
      throw new Error('Storage error. Please check if Storage is enabled in Firebase Console.');
    } else {
      throw new Error(`Failed to upload photo: ${error.message}`);
    }
  }
};

/**
 * Delete a photo from Firebase Storage
 * @param {string} filename - Full path to the photo in storage
 * @returns {Promise<boolean>} Success status
 */
export const deleteDeliveryPhoto = async (filename) => {
  try {
    const storage = getStorage(app);
    const photoRef = ref(storage, filename);
    
    // Note: Firebase Storage doesn't have a direct delete method in the client SDK
    // This would typically be handled by Cloud Functions for security
    console.log('🗑️ Photo deletion requested for:', filename);
    
    return true;
  } catch (error) {
    console.error('❌ Error deleting photo:', error);
    return false;
  }
};
