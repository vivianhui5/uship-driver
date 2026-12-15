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
    
    const storage = getStorage(app);
    
    // Create a unique filename - the path structure /delivery-photos/{orderId}/ provides security
    const timestamp = Date.now();
    const filename = `delivery-photos/${orderId}/${timestamp}.jpg`;
    const photoRef = ref(storage, filename);

    // Convert base64 to blob
    const base64Response = await fetch(`data:image/jpeg;base64,${photoData.base64}`);
    const blob = await base64Response.blob();

    // Upload the blob - simplified metadata since path structure provides security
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

    // Get the download URL
    const downloadURL = await getDownloadURL(uploadResult.ref);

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
    console.error('Error uploading photo:', error);
    console.error('Error code:', error.code);
    console.error('Error message:', error.message);
    console.error('Error details:', error);
    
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

