import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Modal } from 'react-native';
import { formatDate, formatDeadline, getDeadlineUrgency } from '../utils/dateUtils';
import { Ionicons } from '@expo/vector-icons';
import { updateOrderStatus } from '../services/orderService';
import { startLiveLocationSharing, stopLiveLocationSharing, pauseLiveLocationSharing, resumeLiveLocationSharing } from '../services/locationService';
import { sendCompleteMessage, createOrFindConversation } from '../services/messagingService';
import { processCustomerPayment, transferFundsToDriver } from '../services/paymentService';
import { checkDriverStripeStatus } from '../utils/stripeUtils';
import LiveLocationTracker from './LiveLocationTracker';
import StripeSetupModal from './StripeSetupModal';
import RedirectMap from './RedirectMap';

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
  showOfferButton = true,
  onNavigateToProfile
}) => {
  const [showStripeModal, setShowStripeModal] = useState(false);
  const [stripeStatus, setStripeStatus] = useState(null);
  const [checkingStripe, setCheckingStripe] = useState(false);
  const [showPackageDetails, setShowPackageDetails] = useState(false);
  const [showCancellationFeeModal, setShowCancellationFeeModal] = useState(false);
  const [processingCancellationFee, setProcessingCancellationFee] = useState(false);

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

  // Check Stripe status when trying to accept an order
  const handleOrderAction = async () => {
    // Only check Stripe status for pending orders (when accepting)
    if (order.status === 'pending' && currentUser?.id) {
      setCheckingStripe(true);
      try {
        const status = await checkDriverStripeStatus(currentUser.id);
        setStripeStatus(status);
        
        console.log('🔍 Stripe account status:', status);
        
        if (!status.isConnected) {
          // Show Stripe setup modal
          setShowStripeModal(true);
          return;
        }
        
        // Also check if the account is ready for payments
        if (!status.isReadyForPayments) {
          console.log('⚠️ Stripe account connected but not ready for payments:', {
            chargesEnabled: status.chargesEnabled,
            payoutsEnabled: status.payoutsEnabled,
            detailsSubmitted: status.detailsSubmitted
          });
          
          // Show Stripe setup modal to complete account setup
          setShowStripeModal(true);
          return;
        }
      } catch (error) {
        console.error('Error checking Stripe status:', error);
        // If we can't check Stripe status, allow the order to proceed
        // but log the error for debugging
      } finally {
        setCheckingStripe(false);
      }
    }
    
    // If Stripe is connected and ready for payments, or this is not a pending order, proceed with normal action
    if (onPress) {
      onPress();
    }
  };

  const handleSetupPayment = () => {
    if (onNavigateToProfile) {
      onNavigateToProfile();
    } else {
      // Fallback: show alert with instructions
      Alert.alert(
        'Set Up Payment Account',
        'Please go to your Profile screen to set up your payment account. You can find it in the bottom navigation.',
        [{ text: 'OK' }]
      );
    }
  };

  const handleCancellationFeeRedemption = async () => {
    try {
      // Calculate cancellation fee (10% of order price)
      const cancellationFee = price * 0.1;
      
      // Show the processing modal
      setShowCancellationFeeModal(true);
      setProcessingCancellationFee(true);
      
      try {
        // Call the payment service to process cancellation fee
        if (onStatusUpdate) {
          onStatusUpdate('processing_cancellation_fee', null, true);
        }
        
        // Process the cancellation fee payment using existing payment service
        const customerPayment = await processCustomerPayment(
          order.id,
          order.userId,
          cancellationFee
        );
        
        // Transfer the cancellation fee to the driver
        const driverTransfer = await transferFundsToDriver(
          currentUser?.id,
          cancellationFee,
          order.id
        );
        
        // Update order status to mark cancellation fee as processed
        await updateOrderStatus(order.id, 'cancelled', currentUser?.id, null, true);
        
        // Close modal and reset state
        setShowCancellationFeeModal(false);
        setProcessingCancellationFee(false);
        
      } catch (error) {
        console.error('Error processing cancellation fee:', error);
        setProcessingCancellationFee(false);
        // Keep modal open to show error, user can close manually
      }
    } catch (error) {
      console.error('Error handling cancellation fee redemption:', error);
      setShowCancellationFeeModal(false);
      setProcessingCancellationFee(false);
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
            if (order.status === 'accepted' && newStatus === 'on-the-way') {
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
            size={18} 
            color={getStatusColor(order.status)} 
          />
          <Text style={[styles.statusText, { color: getStatusColor(order.status) }]}>
            {(order.status || 'pending').replace('-', ' ').toUpperCase()}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <Text style={styles.priceText}>${price.toFixed(2)}</Text>
          {deadline && (
            <View style={styles.deadlineHeader}>
              <Text style={[styles.deadlineDateText, { color: deadlineInfo?.color || '#666' }]}>
                {deadlineDate ? deadlineDate.toLocaleDateString() : 'No deadline'}
              </Text>
              <Text style={[styles.deadlineTimeText, { color: deadlineInfo?.color || '#666' }]}>
                {deadlineDate ? deadlineDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
              </Text>
            </View>
          )}
        </View>
      </View>


      
      <View style={styles.routeContainer}>
        <View style={styles.routePoint}>
          <Ionicons name="location" size={14} color="#434fa8" />
          <Text style={styles.addressText} numberOfLines={1}>
            {order.pickupAddress}
          </Text>
        </View>
        <View style={styles.routeLine} />
        <View style={styles.routePoint}>
          <Ionicons name="location" size={14} color="#28a745" />
          <Text style={styles.addressText} numberOfLines={1}>
            {order.destinationAddress}
          </Text>
        </View>
      </View>

      {/* Maps Navigation Button */}
      <RedirectMap order={order} />

      {/* Collapsible Package & Customer Details */}
      <TouchableOpacity 
        style={styles.packageHeader} 
        onPress={() => setShowPackageDetails(!showPackageDetails)}
      >
        <Ionicons name="cube-outline" size={12} color="#666" />
        <Text style={styles.packageHeaderText}>Details</Text>
        <Ionicons 
          name={showPackageDetails ? "chevron-up" : "chevron-down"} 
          size={12} 
          color="#666" 
        />
      </TouchableOpacity>

      {showPackageDetails && (
        <View style={styles.packageDetails}>
          <View style={styles.customerRow}>
            <Ionicons name="person-outline" size={12} color="#666" />
            <Text style={styles.customerText}>{order.userName || 'Customer'}</Text>
          </View>
          <View style={styles.packageRow}>
            <View style={styles.packageItem}>
              <Ionicons name="cube-outline" size={12} color="#666" />
              <Text style={styles.packageValue}>
                {length}" × {width}" × {height}"
              </Text>
            </View>
            <View style={styles.packageItem}>
              <Ionicons name="scale-outline" size={12} color="#666" />
              <Text style={styles.packageValue}>{weight} lbs</Text>
            </View>
          </View>
          {order.notes && (
            <View style={styles.notesRow}>
              <Ionicons name="document-text-outline" size={12} color="#666" />
              <Text style={styles.notesText} numberOfLines={2}>{order.notes}</Text>
            </View>
          )}
        </View>
      )}

      {/* Bundle Information */}
      {bundleMetrics && order.bundleInfo?.type === 'bundle' && (
        <View style={styles.bundleInfo}>
          <Text style={styles.bundleStats}>
            Total: {bundleMetrics.totalPriceText} • Extra: {bundleMetrics.extraMinText}
          </Text>
          <Text style={styles.valueRatio}>
            {bundleMetrics.valueRatioText}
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
                  color={locationSharingPaused ? "#10b981" : "#f59e0b"} 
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

      {/* Action Buttons Container - Both buttons on same line */}
      <View style={styles.actionButtonsContainer}>
        {/* Message Customer Button - Left Half */}
        {onChatPress && order.status !== 'cancelled' && (
          <TouchableOpacity
            style={styles.messageButtonHalf}
            onPress={() => onChatPress({
              orderId: order.id,
              conversationId: null,
              otherUserName: order.userName || 'Customer'
            })}
            disabled={processingPayment}
          >
            <Ionicons name="chatbubble-outline" size={16} color="#434fa8" style={{ marginRight: 6 }} />
            <Text style={styles.messageButtonText}>Message Customer</Text>
          </TouchableOpacity>
        )}

        {/* Main Action Button - Right Half */}
        {showOfferButton && onPress && order.status !== 'cancelled' && (
          <TouchableOpacity
            style={[
              styles.actionButtonHalf,
              (order.status === 'delivered' || startingLocationShare || processingPayment) && styles.buttonDisabled
            ]}
            onPress={handleOrderAction}
            disabled={order.status === 'delivered' || startingLocationShare || processingPayment || checkingStripe}
          >
            {checkingStripe ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={[styles.actionButtonText, styles.loadingText]}>Checking Stripe...</Text>
              </View>
            ) : (
              <>
                {startingLocationShare || processingPayment ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={[styles.actionButtonText, styles.loadingText]}>{buttonText}</Text>
                  </View>
                ) : (
                  <Text style={styles.actionButtonText}>{buttonText}</Text>
                )}
              </>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* Cancellation Fee Redemption Button */}
      {order.status === 'cancelled' && (
        <TouchableOpacity
          style={[styles.actionButton, styles.cancellationFeeButton]}
          onPress={handleCancellationFeeRedemption}
          disabled={processingPayment}
        >
          {processingPayment ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#fff" />
              <Text style={[styles.actionButtonText, styles.loadingText]}>Processing...</Text>
            </View>
          ) : (
            <Text style={styles.actionButtonText}>Redeem Cancellation Fee</Text>
          )}
        </TouchableOpacity>
      )}

      {showStripeModal && stripeStatus && (
        <StripeSetupModal
          visible={showStripeModal}
          onClose={() => setShowStripeModal(false)}
          stripeStatus={stripeStatus}
          onSetupPayment={handleSetupPayment}
        />
      )}

      {/* Cancellation Fee Processing Modal */}
      <Modal
        visible={showCancellationFeeModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => {
          if (!processingCancellationFee) {
            setShowCancellationFeeModal(false);
          }
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleContainer}>
                <Ionicons name="card-outline" size={24} color="#434fa8" />
                <Text style={styles.modalTitle}>Cancellation Fee</Text>
              </View>
            </View>
            
            {/* Fee Information */}
            <View style={styles.feeInfoContainer}>
              <View style={styles.feeRow}>
                <Ionicons name="information-circle-outline" size={20} color="#434fa8" />
                <Text style={styles.feeInfoText}>
                  Cancellation fee is 10% of order value
                </Text>
              </View>
              <View style={styles.feeAmountContainer}>
                <Text style={styles.feeAmountLabel}>Fee Amount:</Text>
                <Text style={styles.feeAmountValue}>
                  ${(price * 0.1).toFixed(2)}
                </Text>
              </View>
            </View>
            
            <View style={styles.modalContent}>
              {processingCancellationFee ? (
                <View style={styles.modalLoadingContainer}>
                  <ActivityIndicator size="large" color="#434fa8" />
                  <Text style={styles.modalLoadingText}>Processing payment...</Text>
                  <Text style={styles.modalLoadingSubtext}>
                    Please wait while we process your cancellation fee
                  </Text>
                </View>
              ) : (
                <View style={styles.errorContainer}>
                  <Ionicons name="alert-circle-outline" size={48} color="#ef4444" />
                  <Text style={styles.errorTitle}>Payment Failed</Text>
                  <Text style={styles.errorText}>
                    There was an error processing your cancellation fee. Please try again.
                  </Text>
                  <TouchableOpacity
                    style={styles.errorButton}
                    onPress={() => setShowCancellationFeeModal(false)}
                  >
                    <Text style={styles.errorButtonText}>Close</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 12,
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
    marginBottom: 10,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 13,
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
  deadlineHeader: {
    alignItems: 'flex-end',
  },
  deadlineDateText: {
    fontSize: 11,
    color: '#666',
    fontWeight: '500',
  },
  deadlineTimeText: {
    fontSize: 10,
    color: '#666',
  },
  routeContainer: {
    marginBottom: 12,
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 3,
  },
  routeLine: {
    width: 2,
    height: 16,
    backgroundColor: '#434fa8',
    marginLeft: 7,
  },
  packageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    marginBottom: 4,
    gap: 6,
  },
  packageHeaderText: {
    fontSize: 11,
    color: '#666',
    fontWeight: '500',
    flex: 1,
  },
  packageDetails: {
    marginBottom: 16,
    paddingLeft: 18,
  },
  customerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  customerText: {
    fontSize: 11,
    color: '#333',
    marginLeft: 6,
    fontWeight: '500',
  },
  packageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 12,
  },
  packageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  packageValue: {
    fontSize: 10,
    fontWeight: '500',
    color: '#333',
    marginLeft: 6,
  },
  notesRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e1e8ed',
  },
  notesText: {
    flex: 1,
    fontSize: 11,
    color: '#333',
    marginLeft: 6,
    lineHeight: 16,
  },

  addressText: {
    fontSize: 13,
    color: '#1e293b',
    marginLeft: 8,
    flex: 1,
    fontWeight: '500',
  },



  locationControls: {
    marginTop: 10,
    padding: 10,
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
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    minWidth: 80,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
    borderWidth: 1,
  },
  pauseButton: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
  },
  resumeButton: {
    backgroundColor: '#d1fae5',
    borderColor: '#10b981',
  },
  locationButtonText: {
    color: '#1f2937',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  locationTrackerContainer: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e1e8ed',
    paddingTop: 10,
  },
  actionButton: {
    backgroundColor: '#28a745',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  cancellationFeeButton: {
    backgroundColor: '#f59e0b', // Orange color for cancellation fee
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  bundleInfo: {
    backgroundColor: '#f8f9fa',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
  },
  bundleStats: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  valueRatio: {
    fontSize: 12,
    color: '#434fa8',
    fontWeight: '500',
  },
  progressContainer: {
    backgroundColor: '#f8f9fa',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginBottom: 10,
  },
  progressText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginLeft: 8,
  },
  compactInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  deadlineInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 8,
    borderRadius: 8,
  },
  timeInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 8,
    borderRadius: 8,
  },
  packageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 20,
    width: '90%',
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  modalTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
  },
  feeInfoContainer: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  feeInfoText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
    lineHeight: 20,
  },
  feeAmountContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 8,
  },
  feeAmountLabel: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  feeAmountValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#434fa8',
  },
  modalContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    alignItems: 'center',
  },
  modalLoadingContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  modalLoadingText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginTop: 16,
    marginBottom: 8,
  },
  modalLoadingSubtext: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 20,
  },
  errorContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ef4444',
    marginTop: 16,
    marginBottom: 8,
  },
  errorText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  errorButton: {
    backgroundColor: '#ef4444',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  errorButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  // Side-by-side button container
  actionButtonsContainer: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  // Left third button (Message Customer)
  messageButtonHalf: {
    backgroundColor: '#f3f4f6', // Grey background
    flex: 1, // Takes up 1/3 of the width
    paddingVertical: 10,
    paddingHorizontal: 8,
    paddingLeft: 16, // Extra left padding to shift content right
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb', // Light grey border for definition
  },
  // Right two-thirds button (Package Picked Up, Complete Delivery, etc.)
  actionButtonHalf: {
    backgroundColor: '#434fa8', // Company blue background
    flex: 2, // Takes up 2/3 of the width
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  messageButton: {
    backgroundColor: '#f3f4f6', // Grey background
    marginTop: 8, // Add space between action button and message button
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb', // Light grey border for definition
  },
  messageButtonText: {
    color: '#434fa8', // Company blue text color
    fontSize: 14,
    fontWeight: 'bold',
  },
});

export default OrderCard; 