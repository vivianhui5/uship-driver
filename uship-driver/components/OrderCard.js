import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { formatDate, formatDeadline } from '../utils/dateUtils';
import { getDeadlineUrgency } from '../utils/distanceUtils';
import { Ionicons } from '@expo/vector-icons';
import { updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';

const OrderCard = ({ 
  order, 
  onPress, 
  buttonText = 'View Details',
  showDistance = false,
  onChatPress,
  currentUser,
  onStatusUpdate,
  locationSharingActive,
  locationSharingPaused,
  startingLocationShare,
  onPauseLocationSharing,
  onResumeLocationSharing,
  onStopLocationSharing
}) => {
  const deadlineInfo = getDeadlineUrgency(order.deadline);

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
        notificationMessage = '🚚 Package has been picked up! Your delivery is now in progress.';
        break;

      case 'picked-up':
        title = 'Start Delivery Route';
        message = 'Are you ready to start the delivery route?\n\nThis will begin sharing your live location with the customer so they can track your progress.';
        newStatus = 'on-the-way';
        notificationMessage = '📍 Your delivery is now on the way! You can track the driver\'s location in real-time.';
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
              startingLocationShare(true);
              try {
                await startLiveLocationSharing(order.id, currentUser.id);
                locationSharingActive(true);
              } catch (error) {
                console.error('Error starting location sharing:', error);
                Alert.alert(
                  'Location Sharing Error',
                  'Could not start live location sharing. The route will still begin, but location tracking may not be available.',
                  [
                    { text: 'Continue Anyway' },
                    { text: 'Cancel', style: 'cancel' }
                  ]
                );
                return;
              }
            }

            if (order.status === 'on-the-way' && locationSharingActive) {
              await stopLiveLocationSharing(order.id);
              locationSharingActive(false);
              locationSharingPaused(false);
            }

            await updateOrderStatus(order.id, newStatus, currentUser.id);
            await sendOrderUpdateMessage(notificationMessage);
            onStatusUpdate?.();
          } catch (error) {
            console.error('Error updating order status:', error);
            Alert.alert('Error', 'Failed to update order status');
          } finally {
            startingLocationShare(false);
          }
        }
      }
    ]);
  };

  const handlePauseLocationSharing = async () => {
    try {
      await pauseLiveLocationSharing(order.id);
      locationSharingPaused(true);
      Alert.alert('Paused', 'Location sharing has been paused. You can resume it anytime.');
    } catch (error) {
      console.error('Error pausing location sharing:', error);
      Alert.alert('Error', 'Failed to pause location sharing. Please try again.');
    }
  };

  const handleResumeLocationSharing = async () => {
    try {
      await resumeLiveLocationSharing(order.id, currentUser.id);
      locationSharingPaused(false);
      Alert.alert('Resumed', 'Location sharing has been resumed.');
    } catch (error) {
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
              await stopLiveLocationSharing(order.id);
              locationSharingActive(false);
              locationSharingPaused(false);
              Alert.alert('Success', 'Location sharing has been stopped.');
            } catch (error) {
              console.error('Error stopping location sharing:', error);
              Alert.alert('Error', 'Failed to stop location sharing. Please try again.');
            }
          }
        }
      ]
    );
  };

  const getButtonText = () => {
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
    <View style={styles.orderCard}>
      <View style={styles.orderHeader}>
        <Text style={styles.priceText}>${order.bidPrice}</Text>
        <Text style={styles.dateText}>Created: {formatDate(order.createdAt)}</Text>
      </View>

      {/* Time Information */}
      {order.extraTime !== undefined && order.extraTime < 999999 && (
        <View style={styles.timeSection}>
          <Text style={styles.timeLabel}>Extra Driving Time:</Text>
          <Text style={[styles.timeText, { 
            color: order.extraTime <= 15 ? '#28a745' : 
                  order.extraTime <= 30 ? '#FFA500' : '#dc3545' 
          }]}>
            +{Math.round(order.extraTime)} min
          </Text>
        </View>
      )}

      {/* Deadline Section */}
      {deadlineInfo && (
        <View style={styles.deadlineSection}>
          <Text style={styles.deadlineLabel}>Deadline:</Text>
          <Text style={[styles.deadlineText, { color: deadlineInfo.color }]}>
            {formatDeadline(order.deadline)} ({deadlineInfo.text})
          </Text>
        </View>
      )}
      
      <View style={styles.addressSection}>
        <Text style={styles.addressLabel}>Pickup:</Text>
        <Text style={styles.addressText}>{order.pickupAddress}</Text>
        {order.pickupCoords && order.pickupCoords.lat && order.pickupCoords.lng && (
          <Text style={styles.coordinateText}>
            📍 {order.pickupCoords.lat.toFixed(6)}, {order.pickupCoords.lng.toFixed(6)}
          </Text>
        )}
      </View>
      
      <View style={styles.addressSection}>
        <Text style={styles.addressLabel}>Destination:</Text>
        <Text style={styles.addressText}>{order.destinationAddress}</Text>
        {order.destinationCoords && order.destinationCoords.lat && order.destinationCoords.lng && (
          <Text style={styles.coordinateText}>
            📍 {order.destinationCoords.lat.toFixed(6)}, {order.destinationCoords.lng.toFixed(6)}
          </Text>
        )}
      </View>
      
      <View style={styles.packageInfo}>
        <Text style={styles.packageLabel}>Package:</Text>
        <Text style={styles.dimensionsText}>
          <Text style={styles.highlightedNumbers}>{order.length}" × {order.width}" × {order.height}" • {order.weight} lbs</Text>
        </Text>
      </View>

      <View style={styles.customerInfo}>
        <Text style={styles.customerLabel}>Customer:</Text>
        <Text style={styles.customerText}>{order.userName}</Text>
      </View>

      {order.notes && (
        <View style={styles.notesSection}>
          <Text style={styles.notesLabel}>Notes:</Text>
          <Text style={styles.notesText}>{order.notes}</Text>
        </View>
      )}

      {/* Location Sharing Controls */}
      {order.status === 'on-the-way' && (
        <View style={styles.locationControls}>
          <View style={styles.locationStatus}>
            <Ionicons 
              name={locationSharingActive ? "location" : "location-outline"} 
              size={16} 
              color={locationSharingActive ? "#28a745" : "#666"} 
            />
            <Text style={[styles.locationStatusText, locationSharingActive && styles.locationActiveText]}>
              {locationSharingPaused 
                ? 'Location sharing paused' 
                : locationSharingActive 
                  ? 'Live location sharing active' 
                  : 'Location sharing inactive'
              }
            </Text>
          </View>

          <View style={styles.locationButtons}>
            {locationSharingActive && (
              <TouchableOpacity
                style={[styles.locationButton, locationSharingPaused ? styles.resumeButton : styles.pauseButton]}
                onPress={() => locationSharingPaused 
                  ? onResumeLocationSharing?.() 
                  : onPauseLocationSharing?.()
                }
              >
                <Ionicons 
                  name={locationSharingPaused ? "play-outline" : "pause-outline"} 
                  size={16} 
                  color="#fff" 
                />
                <Text style={styles.locationButtonText}>
                  {locationSharingPaused ? 'Resume' : 'Pause'}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.locationButton, styles.stopButton]}
              onPress={onStopLocationSharing}
            >
              <Ionicons name="stop-outline" size={16} color="#fff" />
              <Text style={styles.locationButtonText}>Stop Sharing</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.actionButtons}>
      <TouchableOpacity
          style={[styles.actionButton, startingLocationShare && styles.buttonDisabled]}
          onPress={onPress}
          disabled={startingLocationShare}
      >
        <Text style={styles.actionButtonText}>{buttonText}</Text>
      </TouchableOpacity>

        {onChatPress && (
          <TouchableOpacity
            style={[styles.actionButton, styles.secondaryButton]}
            onPress={() => onChatPress(order)}
          >
            <Ionicons name="chatbubble-outline" size={20} color="#007AFF" />
            <Text style={[styles.actionButtonText, styles.secondaryButtonText]}>Message Customer</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  priceText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  dateText: {
    fontSize: 12,
    color: '#666',
  },
  addressSection: {
    marginBottom: 8,
  },
  addressLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 2,
  },
  addressText: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  packageInfo: {
    marginVertical: 8,
    padding: 8,
    backgroundColor: '#f8f9fa',
    borderRadius: 6,
  },
  packageLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 2,
  },
  dimensionsText: {
    fontSize: 12,
    color: '#666',
  },
  highlightedNumbers: {
    fontSize: 12,
    color: '#666',
    backgroundColor: '#ffff99',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  customerInfo: {
    marginVertical: 4,
  },
  customerLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
  },
  customerText: {
    fontSize: 14,
    color: '#333',
  },
  notesSection: {
    marginTop: 8,
    padding: 8,
    backgroundColor: '#fff3cd',
    borderRadius: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#ffc107',
  },
  notesLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#856404',
    marginBottom: 2,
  },
  notesText: {
    fontSize: 13,
    color: '#856404',
    fontStyle: 'italic',
  },
  deadlineSection: {
    marginBottom: 8,
  },
  deadlineLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 2,
  },
  deadlineText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  timeSection: {
    marginBottom: 8,
  },
  timeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 2,
  },
  timeText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  actionButtons: {
    marginTop: 12,
    gap: 8,
  },
  actionButton: {
    backgroundColor: '#28a745',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#007AFF',
  },
  secondaryButtonText: {
    color: '#007AFF',
    marginLeft: 8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  locationControls: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e8ed',
  },
  locationStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationStatusText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 4,
  },
  locationActiveText: {
    color: '#28a745',
    fontWeight: '600',
  },
  locationButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 6,
  },
  pauseButton: {
    backgroundColor: '#FF9500',
  },
  resumeButton: {
    backgroundColor: '#28a745',
  },
  stopButton: {
    backgroundColor: '#dc3545',
  },
  locationButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 4,
  },
  coordinateText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
});

export default OrderCard; 