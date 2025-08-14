import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  SafeAreaView,
  Platform,
  Modal,
  Image
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';

export default function DeliveryPhotoCamera({ visible, onPhotoTaken, onCancel, orderInfo }) {
  const [hasPermission, setHasPermission] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);

  useEffect(() => {
    if (visible) {
      requestCameraPermission();
      setPhotoPreview(null); // Reset photo preview when modal opens
    }
  }, [visible]);

  const requestCameraPermission = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
      
      if (status !== 'granted') {
        Alert.alert(
          'Camera Permission Required',
          'Please enable camera access to take delivery photos.',
          [
            { text: 'Cancel', style: 'cancel', onPress: onCancel },
            { text: 'Settings', onPress: () => {} }
          ]
        );
      }
    } catch (error) {
      console.error('Error requesting camera permission:', error);
      setHasPermission(false);
    }
  };

  const takePicture = async () => {
    try {
      setIsLoading(true);
      
      // Try camera first, fallback to photo library
      let result;
      try {
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [4, 3],
          quality: 0.8,
          base64: true,
          exif: false
        });
      } catch (cameraError) {
        console.log('Camera not available, trying photo library:', cameraError.message);
        // Fallback to photo library
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [4, 3],
          quality: 0.8,
          base64: true,
          exif: false
        });
      }

      setIsLoading(false);
      
      if (!result.canceled && result.assets && result.assets[0]) {
        const photo = result.assets[0];
        setPhotoPreview(photo);
      }
      
    } catch (error) {
      setIsLoading(false);
      console.error('Error taking picture:', error);
      Alert.alert('Error', 'Failed to take picture. Please try again.');
    }
  };

  const selectFromLibrary = async () => {
    try {
      setIsLoading(true);
      
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
        base64: true,
        exif: false
      });

      setIsLoading(false);
      
      if (!result.canceled && result.assets && result.assets[0]) {
        const photo = result.assets[0];
        setPhotoPreview(photo);
      }
      
    } catch (error) {
      setIsLoading(false);
      console.error('Error selecting photo:', error);
      Alert.alert('Error', 'Failed to select photo. Please try again.');
    }
  };

  const submitPhoto = () => {
    if (photoPreview) {
      onPhotoTaken({
        uri: photoPreview.uri,
        base64: photoPreview.base64,
        width: photoPreview.width,
        height: photoPreview.height
      });
    }
  };

  const retakePhoto = () => {
    setPhotoPreview(null);
  };

  if (!visible) return null;

  if (hasPermission === null) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.permissionContainer}>
          <ActivityIndicator size="large" color="#434fa8" />
          <Text style={styles.permissionText}>Requesting camera permission...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (hasPermission === false) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.permissionContainer}>
          <Ionicons name="camera-off" size={64} color="#ef4444" />
          <Text style={styles.permissionText}>Camera access denied</Text>
          <TouchableOpacity style={styles.retryButton} onPress={requestCameraPermission}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onCancel}
    >
      <SafeAreaView style={styles.container}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity style={styles.closeButton} onPress={onCancel}>
              <Ionicons name="close" size={24} color="#6b7280" />
            </TouchableOpacity>
            
            <View style={styles.orderInfo}>
              <Text style={styles.orderInfoText}>
                📦 Delivery Photo Required
              </Text>
              <Text style={styles.orderInfoSubtext}>
                Order #{orderInfo?.id?.slice(-6) || 'N/A'} • {orderInfo?.destinationAddress || 'Destination'}
              </Text>
            </View>
          </View>

          {/* Photo Preview or Camera Icon */}
          {photoPreview ? (
            <View style={styles.photoPreviewContainer}>
              <Image 
                source={{ uri: photoPreview.uri }} 
                style={styles.photoPreview}
                resizeMode="cover"
              />
              <View style={styles.photoPreviewOverlay}>
                <Text style={styles.photoPreviewText}>Photo Selected</Text>
                <TouchableOpacity style={styles.retakeButton} onPress={retakePhoto}>
                  <Ionicons name="refresh" size={16} color="white" />
                  <Text style={styles.retakeButtonText}>Retake</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.cameraIconContainer}>
              <View style={styles.cameraIcon}>
                <Ionicons name="camera" size={64} color="#d1d5db" />
              </View>
              <Text style={styles.cameraIconText}>No photo selected</Text>
              <Text style={styles.cameraIconSubtext}>Take or choose a photo to complete delivery</Text>
            </View>
          )}

          {/* Action Buttons - Side by Side */}
          <View style={styles.actionButtons}>
            <TouchableOpacity 
              style={[styles.actionButton, styles.primaryButton, isLoading && styles.buttonDisabled]} 
              onPress={takePicture}
              disabled={isLoading}
            >
              <Ionicons name="camera" size={20} color="white" />
              <Text style={styles.primaryButtonText}>Take Photo</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[styles.actionButton, styles.secondaryButton, isLoading && styles.buttonDisabled]} 
              onPress={selectFromLibrary}
              disabled={isLoading}
            >
              <Ionicons name="images" size={20} color="#434fa8" />
              <Text style={styles.secondaryButtonText}>Choose Photo</Text>
            </TouchableOpacity>
          </View>

          {/* Submit Button - Only show when photo is selected */}
          {photoPreview && (
            <TouchableOpacity 
              style={[styles.submitButton, isLoading && styles.buttonDisabled]} 
              onPress={submitPhoto}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color="white" size="small" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={20} color="white" />
                  <Text style={styles.submitButtonText}>Complete Delivery</Text>
                </>
              )}
            </TouchableOpacity>
          )}

          {/* Instructions */}
          <View style={styles.instructions}>
            <Text style={styles.instructionsText}>
              📸 Photo proof is required to complete delivery
            </Text>
            <Text style={styles.instructionsSubtext}>
              This photo will be sent to the customer as proof of delivery
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: 'white',
    borderRadius: 20,
    width: '90%',
    maxHeight: '80%',
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderInfo: {
    flex: 1,
    marginLeft: 16,
  },
  orderInfoText: {
    color: '#1f2937',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  orderInfoSubtext: {
    color: '#6b7280',
    fontSize: 14,
  },
  cameraIconContainer: {
    alignItems: 'center',
    paddingVertical: 32,
    marginBottom: 24,
  },
  cameraIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  cameraIconText: {
    fontSize: 16,
    color: '#6b7280',
    fontWeight: '600',
    marginBottom: 4,
  },
  cameraIconSubtext: {
    fontSize: 14,
    color: '#9ca3af',
    textAlign: 'center',
    lineHeight: 20,
  },
  photoPreviewContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  photoPreview: {
    width: 200,
    height: 150,
    borderRadius: 12,
    marginBottom: 12,
  },
  photoPreviewOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10b981',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  photoPreviewText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
    marginRight: 8,
  },
  retakeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  retakeButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 12,
    gap: 8,
  },
  primaryButton: {
    backgroundColor: '#434fa8',
  },
  secondaryButton: {
    backgroundColor: '#f3f4f6',
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  secondaryButtonText: {
    color: '#434fa8',
    fontSize: 16,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#10b981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 24,
    borderRadius: 12,
    marginBottom: 20,
    gap: 8,
  },
  submitButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: '700',
  },
  instructions: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  instructionsText: {
    color: '#1f2937',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 8,
  },
  instructionsSubtext: {
    color: '#6b7280',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  permissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    paddingHorizontal: 40,
  },
  permissionText: {
    fontSize: 18,
    color: '#1f2937',
    textAlign: 'center',
    marginTop: 20,
    marginBottom: 30,
  },
  retryButton: {
    backgroundColor: '#434fa8',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
});
