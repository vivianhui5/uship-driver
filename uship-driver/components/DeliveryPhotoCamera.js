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
import { calculateHaversineDistance, formatDistance } from '../utils/distanceUtils';
import { getCurrentLocation } from '../services/locationService';

export default function DeliveryPhotoCamera({ visible, onPhotoTaken, onCancel, orderInfo }) {
  const [hasPermission, setHasPermission] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoLocation, setPhotoLocation] = useState(null);
  const [driverDistance, setDriverDistance] = useState(null);
  const [photoDistance, setPhotoDistance] = useState(null);
  const [showWarning, setShowWarning] = useState(false);

  useEffect(() => {
    if (visible) {
      requestCameraPermission();
      setPhotoPreview(null); // Reset photo preview when modal opens
      updateDistances(); // Get driver's current location
    }
  }, [visible]);

  useEffect(() => {
    if (photoLocation) {
      updateDistances(); // Update distances when photo location changes
    }
  }, [photoLocation]);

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
          exif: true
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
          exif: true
        });
      }

      setIsLoading(false);
      
      if (!result.canceled && result.assets && result.assets[0]) {
        const photo = result.assets[0];
        setPhotoPreview(photo);
        
        // Extract location from photo
        const location = extractLocationFromPhoto(photo);
        setPhotoLocation(location);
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
        exif: true
      });

      setIsLoading(false);
      
      if (!result.canceled && result.assets && result.assets[0]) {
        const photo = result.assets[0];
        setPhotoPreview(photo);
        
        // Extract location from photo
        const location = extractLocationFromPhoto(photo);
        setPhotoLocation(location);
      }
      
    } catch (error) {
      setIsLoading(false);
      console.error('Error selecting photo:', error);
      Alert.alert('Error', 'Failed to select photo. Please try again.');
    }
  };

  const extractLocationFromPhoto = (photo) => {
    try {
      if (photo.exif) {
        const { GPSLatitude, GPSLongitude, GPSLatitudeRef, GPSLongitudeRef } = photo.exif;
        
        if (GPSLatitude && GPSLongitude) {
          let lat = GPSLatitude;
          let lon = GPSLongitude;
          
          // Convert GPS coordinates to decimal format
          if (Array.isArray(GPSLatitude) && Array.isArray(GPSLongitude)) {
            lat = GPSLatitude[0] + (GPSLatitude[1] / 60) + (GPSLatitude[2] / 3600);
            lon = GPSLongitude[0] + (GPSLongitude[1] / 60) + (GPSLongitude[2] / 3600);
          }
          
          // Apply reference (N/S, E/W)
          if (GPSLatitudeRef === 'S') lat = -lat;
          if (GPSLongitudeRef === 'W') lon = -lon;
          
          return { latitude: lat, longitude: lon };
        }
      }
      return null;
    } catch (error) {
      console.error('Error extracting location from photo:', error);
      return null;
    }
  };

  const getDestinationCoordinates = () => {
    if (!orderInfo) return null;

    // Try multiple possible coordinate fields
    const possibleCoords = [
      orderInfo.destinationCoords,
      orderInfo.destinationCoordinates,
      orderInfo.destination_coords,
      orderInfo.delivery_coords,
      orderInfo.deliveryCoords
    ];

    for (const coords of possibleCoords) {
      if (coords && typeof coords === 'object') {
        if ((coords.lat && coords.lon) || (coords.latitude && coords.longitude)) {
          return coords;
        }
      }
    }
    return null;
  };

  const calculateDistanceToDestination = (location) => {
    if (!location || !orderInfo) return null;

    const destCoords = getDestinationCoordinates();
    if (!destCoords) return null;

    try {
      let destLat, destLon;
      
      if (destCoords.lat && destCoords.lon) {
        destLat = destCoords.lat;
        destLon = destCoords.lon;
      } else if (destCoords.latitude && destCoords.longitude) {
        destLat = destCoords.latitude;
        destLon = destCoords.longitude;
      } else {
        return null;
      }

      const distanceMiles = calculateHaversineDistance(
        location.latitude || location.lat,
        location.longitude || location.lon,
        destLat,
        destLon
      );

      return { miles: distanceMiles, formatted: formatDistance(distanceMiles) };
    } catch (error) {
      console.error('Error calculating distance:', error);
      return null;
    }
  };

  const updateDistances = async () => {
    try {
      // Get driver's current location
      const driverLocation = await getCurrentLocation();
      if (driverLocation) {
        const driverDist = calculateDistanceToDestination(driverLocation);
        setDriverDistance(driverDist);
      }

      // Calculate photo distance if available
      if (photoLocation) {
        const photoDist = calculateDistanceToDestination(photoLocation);
        setPhotoDistance(photoDist);
      }

      // Check if either distance is too far (> 0.1 miles)
      const driverTooFar = driverDistance && driverDistance.miles > 0.1;
      const photoTooFar = photoDistance && photoDistance.miles > 0.1;
      
      setShowWarning(driverTooFar || photoTooFar);
    } catch (error) {
      console.error('Error updating distances:', error);
    }
  };

  const getWarningMessage = () => {
    if (!driverDistance) return null;
    
    const driverTooFar = driverDistance.miles > 0.1;
    const photoTooFar = photoDistance && photoDistance.miles > 0.1;
    
    if (driverTooFar && photoTooFar) {
      return "⚠️ You and photo taken are far from delivery location. This delivery will be flagged.";
    } else if (driverTooFar) {
      return "⚠️ You are far from delivery location. This delivery will be flagged.";
    } else if (photoTooFar) {
      return "⚠️ Photo taken far from delivery location. This delivery will be flagged.";
    }
    
    return null;
  };

  const submitPhoto = () => {
    if (photoPreview) {
      onPhotoTaken({
        uri: photoPreview.uri,
        base64: photoPreview.base64,
        width: photoPreview.width,
        height: photoPreview.height,
        location: photoLocation
      });
    }
  };

  const retakePhoto = () => {
    setPhotoPreview(null);
    setPhotoLocation(null);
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
          {/* Close Button - Always at top */}
          <TouchableOpacity style={styles.closeButton} onPress={onCancel}>
            <Ionicons name="close" size={24} color="#6b7280" />
          </TouchableOpacity>

          {/* Warning Banner */}
          {getWarningMessage() && (
            <View style={styles.warningBanner}>
              <Ionicons name="warning" size={20} color="#dc2626" />
              <Text style={styles.warningText}>
                {getWarningMessage()}
              </Text>
            </View>
          )}

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.orderInfo}>
              <Text style={styles.orderInfoText}>
                📦 Photo Required
              </Text>
              <Text style={styles.orderInfoSubtext}>
                Photo will be shared with customer
              </Text>
              <Text style={styles.photoNote}>
                Note: Make sure package and nearby surroundings are visible in photo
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
                <TouchableOpacity style={styles.retakeButton} onPress={retakePhoto}>
                  <Ionicons name="refresh" size={16} color="white" />
                  <Text style={styles.retakeButtonText}>Retake</Text>
                </TouchableOpacity>
              </View>
              
              {/* Location Information */}
              <View style={styles.locationInfo}>
                {driverDistance && (
                  <View style={styles.distanceRow}>
                    <Ionicons name="navigate" size={16} color="#3b82f6" />
                    <Text style={styles.distanceText}>
                      You: {driverDistance.formatted} from destination
                    </Text>
                  </View>
                )}
                {photoLocation && photoDistance && (
                  <View style={styles.distanceRow}>
                    <Ionicons name="camera" size={16} color="#10b981" />
                    <Text style={styles.distanceText}>
                      Photo: {photoDistance.formatted} from destination
                    </Text>
                  </View>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.cameraIconContainer}>
              <View style={styles.cameraIcon}>
                <Ionicons name="camera" size={64} color="#d1d5db" />
              </View>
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
    maxHeight: '90%',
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
    marginTop: 20,
    marginBottom: 20,
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  orderInfo: {
    flex: 1,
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
  photoNote: {
    color: '#059669',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 6,
    fontStyle: 'italic',
    flex: 1,
    flexWrap: 'wrap',
  },
  cameraIconContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    marginBottom: 20,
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
    width: 180,
    height: 135,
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
    marginBottom: 16,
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
  warningBanner: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  warningText: {
    color: '#dc2626',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  locationInfo: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 12,
    marginTop: 12,
    gap: 8,
  },
  distanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  distanceText: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '500',
  },
});
