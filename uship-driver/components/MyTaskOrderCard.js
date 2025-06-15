import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OrderCard from './OrderCard';
import { updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';

const MyTaskOrderCard = ({ 
  order, 
  currentUser,
  onChatPress,
  onStatusUpdate,
  showDistance = false 
}) => {
  const [locationSharingActive, setLocationSharingActive] = useState(order.status === 'on-the-way');
  const [locationSharingPaused, setLocationSharingPaused] = useState(order.locationSharingPaused || false);
  const [startingLocationShare, setStartingLocationShare] = useState(false);
  const [conversationId, setConversationId] = useState(null);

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
    let title, message, newStatus, notificationMessage;

    switch (order.status) {
      case 'accepted':
        title = 'Update Order Status';
        message = 'Have you successfully picked up the package from the customer?';
        newStatus = 'picked-up';
        notificationMessage = '📦 Package has been picked up! Your delivery is now in progress.';
        break;

      case 'picked-up':
        title = 'Start Delivery Route';
        message = 'Are you ready to start the delivery route?\n\nThis will begin sharing your live location with the customer so they can track your progress.';
        newStatus = 'on-the-way';
        notificationMessage = '🚚 Your delivery is now on the way! You can track the package\'s location in real-time.';
        break;

      case 'on-the-way':
        title = 'Complete Delivery';
        message = 'Have you successfully delivered the package to the customer?';
        newStatus = 'delivered';
        notificationMessage = '✅ Your package has been delivered! Thank you for using UShip.';
        break;

      default:
        return;
    }

    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: async () => {
          try {
            if (order.status === 'picked-up') {
              // Update UI immediately
              setStartingLocationShare(true);
              setLocationSharingActive(true);
              
              // Start location sharing in the background
              startLiveLocationSharing(order.id, currentUser.id).catch(error => {
                console.error('Error starting location sharing:', error);
                setLocationSharingActive(false);
                Alert.alert(
                  'Location Sharing Error',
                  'Could not start live location sharing. The route will still begin, but location tracking may not be available.',
                  [
                    { text: 'OK' }
                  ]
                );
              });

              // Update order status immediately
              await updateOrderStatus(order.id, newStatus, currentUser.id);
              await sendOrderUpdateMessage(notificationMessage);
              // Update the order status in the parent component
              onStatusUpdate?.(order.id, newStatus);
            } else {
              if (order.status === 'on-the-way' && locationSharingActive) {
                // Stop location sharing in the background
                stopLiveLocationSharing(order.id).catch(error => {
                  console.error('Error stopping location sharing:', error);
                });
                setLocationSharingActive(false);
                setLocationSharingPaused(false);
              }
              
              // Update order status immediately
              await updateOrderStatus(order.id, newStatus, currentUser.id);
              await sendOrderUpdateMessage(notificationMessage);
              // Update the order status in the parent component
              onStatusUpdate?.(order.id, newStatus);
            }
          } catch (error) {
            console.error('Error updating order status:', error);
            Alert.alert('Error', 'Failed to update order status');
            // Revert UI state on error
            if (order.status === 'picked-up') {
              setLocationSharingActive(false);
            }
          } finally {
            setStartingLocationShare(false);
          }
        }
      }
    ]);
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
    <View style={styles.container}>
      <OrderCard
        order={order}
        showDistance={showDistance}
        onPress={order.status === 'delivered' ? undefined : handleStatusUpdate}
        buttonText={order.status === 'delivered' ? undefined : getButtonText()}
        currentUser={currentUser}
        onChatPress={handleChatPress}
        locationSharingActive={locationSharingActive}
        locationSharingPaused={locationSharingPaused}
        startingLocationShare={startingLocationShare}
        onPauseLocationSharing={handlePauseLocationSharing}
        onResumeLocationSharing={handleResumeLocationSharing}
        onStopLocationSharing={handleStopLocationSharing}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  }
});

export default MyTaskOrderCard; 