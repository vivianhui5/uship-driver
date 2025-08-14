import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { formatDate, formatDeadline, getDeadlineUrgency } from '../utils/dateUtils';
import { Ionicons } from '@expo/vector-icons';
import { updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';
import LiveLocationTracker from './LiveLocationTracker';

const OrderCard = ({ 
  order, 
  onPress, 
  buttonText = "Accept Order",
  showDistance = false,
  onChatPress,
  currentUser,
  onStatusUpdate,
  locationSharingActive,
  locationSharingPaused,
  startingLocationShare,
  processingPayment = false,
  onPauseLocationSharing,
  onResumeLocationSharing,
  onStopLocationSharing,
  style = {},
  isInBundle = false,
  orderIndex,
  totalOrders,
  showOfferButton = true
}) => {
  if (!order) {
    console.log('⚠️ OrderCard received null order');
    return null;
  }

  // Add proper null checks and default values for all numerical fields
  const price = Number(order.price || order.bidPrice || 0);
  const length = Number(order.length || 0);
  const width = Number(order.width || 0);
  const height = Number(order.height || 0);
  const weight = Number(order.weight || 0);
  const extraTime = Number(order.extraTime ?? 0);
  
  const deadline = order.deadline?.toDate?.() || order.deadline;
  const createdAt = order.createdAt?.toDate?.() || order.createdAt;

  const deadlineDate = deadline ? new Date(deadline) : null;
  const deadlineInfo = deadline ? getDeadlineUrgency(deadlineDate) : null;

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

  const getStatusColor = (status) => {
    switch (status) {
      case 'pending':
        return '#FFA500';
      case 'accepted':
        return '#28a745';
      case 'on-the-way':
        return '#434fa8';
      case 'delivered':
        return '#6c757d';
      default:
        return '#6c757d';
    }
  };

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
      default:
        return 'help-circle-outline';
    }
  };

  // Format bundle metrics with null checks
  const getBundleMetrics = () => {
    if (!order.bundleInfo) return null;

    const { valueRatio = 0, extraMin = 0, totalPrice = price } = order.bundleInfo || {};
    return {
      valueRatioText: `$${Number(valueRatio).toFixed(2)}/min`,
      extraMinText: `${Math.round(Number(extraMin))} min`,
      totalPriceText: `$${Number(totalPrice).toFixed(2)}`
    };
  };

  const bundleMetrics = getBundleMetrics();

  return (
    <View style={[styles.orderCard, style]}>
      {/* Order Progress (if in bundle) */}
      {isInBundle && (
        <View style={styles.progressContainer}>
          <Text style={styles.progressText}>
            Order {orderIndex} of {totalOrders}
          </Text>
        </View>
      )}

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
          <Text style={styles.priceText}>${price.toFixed(2)}</Text>
          <Text style={styles.dateText}>
            {formatDate(createdAt)}
          </Text>
        </View>
      </View>
      
      <View style={styles.routeContainer}>
        <View style={styles.routePoint}>
          <Ionicons name="location" size={16} color="#434fa8" />
          <Text style={styles.addressText} numberOfLines={1}>
            {order.pickupAddress}
          </Text>
        </View>
        <View style={styles.routeLine} />
        <View style={styles.routePoint}>
          <Ionicons name="location" size={16} color="#28a745" />
          <Text style={styles.addressText} numberOfLines={1}>
            {order.destinationAddress}
          </Text>
        </View>
      </View>

      {(extraTime !== 0 || extraTime === -1) && extraTime < 999999 && (
        <View style={styles.timeSection}>
          <Text style={styles.timeLabel}>Extra Driving Time:</Text>
          <Text style={[styles.timeText, { 
            color: extraTime === -1 
              ? '#6b7280' 
              : extraTime <= 15 
                ? '#28a745' 
                : extraTime <= 30 
                  ? '#FFA500' 
                  : '#dc3545' 
          }]}>
            {extraTime === -1 
              ? 'N/A - Enter route' 
              : extraTime > 0 
                ? `+${Math.round(extraTime)} min`
                : 'No detour'
            }
          </Text>
        </View>
      )}

      <View style={styles.customerSection}>
        <View style={styles.customerInfo}>
          
          <Ionicons name="person-outline" size={16} color="#666" />
          <Text style={styles.customerText}>{order.userName || 'Customer'}</Text>
        </View>
      </View>

      {deadline && (
        <View style={styles.deadlineSection}>
          <View style={styles.deadlineContainer}>
            <Ionicons name="time-outline" size={20} color="#666" />
            <Text style={[styles.deadlineText, { color: deadlineInfo?.color || '#666' }]}>
              {formatDeadline(deadlineDate)} {deadlineInfo?.text ? `(${deadlineInfo.text})` : ''}
            </Text>
          </View>
        </View>
      )}

      <View style={styles.packageSection}>
        <Text style={styles.sectionTitle}>Package Information</Text>
        <View style={styles.packageGrid}>
          <View style={styles.packageItem}>
            <Ionicons name="cube-outline" size={20} color="#666" />
            <Text style={styles.packageLabel}>Dimensions</Text>
            <Text style={styles.packageValue}>
              {length}" × {width}" × {height}"
            </Text>
          </View>
          <View style={styles.packageItem}>
            <Ionicons name="scale-outline" size={20} color="#666" />
            <Text style={styles.packageLabel}>Weight</Text>
            <Text style={styles.packageValue}>{weight} lbs</Text>
          </View>
        </View>
      </View>

      {order.notes && (
        <View style={styles.notesSection}>
          <Text style={styles.sectionTitle}>Notes</Text>
          <View style={styles.notesContainer}>
            <Ionicons name="document-text-outline" size={20} color="#666" />
            <Text style={styles.notesText}>{order.notes}</Text>
          </View>
        </View>
      )}

      {/* Bundle Information */}
      {bundleMetrics && order.bundleInfo?.type === 'bundle' && (
        <View style={styles.bundleInfo}>
          <Text style={styles.bundleStats}>
            Total Value: {bundleMetrics.totalPriceText} • 
            Extra Time: {bundleMetrics.extraMinText}
          </Text>
          <Text style={styles.valueRatio}>
            Value Ratio: {bundleMetrics.valueRatioText}
          </Text>
        </View>
      )}

      {/* Location Sharing Controls */}
      {order.status === 'on-the-way' && (
        <View style={styles.locationControls}>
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
          </View>

          {locationSharingActive && (
            <View style={styles.locationTrackerContainer}>
              <LiveLocationTracker
                orderId={order.id}
                destinationCoords={order.destinationCoords}
                compact={true}
                isPaused={locationSharingPaused}
              />
            </View>
          )}
        </View>
      )}

      {/* Only show the action button if showOfferButton is true */}
      {showOfferButton && onPress && (
        <TouchableOpacity
          style={[
            styles.actionButton,
            (order.status === 'delivered' || startingLocationShare || processingPayment) && styles.buttonDisabled
          ]}
          onPress={onPress}
          disabled={order.status === 'delivered' || startingLocationShare || processingPayment}
        >
          <Text style={styles.actionButtonText}>{buttonText}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 6,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priceText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#434fa8',
  },
  dateText: {
    fontSize: 12,
    color: '#666',
  },
  routeContainer: {
    marginBottom: 16,
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  routeLine: {
    width: 2,
    height: 20,
    backgroundColor: '#434fa8',
    marginLeft: 7,
  },
  addressText: {
    fontSize: 14,
    color: '#1e293b',
    marginLeft: 8,
    flex: 1,
    fontWeight: '500',
  },
  customerSection: {
    marginBottom: 12,
  },
  customerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 8,
    borderRadius: 8,
  },
  customerText: {
    fontSize: 14,
    color: '#333',
    marginLeft: 8,
  },
  deadlineSection: {
    marginBottom: 12,
  },
  deadlineContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 8,
  },
  deadlineText: {
    fontSize: 16,
    color: '#333',
    marginLeft: 12,
  },
  timeSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  timeLabel: {
    fontSize: 14,
    color: '#666',
  },
  timeText: {
    fontSize: 14,
    fontWeight: '500',
  },
  packageSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  packageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
  },
  packageItem: {
    width: '50%',
    padding: 8,
    alignItems: 'center',
  },
  packageLabel: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
    marginBottom: 4,
  },
  packageValue: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
    textAlign: 'center',
  },
  notesSection: {
    marginBottom: 16,
  },
  notesContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 8,
  },
  notesText: {
    flex: 1,
    fontSize: 16,
    color: '#333',
    marginLeft: 12,
    lineHeight: 24,
  },
  locationControls: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e8ed',
  },
  locationButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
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
  locationButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 4,
  },
  locationTrackerContainer: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e1e8ed',
    paddingTop: 12,
  },
  actionButtons: {
    marginTop: 16,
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
    borderColor: '#434fa8',
  },
  secondaryButtonText: {
    color: '#434fa8',
    marginLeft: 8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  bundleInfo: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  bundleType: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  bundleStats: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  valueRatio: {
    fontSize: 14,
    color: '#434fa8',
    fontWeight: '500',
  },
  progressContainer: {
    backgroundColor: '#f8f9fa',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginBottom: 12,
  },
  progressText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
});

export default OrderCard; 