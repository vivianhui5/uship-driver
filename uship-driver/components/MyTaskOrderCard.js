import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OrderCard from './OrderCard';
import { updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing, getCurrentLocation, getAccurateDistance } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation, sendDeliveryCompletionMessage, getConversationByOrderId } from '../services/messagingService';
import { uploadDeliveryPhoto } from '../services/photoService';
import { formatDate } from '../utils/dateUtils';
import DeliveryPhotoCamera from './DeliveryPhotoCamera';

const MyTaskOrderCard = ({ 
  order, 
  currentUser,
  onChatPress,
  onStatusUpdate,
  showDistance = false,
  style = {},
  hideHeader = false,
  onRouteError,
  processingPayment = false,
  onNavigateToProfile
}) => {
  const [locationSharingActive, setLocationSharingActive] = useState(order?.status === 'on-the-way');
  const [locationSharingPaused, setLocationSharingPaused] = useState(order?.locationSharingPaused || false);
  const [startingLocationShare, setStartingLocationShare] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [completingDelivery, setCompletingDelivery] = useState(false);
  const [verifyingLocation, setVerifyingLocation] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [deliveryPhoto, setDeliveryPhoto] = useState(null);

  // Get conversation ID when component loads
  useEffect(() => {
    const getConversationId = async () => {
      if (order?.id && !conversationId) {
        try {
          console.log('🔍 Looking for conversation for order:', order.id);
          const convId = await getConversationByOrderId(order.id);
          console.log('🔍 Conversation ID result:', convId);
          if (convId) {
            setConversationId(convId);
            console.log('✅ Conversation ID set:', convId);
          } else {
            console.warn('⚠️ No conversation found for order:', order.id);
          }
        } catch (error) {
          console.error('❌ Error getting conversation ID:', error);
        }
      }
    };

    getConversationId();
  }, [order?.id, conversationId]);

  // Ensure we have valid order data
  if (!order) {
    console.warn('MyTaskOrderCard received null or undefined order');
    return null;
  }

  // Format dates with proper null checks
  const createdAt = order.createdAt?.toDate?.() || order.createdAt || new Date();
  const price = Number(order.price || order.bidPrice || 0);

  // Helper functions for status display
  const getStatusIcon = (status) => {
    switch (status) {
      case 'pending':
        return 'time-outline';
      case 'accepted':
        return 'checkmark-circle-outline';
      case 'picked-up':
        return 'cube-outline';
      case 'on-the-way':
        return 'car-outline';
      case 'delivered':
        return 'checkmark-done-circle-outline';
      default:
        return 'help-circle-outline';
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending':
        return '#FF9500';
          case 'accepted':
      return '#434fa8';
      case 'picked-up':
        return '#5856D6';
      case 'on-the-way':
        return '#28a745';
      case 'delivered':
        return '#34C759';
      default:
        return '#666';
    }
  };

  // Helper function to extract destination coordinates from order data
  const getDestinationCoordinates = (order) => {
    console.log('🔍 Extracting destination coordinates from order:', {
      orderKeys: Object.keys(order),
      destinationCoords: order.destinationCoords,
      destinationAddress: order.destinationAddress
    });

    // Check multiple possible coordinate formats
    const possibleCoords = [
      order.destinationCoords,
      order.destinationCoordinates,
      order.destination_coords,
      order.delivery_coords,
      order.deliveryCoords
    ];

    for (const coords of possibleCoords) {
      if (coords && typeof coords === 'object') {
        // Check lat/lon format
        if (typeof coords.lat === 'number' && typeof coords.lon === 'number') {
          console.log('✅ Found coordinates in lat/lon format:', coords);
          return { lat: coords.lat, lon: coords.lon };
        }
        // Check latitude/longitude format
        if (typeof coords.latitude === 'number' && typeof coords.longitude === 'number') {
          console.log('✅ Found coordinates in latitude/longitude format:', coords);
          return { lat: coords.latitude, lon: coords.longitude };
        }
      }
    }

    console.warn('❌ No valid coordinates found in any format');
    return null;
  };

  // Update pause state when order data changes
  useEffect(() => {
    setLocationSharingPaused(order.locationSharingPaused || false);
  }, [order.locationSharingPaused]);

  // Get or create conversation when component mounts
  useEffect(() => {
    const setupConversation = async () => {
      try {
        const convId = await createOrFindConversation(
          order.userId,
          currentUser.id,
          {
            name: order.customerName || 'Customer',
            username: order.customerName || 'Customer',
            email: order.customerEmail || ''
          },
          {
            name: currentUser.username,
            username: currentUser.username,
            email: currentUser.email
          },
          order.id
        );
        setConversationId(convId);
      } catch (error) {
        console.error('Error setting up conversation:', error);
      }
    };

    setupConversation();
  }, [order.id, order.userId, currentUser.id]);

  // Keep showing loading state until payment processing is complete
  useEffect(() => {
    if (order?.status === 'delivered' && completingDelivery) {
      // Keep loading for longer to allow payment processing
      const timer = setTimeout(() => {
        setCompletingDelivery(false);
      }, 8000); // 8 seconds to allow payment processing
      
      return () => clearTimeout(timer);
    }
  }, [order?.status, completingDelivery]);

  const handleChatPress = () => {
    if (conversationId) {
      onChatPress?.({
        conversationId,
        otherUserName: order.customerName || 'Customer',
        orderId: order.id
      });
    } else {
      Alert.alert('Error', 'Unable to open conversation. Please try again.');
    }
  };

  const sendOrderUpdateMessage = async (message) => {
    try {
      const conversationId = await createOrFindConversation(
        order.userId,
        currentUser.id,
        {
          name: order.customerName || 'Customer',
          username: order.customerName || 'Customer',
          email: order.customerEmail || ''
        },
        {
          name: currentUser.username,
          username: currentUser.username,
          email: currentUser.email
        },
        order.id
      );

      await sendCompleteMessage({
        conversationId,
        senderId: currentUser.id,
        senderName: currentUser.username,
        message,
        type: 'system'
      }, conversationId);
    } catch (error) {
      console.error('Error sending order update message:', error);
    }
  };

  const handleStatusUpdate = async () => {
    if (!order || !currentUser) {
      Alert.alert('Error', 'Missing order or user information');
      return;
    }

    // Determine the next status based on current status
    let newStatus;
    switch (order.status) {
      case 'accepted':
        newStatus = 'picked-up';
        break;
      case 'picked-up':
        newStatus = 'on-the-way';
        break;
      case 'on-the-way':
        newStatus = 'delivered';
        break;
      default:
        return;
    }

    const statusMessages = {
      'accepted': 'Are you sure you want to mark this package as picked up?',
      'picked-up': 'Ready to start your route and share your location with the customer?',
      'on-the-way': 'Are you sure you want to mark this delivery as completed?'
    };

    const notificationMessages = {
      'accepted': `${currentUser.username} has picked up your package and is preparing for delivery.`,
      'picked-up': `${currentUser.username} is now on the way to deliver your package. You can track their live location.`,
      'on-the-way': `${currentUser.username} has successfully delivered your package.`
    };

    const title = newStatus === 'delivered' ? 'Complete Delivery' : 'Update Status';
    const message = statusMessages[order.status] || 'Are you sure you want to update this order status?';
    const notificationMessage = notificationMessages[order.status] || 'Order status updated';

    // If completing delivery, verify driver location
    if (order.status === 'on-the-way' && newStatus === 'delivered') {
      console.log('🔍 DELIVERY COMPLETION DETECTED - Starting location verification...');
      console.log('🔍 Order status:', order.status, '→', newStatus);
      console.log('🔍 Order data for verification:', {
        orderId: order.id,
        destinationAddress: order.destinationAddress,
        destinationCoords: order.destinationCoords,
        hasDestinationCoords: !!(order.destinationCoords && order.destinationCoords.lat && order.destinationCoords.lon)
      });
      
      try {
        setVerifyingLocation(true); // Show loading state
        
        console.log('📍 Attempting to get driver current location...');
        console.log('📍 Location request started at:', new Date().toISOString());
        
        // Get driver's current location with timeout
        const driverLocation = await Promise.race([
          getCurrentLocation(),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Location request timeout after 15 seconds')), 15000)
          )
        ]);
        
        console.log('📍 Driver current location received successfully:', {
          latitude: driverLocation.latitude,
          longitude: driverLocation.longitude,
          accuracy: driverLocation.accuracy,
          timestamp: new Date().toISOString()
        });

        // Get delivery destination coordinates using helper
        const destinationCoords = getDestinationCoordinates(order);
        console.log('🎯 Extracted destination coordinates:', destinationCoords);

        if (destinationCoords && destinationCoords.lat && destinationCoords.lon && 
            typeof destinationCoords.lat === 'number' && typeof destinationCoords.lon === 'number') {
          console.log('✅ Destination coordinates found and valid - calculating distance...');
          
          try {
            // Test the distance calculation function first
            console.log('🧪 Getting accurate driving distance using Google Maps...');
            
            // Get accurate driving distance from Google Maps
            const distanceResult = await getAccurateDistance(
              driverLocation.latitude,
              driverLocation.longitude,
              destinationCoords.lat,
              destinationCoords.lon,
              'imperial' // Use miles
            );
            
            // Validate the distance result
            if (typeof distanceResult.distance !== 'number' || isNaN(distanceResult.distance) || distanceResult.distance < 0) {
              throw new Error(`Invalid distance result: ${distanceResult.distance}`);
            }
            
            const distanceMiles = distanceResult.distance;
            console.log(`📏 Distance calculation complete:`);
            console.log(`📏 Driver location: ${driverLocation.latitude}, ${driverLocation.longitude}`);
            console.log(`📏 Destination location: ${destinationCoords.lat}, ${destinationCoords.lon}`);
            console.log(`📏 Distance: ${distanceResult.distanceText} (${distanceResult.source})`);
            console.log(`📏 Threshold: 0.1 miles`);
            console.log(`📏 Is far away: ${distanceMiles > 0.1} (distance > 0.1 miles)`);

            // Check if driver is within 0.1 miles of destination
            if (distanceMiles > 0.1) {
              console.warn(`⚠️ LOCATION VERIFICATION TRIGGERED!`);
              console.warn(`⚠️ Driver is ${distanceMiles.toFixed(2)} miles away from delivery location`);
              console.warn(`⚠️ Distance source: ${distanceResult.source}`);
              console.warn(`⚠️ Showing verification popup now...`);
              
              // Show location verification popup with distance source info
              const distanceInfo = distanceResult.source === 'google_maps_api' 
                ? `driving distance (${distanceResult.distanceText})`
                : `straight-line distance (${distanceResult.distanceText})`;
              
              Alert.alert(
                'Location Verification',
                `You appear to be ${distanceMiles.toFixed(2)} miles away from the delivery location (${distanceInfo}).\n\nDestination: ${order.destinationAddress}\n\nAre you sure you have completed the delivery at the correct address?`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Yes, I\'m Sure',
                    style: 'destructive',
                    onPress: () => {
                      console.log('✅ User confirmed delivery despite distance');
                      proceedWithDeliveryCompletion(newStatus, notificationMessage);
                    }
                  }
                ]
              );
              console.log('📱 Location verification popup displayed');
              return; // Don't proceed with normal flow
            } else {
              console.log('✅ Driver is within acceptable range of delivery location');
              console.log('✅ Proceeding with normal delivery completion flow');
            }
          } catch (distanceError) {
            console.error('❌ Error calculating distance:', {
              error: distanceError.message,
              driverLat: driverLocation.latitude,
              driverLon: driverLocation.longitude,
              destLat: destinationCoords.lat,
              destLon: destinationCoords.lon
            });
            console.log('📦 Proceeding with delivery completion despite distance calculation error');
          }
        } else {
          console.warn('⚠️ LOCATION VERIFICATION SKIPPED - Invalid or missing destination coordinates');
          console.warn('⚠️ Destination coords details:', {
            exists: !!destinationCoords,
            hasLat: !!(destinationCoords && destinationCoords.lat),
            hasLon: !!(destinationCoords && destinationCoords.lon),
            latValue: destinationCoords?.lat,
            lonValue: destinationCoords?.lon,
            destinationAddress: order.destinationAddress
          });
          console.warn('⚠️ Delivery will proceed without location verification');
        }
        
        setVerifyingLocation(false); // Reset loading state after verification
      } catch (locationError) {
        console.error('❌ LOCATION VERIFICATION FAILED:', {
          error: locationError.message,
          errorType: locationError.name,
          stack: locationError.stack,
          timestamp: new Date().toISOString()
        });
        
        // Show user that location check failed but delivery can still proceed
        console.log('📦 Location verification failed, but delivery completion will proceed');
        console.log('📦 Possible reasons: GPS disabled, no permission, timeout, or poor signal');
      } finally {
        setVerifyingLocation(false); // Reset loading state
      }
    } else {
      console.log('🔍 Location verification skipped:', {
        currentStatus: order.status,
        newStatus: newStatus,
        isDeliveryCompletion: order.status === 'on-the-way' && newStatus === 'delivered',
        reason: order.status !== 'on-the-way' ? 'Not in transit' : 'Not marking as delivered'
      });
    }

    // Normal confirmation flow
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: () => proceedWithDeliveryCompletion(newStatus, notificationMessage)
      }
    ]);
  };

  const proceedWithDeliveryCompletion = async (newStatus, notificationMessage) => {
    try {
      // If this is delivery completion, show camera first
      if (newStatus === 'delivered' && order.status === 'on-the-way') {
        setShowCamera(true);
        return; // Don't proceed with status update yet
      }

      // Set loading state immediately for delivery completion
      if (newStatus === 'delivered') {
        setCompletingDelivery(true);
      }
      
      if (order.status === 'picked-up') {
        // Update UI immediately
        setStartingLocationShare(true);
        setLocationSharingActive(true);
        
        console.log('🚀 Starting location sharing for order:', order.id);
        
        // Start location sharing in the background with better error handling
        try {
          await startLiveLocationSharing(order.id, currentUser.id);
          console.log('✅ Location sharing started successfully');
        } catch (locationError) {
          console.error('❌ Error starting location sharing:', locationError);
          setLocationSharingActive(false);
          
          // Show more specific error messages
          let errorMessage = 'Could not start live location sharing. ';
          if (locationError.message.includes('permission')) {
            errorMessage += 'Please enable location permissions in your device settings.';
          } else if (locationError.message.includes('disabled')) {
            errorMessage += 'Please enable location services in your device settings.';
          } else if (locationError.message.includes('timeout')) {
            errorMessage += 'Location request timed out. Please ensure you have a good GPS signal.';
          } else {
            errorMessage += 'Please check your location settings and try again.';
          }
          
          Alert.alert(
            'Location Sharing Error',
            errorMessage + '\n\nThe delivery will still be marked as started, but location tracking may not be available.',
            [
              { text: 'OK' }
            ]
          );
        }

        // Update order status even if location sharing fails
        await updateOrderStatus(order.id, newStatus, currentUser.id);
        await sendOrderUpdateMessage(notificationMessage);
        onStatusUpdate?.(order.id, newStatus);
      } else {
        if (order.status === 'on-the-way' && locationSharingActive) {
          // Stop location sharing in the background
          try {
            await stopLiveLocationSharing(order.id);
            console.log('✅ Location sharing stopped successfully');
          } catch (error) {
            console.error('❌ Error stopping location sharing:', error);
          }
          setLocationSharingActive(false);
          setLocationSharingPaused(false);
        }
        
        // Update order status immediately
        await updateOrderStatus(order.id, newStatus, currentUser.id);
        await sendOrderUpdateMessage(notificationMessage);
        onStatusUpdate?.(order.id, newStatus);
      }
    } catch (error) {
      console.error('❌ Error updating order status:', error);
      Alert.alert('Error', 'Failed to update order status. Please try again.');
      // Revert UI state on error
      if (order.status === 'picked-up') {
        setLocationSharingActive(false);
      }
    } finally {
      setStartingLocationShare(false);
      setCompletingDelivery(false);
    }
  };

  const handlePauseLocationSharing = async () => {
    try {
      setLocationSharingPaused(true); // Update UI immediately
      await pauseLiveLocationSharing(order.id);
      Alert.alert('Paused', 'Location sharing has been paused. You can resume it anytime.');
    } catch (error) {
      setLocationSharingPaused(false); // Revert on error
      console.error('Error pausing location sharing:', error);
      Alert.alert('Error', 'Failed to pause location sharing. Please try again.');
    }
  };

  const handleResumeLocationSharing = async () => {
    try {
      setLocationSharingPaused(false); // Update UI immediately
      await resumeLiveLocationSharing(order.id, currentUser.id);
      Alert.alert('Resumed', 'Location sharing has been resumed.');
    } catch (error) {
      setLocationSharingPaused(true); // Revert on error
      console.error('Error resuming location sharing:', error);
      Alert.alert('Error', 'Failed to resume location sharing. Please try again.');
    }
  };

  // Camera handlers for delivery completion
  const handlePhotoTaken = async (photoData) => {
    try {
      console.log('📸 Photo taken, data:', {
        hasUri: !!photoData.uri,
        hasBase64: !!photoData.base64,
        width: photoData.width,
        height: photoData.height
      });

      setDeliveryPhoto(photoData);
      setShowCamera(false);
      setCompletingDelivery(true);

      // Stop location sharing
      if (locationSharingActive) {
        try {
          await stopLiveLocationSharing(order.id);
          setLocationSharingActive(false);
        } catch (error) {
          console.error('Error stopping location sharing:', error);
        }
      }

      // Upload photo to Firebase Storage first
      console.log('📤 Uploading photo to Firebase Storage...');
      let uploadedPhotoData;
      try {
        uploadedPhotoData = await uploadDeliveryPhoto(photoData, order.id, currentUser.id);
        console.log('✅ Photo uploaded successfully:', uploadedPhotoData);
      } catch (uploadError) {
        console.error('❌ Photo upload failed:', uploadError);
        Alert.alert('Error', 'Failed to upload photo. Please try again.');
        setCompletingDelivery(false);
        return;
      }

      // Update order status to delivered
      await updateOrderStatus(order.id, 'delivered', currentUser.id);

      // Send delivery completion message with uploaded photo data
      if (conversationId) {
        try {
          console.log('📤 Sending delivery completion message with photo...');
          const messageId = await sendDeliveryCompletionMessage(
            order.id,
            conversationId,
            currentUser.id,
            currentUser.username,
            order.userId,
            uploadedPhotoData
          );
          console.log('✅ Delivery completion message sent successfully:', messageId);
        } catch (messageError) {
          console.error('❌ Error sending delivery completion message:', messageError);
          Alert.alert('Warning', 'Delivery completed but photo message failed to send.');
        }
      } else {
        console.warn('⚠️ No conversation ID found, trying to create one...');
        try {
          // Try to create a conversation if one doesn't exist
          const newConversationId = await createOrFindConversation(
            order.userId,
            currentUser.id,
            {
              name: order.userName || 'Customer',
              username: order.userName || 'Customer',
              email: order.userEmail || ''
            },
            {
              name: currentUser.username,
              username: currentUser.username,
              email: currentUser.email
            },
            order.id
          );
          
          if (newConversationId) {
            console.log('✅ Created new conversation:', newConversationId);
            // Now send the delivery completion message
            const messageId = await sendDeliveryCompletionMessage(
              order.id,
              newConversationId,
              currentUser.id,
              currentUser.username,
              order.userId,
              uploadedPhotoData
            );
            console.log('✅ Delivery completion message sent successfully:', messageId);
          } else {
            console.error('❌ Failed to create conversation');
            Alert.alert('Warning', 'Delivery completed but could not send photo message.');
          }
        } catch (conversationError) {
          console.error('❌ Error creating conversation:', conversationError);
          Alert.alert('Warning', 'Delivery completed but could not send photo message.');
        }
      }

      // Update UI
      onStatusUpdate?.(order.id, 'delivered');
      
      Alert.alert(
        'Delivery Completed! 📸',
        'Photo has been sent to the customer as proof of delivery.',
        [{ text: 'OK' }]
      );

    } catch (error) {
      console.error('Error completing delivery with photo:', error);
      Alert.alert('Error', 'Failed to complete delivery. Please try again.');
    } finally {
      setCompletingDelivery(false);
      setDeliveryPhoto(null);
    }
  };

  const handleCameraCancel = () => {
    setShowCamera(false);
    setCompletingDelivery(false);
  };

  const handleStopLocationSharing = async () => {
    Alert.alert(
      'Stop Location Sharing',
      'Are you sure you want to stop sharing your live location with the customer?\n\nThey will no longer be able to track your progress.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop Sharing',
          style: 'destructive',
          onPress: async () => {
            try {
              setLocationSharingActive(false); // Update UI immediately
              setLocationSharingPaused(false);
              await stopLiveLocationSharing(order.id);
              Alert.alert('Success', 'Location sharing has been stopped.');
            } catch (error) {
              setLocationSharingActive(true); // Revert on error
              console.error('Error stopping location sharing:', error);
              Alert.alert('Error', 'Failed to stop location sharing. Please try again.');
            }
          }
        }
      ]
    );
  };

  const getButtonText = () => {
    if (order.status === 'delivered') return null;
    if (startingLocationShare) return 'Starting Route...';
    if (verifyingLocation) return 'Verifying Location...';
    if (completingDelivery || (processingPayment && order.status === 'on-the-way')) return 'Processing Delivery/Payment...';
    
    switch (order.status) {
      case 'accepted':
        return 'Package Picked Up';
      case 'picked-up':
        return 'Start Route & Share Location';
      case 'on-the-way':
        return 'Complete Delivery';
      default:
        return 'View Details';
    }
  };

  return (
    <View style={[styles.container, style]}>
      {!hideHeader && (
        <View style={styles.orderHeader}>
          <View style={styles.statusContainer}>
            <Ionicons 
              name={getStatusIcon(order.status)} 
              size={20} 
              color={getStatusColor(order.status)} 
            />
            <Text style={[styles.statusText, { color: getStatusColor(order.status) }]}>
              {(order.status || 'pending').replace('-', ' ').toUpperCase()}
            </Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.priceText}>
              ${price.toFixed(2)}
            </Text>
            <Text style={styles.dateText}>
              {formatDate(createdAt)}
            </Text>
          </View>
        </View>
      )}

      <OrderCard
        order={order}
        showDistance={showDistance}
        onPress={order.status === 'delivered' || processingPayment || completingDelivery || verifyingLocation ? undefined : handleStatusUpdate}
        buttonText={order.status === 'delivered' ? undefined : getButtonText()}
        currentUser={currentUser}
        onChatPress={handleChatPress}
        locationSharingActive={locationSharingActive}
        locationSharingPaused={locationSharingPaused}
        startingLocationShare={startingLocationShare}
        processingPayment={processingPayment || completingDelivery || verifyingLocation}
        onPauseLocationSharing={handlePauseLocationSharing}
        onResumeLocationSharing={handleResumeLocationSharing}
        onStopLocationSharing={handleStopLocationSharing}
        onRouteError={onRouteError}
        onNavigateToProfile={onNavigateToProfile}
      />

      {/* Delivery Completion Loading Modal */}
      <Modal
        visible={completingDelivery}
        transparent={true}
        animationType="fade"
      >
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#434fa8" />
            <Text style={styles.loadingText}>Processing Delivery & Payment...</Text>
            <Text style={styles.loadingSubtext}>Please wait while we complete your delivery and process the payment</Text>
          </View>
        </View>
      </Modal>

      {/* Delivery Photo Camera */}
      <DeliveryPhotoCamera
        visible={showCamera}
        onPhotoTaken={handlePhotoTaken}
        onCancel={handleCameraCancel}
        orderInfo={order}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  orderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 'auto',
  },
  priceText: {
    fontSize: 14,
    fontWeight: '600',
  },
  dateText: {
    fontSize: 12,
    color: '#666',
    marginLeft: 8,
  },
  loadingOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingContainer: {
    backgroundColor: '#fff',
    padding: 24,
    borderRadius: 12,
    alignItems: 'center',
    maxWidth: 280,
    margin: 20,
  },
  loadingText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 16,
    textAlign: 'center',
  },
  loadingSubtext: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 20,
  },
});

export default MyTaskOrderCard; 