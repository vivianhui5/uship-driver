import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OrderCard from './OrderCard';
import { updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing, getCurrentLocation } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation, sendDeliveryCompletionMessage } from '../services/messagingService';
import { uploadDeliveryPhoto } from '../services/photoService';
import { formatDate } from '../utils/dateUtils';
import { calculateHaversineDistance } from '../utils/distanceUtils';
import DeliveryPhotoCamera from './DeliveryPhotoCamera';
import OrderIDVerificationModal from './OrderIDVerificationModal';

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

  const [showCamera, setShowCamera] = useState(false);
  const [deliveryPhoto, setDeliveryPhoto] = useState(null);
  const [showOrderIDModal, setShowOrderIDModal] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);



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
      case 'on-the-way':
        return 'car-outline';
      case 'delivered':
        return 'checkmark-done-circle-outline';
      case 'cancelled':
        return 'close-circle-outline';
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
      case 'on-the-way':
        return '#28a745';
      case 'delivered':
        return '#34C759';
      case 'cancelled':
        return '#dc3545';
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
        newStatus = 'on-the-way';
        break;
      case 'on-the-way':
        newStatus = 'delivered';
        break;
      default:
        return;
    }

    // If this is package pickup, show order ID verification first
    if (order.status === 'accepted' && newStatus === 'on-the-way') {
      setShowOrderIDModal(true);
        return;
    }

    const statusMessages = {
      'accepted': 'Are you sure you want to start delivery route?',
      'on-the-way': 'Are you sure you want to mark this delivery as completed?'
    };

    const notificationMessages = {
      'accepted': `${currentUser.username} is now on the way to deliver your package. You can track their live location.`,
      'on-the-way': `${currentUser.username} has successfully delivered your package.`
    };

    const title = newStatus === 'delivered' ? 'Complete Delivery' : 'Update Status';
    const message = statusMessages[order.status] || 'Are you sure you want to update this order status?';
    const notificationMessage = notificationMessages[order.status] || 'Order status updated';

    // If completing delivery, show camera directly
    if (order.status === 'on-the-way' && newStatus === 'delivered') {
      console.log('🔍 DELIVERY COMPLETION DETECTED - Showing camera...');
      setShowCamera(true);
      return; // Don't proceed with normal flow, wait for photo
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
        try {
          // Get current location for distance checking
          const location = await getCurrentLocation();
          if (location) {
            setCurrentLocation({
              latitude: location.latitude,
              longitude: location.longitude,
            });
          }
        } catch (error) {
          console.error('Error getting current location:', error);
        }
        setShowCamera(true);
        return; // Don't proceed with status update yet
      }

      // Set loading state immediately for delivery completion
      if (newStatus === 'delivered') {
        setCompletingDelivery(true);
      }
      
      if (order.status === 'accepted' && newStatus === 'on-the-way') {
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
      if (order.status === 'accepted' && newStatus === 'on-the-way') {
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
        height: photoData.height,
        hasLocation: !!photoData.location,
        location: photoData.location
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

      // Log photo location if available
      if (photoData.location) {
        console.log('📍 Photo location detected:', photoData.location);
        console.log('🎯 Delivery destination:', order.destinationAddress);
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

      // Check if delivery should be flagged based on distance
      let flagReason = null;
      if (photoData.location && order.destinationCoords) {
        const photoDistance = calculateHaversineDistance(
          photoData.location.latitude,
          photoData.location.longitude,
          order.destinationCoords.lat,
          order.destinationCoords.lon
        );
        
        const driverDistance = calculateHaversineDistance(
          currentLocation?.latitude || 0,
          currentLocation?.longitude || 0,
          order.destinationCoords.lat,
          order.destinationCoords.lon
        );
        
        const photoTooFar = photoDistance > 0.1; // 0.1 miles
        const driverTooFar = driverDistance > 0.1; // 0.1 miles
        
        if (photoTooFar && driverTooFar) {
          flagReason = 'photo and driver';
        } else if (photoTooFar) {
          flagReason = 'photo';
        } else if (driverTooFar) {
          flagReason = 'driver';
        }
      }
      
      // Update order status to delivered and add flag if needed
      await updateOrderStatus(order.id, 'delivered', currentUser.id, flagReason);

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
            uploadedPhotoData,
            flagReason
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
              uploadedPhotoData,
              flagReason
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

  const handleOrderIDVerificationSuccess = () => {
    setShowOrderIDModal(false);
    // Go directly to on-the-way status, skipping picked-up
    const newStatus = 'on-the-way';
    const notificationMessage = `${currentUser.username} is now on the way to deliver your package. You can track their live location.`;
    
    // Proceed directly to on-the-way since verification already confirmed pickup
    proceedWithDeliveryCompletion(newStatus, notificationMessage);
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
    if (completingDelivery || (processingPayment && order.status === 'on-the-way')) return 'Processing Delivery/Payment...';
    
    switch (order.status) {
      case 'accepted':
        return 'Package Picked Up';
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
                      onPress={order.status === 'delivered' || processingPayment || completingDelivery ? undefined : handleStatusUpdate}
        buttonText={order.status === 'delivered' ? undefined : getButtonText()}
        currentUser={currentUser}
        onChatPress={handleChatPress}
        locationSharingActive={locationSharingActive}
        locationSharingPaused={locationSharingPaused}
        startingLocationShare={startingLocationShare}
                  processingPayment={processingPayment || completingDelivery}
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

      {/* Order ID Verification Modal */}
      <OrderIDVerificationModal
        visible={showOrderIDModal}
        onClose={() => setShowOrderIDModal(false)}
        onVerificationSuccess={handleOrderIDVerificationSuccess}
        orderId={order.id}
        orderNumber={order.orderNumber || order.id}
        verificationCode={order.verificationCode}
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