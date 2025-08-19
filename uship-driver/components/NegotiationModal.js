import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
// AddressInput no longer needed - simplified to accept only
// Firebase Functions no longer needed - simplified to accept only

const NegotiationModal = ({
  visible,
  onClose,
  order,
  currentUser,
  userProfile,
  onSubmit
}) => {
  // Use userProfile if available, otherwise fall back to currentUser
  const user = userProfile || currentUser;
  
  // Simplified - only accept functionality, no negotiation
  const [selectedBundleOrder, setSelectedBundleOrder] = useState(null); // For bundle order selection only
  const [selectedPickupDate, setSelectedPickupDate] = useState(null); // For pickup date selection - starts clear
  const [selectedPickupTime, setSelectedPickupTime] = useState(null); // For pickup time selection - starts clear
  
  // No Firebase Functions needed - simplified to accept only

  useEffect(() => {
    if (order && visible) {
      console.log('🔍 Initializing NegotiationModal with order:', order);
      // Reset all selections when modal opens
      setSelectedBundleOrder(null);
      setSelectedPickupDate(null);
      setSelectedPickupTime(null);
    }
  }, [order, visible]);

  // No form fields to update - simplified to accept only

  // No coordinates needed - simplified to accept only

  const handleSubmit = async () => {
    console.log('📝 Starting handleSubmit...');
    console.log('👤 user:', user);
    console.log('👤 currentUser:', currentUser);
    console.log('👤 userProfile:', userProfile);
    console.log('📦 order:', order);
    console.log('🎯 selectedBundleOrder:', selectedBundleOrder);
    console.log('⏰ selectedPickupTime:', selectedPickupTime);
    
    // Check if user is defined
    if (!user) {
      console.error('❌ user is undefined!');
      Alert.alert('Error', 'User information not available. Please try again.');
      return;
    }

    // Check if pickup date and time are selected
    if (!selectedPickupDate) {
      Alert.alert('Pickup Date Required', 'Please select a pickup date before accepting the order.');
      return;
    }
    
    if (!selectedPickupTime) {
      Alert.alert('Pickup Time Required', 'Please select a pickup time before accepting the order.');
      return;
    }
    
    // Simplified - only accept functionality
    const negotiationData = {
      type: 'accept', // Always accept
      pickupDate: selectedPickupDate.toISOString(), // Include selected pickup date
      pickupTime: selectedPickupTime, // Include selected pickup time
      driverInfo: {
        driverId: user.id,
        driverName: user.username,
        driverEmail: user.email
      }
    };

    console.log('📝 Created negotiationData:', negotiationData);

    // If this is a bundle, include the selected order
    if (order.isBundle) {
      if (selectedBundleOrder) {
        // Accepting individual order from bundle
        negotiationData.orderId = selectedBundleOrder.id;
        negotiationData.originalPrice = selectedBundleOrder.bidPrice;
      } else {
        // Accepting entire bundle
        negotiationData.isBundle = true;
        negotiationData.bundleOrders = order.bundleOrders;
        negotiationData.bundleInfo = {
          totalOrders: order.bundleOrders.length,
          bundleTotalPrice: order.totalPrice,
          bundleValueRatio: order.valueRatio,
          bundleExtraMin: order.extraMin
        };
      }
    } else {
      negotiationData.orderId = order.id;
      negotiationData.originalPrice = order.bidPrice;
    }

    console.log('📝 Final negotiationData:', negotiationData);
    console.log('📤 About to call onSubmit...');

    try {
      await onSubmit(negotiationData);
      console.log('✅ onSubmit completed successfully');
      onClose();
    } catch (error) {
      console.error('❌ Error submitting negotiation:', error);
      Alert.alert('Error', 'Failed to submit offer. Please try again.');
    }
  };

  // No address selection needed - simplified to accept only

  if (!order) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.closeButton}
            onPress={onClose}
          >
            <Ionicons name="close" size={24} color="#007AFF" />
          </TouchableOpacity>
          <Text style={styles.title}>
            {order?.isBundle ? 'Accept Bundle' : 'Accept Order'}
          </Text>
          <View style={styles.placeholder} />
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.orderInfo}>
            {order?.isBundle ? (
              <>
                <View style={styles.bundleHeader}>
                  <Ionicons name="cube-outline" size={24} color="#434fa8" />
                  <Text style={styles.orderTitle}>Bundle of {order.bundleOrders.length} Orders</Text>
                </View>
                <View style={styles.bundleMetrics}>
                  <View style={styles.metricItem}>
                    <Ionicons name="cash-outline" size={18} color="#10b981" />
                    <Text style={styles.bundleStats}>Total Value: ${order.totalPrice}</Text>
                  </View>
                  <View style={styles.metricItem}>
                    <Ionicons name="time-outline" size={18} color="#f59e0b" />
                    <Text style={styles.bundleStats}>Extra Time: {Math.round(order.extraMin)}min</Text>
                  </View>
                </View>
                <Text style={styles.bundleValue}>
                  Value Ratio: ${order.valueRatio.toFixed(2)}/hr
                </Text>
                
                {/* Bundle Order Selection */}
                {/* negotiationType === 'counter' && ( */}
                  <View style={styles.bundleOrderSelection}>
                    <Text style={styles.selectionTitle}>Select an order to negotiate:</Text>
                    {order.bundleOrders.map((bundledOrder, index) => (
                      <TouchableOpacity
                        key={bundledOrder.id}
                        style={[
                          styles.bundledOrderButton,
                          selectedBundleOrder?.id === bundledOrder.id && styles.selectedBundledOrder
                        ]}
                        onPress={() => setSelectedBundleOrder(bundledOrder)}
                      >
                        <View style={styles.bundledOrderContent}>
                          <View style={styles.orderNumberBadge}>
                            <Text style={styles.orderNumberText}>{index + 1}</Text>
                          </View>
                          <View style={styles.orderDetails}>
                            <Text style={styles.bundledOrderTitle}>Order #{index + 1}</Text>
                            <Text style={styles.orderDetail}>From: {bundledOrder.pickupAddress}</Text>
                            <Text style={styles.orderDetail}>To: {bundledOrder.destinationAddress}</Text>
                            <Text style={styles.orderDetail}>Price: ${bundledOrder.price || bundledOrder.bidPrice}</Text>
                          </View>
                        </View>
                        <Ionicons
                          name={selectedBundleOrder?.id === bundledOrder.id ? "checkmark-circle" : "radio-button-off"}
                          size={24}
                          color={selectedBundleOrder?.id === bundledOrder.id ? "#3b82f6" : "#94a3b8"}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                {/* ) */}
              </>
            ) : (
              <>
                <View style={styles.singleOrderHeader}>
                  <Ionicons name="document-text-outline" size={24} color="#434fa8" />
                  <Text style={styles.orderTitle}>Order Details</Text>
                </View>
                <View style={styles.orderDetailsGrid}>
                  <View style={styles.detailRow}>
                    <Ionicons name="location-outline" size={18} color="#ef4444" />
                    <Text style={styles.orderDetail}>From: {order?.pickupAddress}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Ionicons name="location" size={18} color="#10b981" />
                    <Text style={styles.orderDetail}>To: {order?.destinationAddress}</Text>
                  </View>
                  {order?.deadline && (
                    <View style={styles.detailRow}>
                      <Ionicons name="time-outline" size={18} color="#ef4444" />
                      <Text style={styles.orderDetail}>Deadline: {new Date(order.deadline).toLocaleDateString('en-US', { 
                        weekday: 'short', 
                        month: 'short', 
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}</Text>
                    </View>
                  )}
                  <View style={styles.detailRow}>
                    <Ionicons name="cube-outline" size={18} color="#f59e0b" />
                    <Text style={styles.orderDetail}>Package: {order?.length}" × {order?.width}" × {order?.height}" • {order?.weight} lbs</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Ionicons name="cash-outline" size={18} color="#10b981" />
                    <Text style={styles.orderDetail}>Customer Price: ${order?.bidPrice}</Text>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* Accept Offer Section */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Accept Offer</Text>
            
            <View style={styles.acceptOption}>
              <View style={styles.acceptIcon}>
                <Ionicons name="checkmark-circle" size={24} color="#10b981" />
              </View>
              <View style={styles.acceptContent}>
                <Text style={styles.acceptTitle}>Accept as-is</Text>
                <Text style={styles.acceptSubtitle}>
                  {order.isBundle 
                    ? `Accept entire bundle for $${order.totalPrice}`
                    : `Accept the order with current terms: $${order.bidPrice}`
                  }
                </Text>
              </View>
            </View>
          </View>

          {/* Bundle Order Selection - Only for bundles */}
          {order.isBundle && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Bundle Options</Text>
              <Text style={styles.sectionSubtitle}>
                You can accept the entire bundle or select a specific order
              </Text>
              
              <TouchableOpacity
                style={[
                  styles.bundleOption,
                  !selectedBundleOrder && styles.selectedBundleOption
                ]}
                onPress={() => setSelectedBundleOrder(null)}
              >
                <View style={styles.bundleOptionContent}>
                  <Text style={styles.bundleOptionTitle}>Accept Entire Bundle</Text>
                  <Text style={styles.bundleOptionSubtitle}>
                    {order.bundleOrders.length} orders for ${order.totalPrice}
                  </Text>
                </View>
                <Ionicons
                  name={!selectedBundleOrder ? "checkmark-circle" : "radio-button-off"}
                  size={24}
                  color={!selectedBundleOrder ? "#10b981" : "#94a3b8"}
                />
              </TouchableOpacity>

              {order.bundleOrders.map((bundledOrder, index) => (
                <TouchableOpacity
                  key={bundledOrder.id}
                  style={[
                    styles.bundleOption,
                    selectedBundleOrder?.id === bundledOrder.id && styles.selectedBundleOption
                  ]}
                  onPress={() => setSelectedBundleOrder(bundledOrder)}
                >
                  <View style={styles.bundleOptionContent}>
                    <Text style={styles.bundleOptionTitle}>Order #{index + 1}</Text>
                    <Text style={styles.bundleOptionSubtitle}>
                      ${bundledOrder.price || bundledOrder.bidPrice} • {bundledOrder.pickupAddress} → {bundledOrder.destinationAddress}
                    </Text>
                  </View>
                  <Ionicons
                    name={selectedBundleOrder?.id === bundledOrder.id ? "checkmark-circle" : "radio-button-off"}
                    size={24}
                    color={selectedBundleOrder?.id === bundledOrder.id ? "#10b981" : "#94a3b8"}
                  />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Pickup Date & Time Selection */}
          <Text style={styles.pickupTimeTitle}>Select Pickup Date & Time</Text>
          <Text style={styles.pickupTimeSubtitle}>
            When will you pick up the package?
          </Text>
          <View style={styles.pickupTimeSection}>
            
            {/* Date Selection */}
            <Text style={styles.dateSectionTitle}>Pickup Date *</Text>
            <View style={styles.datePickerContainer}>
              {(() => {
                const today = new Date();
                const deadline = order?.deadline ? new Date(order.deadline) : null;
                const maxDate = deadline || new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days from now if no deadline
                
                const dates = [];
                let currentDate = new Date(today);
                
                // Generate dates from today up to deadline or 7 days from now
                while (currentDate <= maxDate) {
                  dates.push({
                    date: new Date(currentDate),
                    label: currentDate.toLocaleDateString('en-US', { 
                      weekday: 'short', 
                      month: 'short', 
                      day: 'numeric' 
                    }),
                    isToday: currentDate.toDateString() === today.toDateString()
                  });
                  currentDate.setDate(currentDate.getDate() + 1);
                }
                
                return dates.map((dateInfo) => (
                  <TouchableOpacity
                    key={dateInfo.date.toISOString()}
                    style={[
                      styles.dateButton,
                      selectedPickupDate?.toDateString() === dateInfo.date.toDateString() && styles.selectedDateButton
                    ]}
                    onPress={() => setSelectedPickupDate(dateInfo.date)}
                  >
                    <Text style={[
                      styles.dateButtonText,
                      selectedPickupDate?.toDateString() === dateInfo.date.toDateString() && styles.selectedDateButtonText
                    ]}>
                      {dateInfo.label}
                    </Text>
                    {dateInfo.isToday && (
                      <Text style={styles.todayLabel}>Today</Text>
                    )}
                  </TouchableOpacity>
                ));
              })()}
            </View>
            
            {/* Time Selection */}
            <Text style={styles.timeSectionTitle}>Pickup Time *</Text>
            
            <View style={styles.timeSlotsGrid}>
              {[
                { id: '12-6am', label: '12 AM - 6 AM', time: '12-6am' },
                { id: '6-9am', label: '6 AM - 9 AM', time: '6-9am' },
                { id: '9-12pm', label: '9 AM - 12 PM', time: '9-12pm' },
                { id: '12-3pm', label: '12 PM - 3 PM', time: '12-3pm' },
                { id: '3-6pm', label: '3 PM - 6 PM', time: '3-6pm' },
                { id: '6-9pm', label: '6 PM - 9 PM', time: '6-9pm' },
                { id: '9-12am', label: '9 PM - 12 AM', time: '9-12am' }
              ].map((timeSlot) => (
                <TouchableOpacity
                  key={timeSlot.id}
                  style={[
                    styles.timeSlotButton,
                    selectedPickupTime === timeSlot.time && styles.selectedTimeSlot
                  ]}
                  onPress={() => setSelectedPickupTime(timeSlot.time)}
                >
                  <Text style={[
                    styles.timeSlotText,
                    selectedPickupTime === timeSlot.time && styles.selectedTimeSlotText
                  ]}>
                    {timeSlot.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Required Selection Note */}
            <View style={styles.requiredNote}>
              <Ionicons name="information-circle-outline" size={16} color="#f59e0b" />
              <Text style={styles.requiredNoteText}>
                Note: Date and time selection is required. If you need to change the pickup time after accepting, please message the customer to coordinate.
              </Text>
            </View>

          </View>
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={onClose}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.submitButton,
              (!selectedPickupDate || !selectedPickupTime) && styles.submitButtonDisabled
            ]}
            onPress={handleSubmit}
            disabled={!selectedPickupDate || !selectedPickupTime}
          >
            <Text style={[
              styles.submitButtonText,
              (!selectedPickupDate || !selectedPickupTime) && styles.submitButtonTextDisabled
            ]}>
              {order?.isBundle ? 'Accept Bundle' : 'Accept Order'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 40,
    paddingBottom: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  closeButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1e293b',
  },
  placeholder: {
    width: 40,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  orderInfo: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  orderTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 12,
  },
  orderDetail: {
    fontSize: 15,
    color: '#64748b',
    marginBottom: 6,
    lineHeight: 22,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 16,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 20,
    borderWidth: 2,
    borderColor: '#e2e8f0',
    borderRadius: 16,
    marginBottom: 16,
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  selectedOption: {
    borderColor: '#434fa8',
    backgroundColor: '#f8f9ff',
    shadowColor: '#434fa8',
    shadowOpacity: 0.1,
  },
  radioButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#cbd5e1',
    marginRight: 16,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#434fa8',
  },
  radioContent: {
    flex: 1,
  },
  radioTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 6,
  },
  radioSubtitle: {
    fontSize: 15,
    color: '#64748b',
    lineHeight: 22,
  },
  // New styles for simplified accept-only UI
  acceptOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 20,
    borderWidth: 2,
    borderColor: '#10b981',
    borderRadius: 16,
    marginBottom: 0,
    backgroundColor: '#f0fdf4',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 1,
  },
  acceptIcon: {
    marginRight: 16,
    marginTop: 2,
  },
  acceptContent: {
    flex: 1,
  },
  acceptTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 6,
  },
  acceptSubtitle: {
    fontSize: 15,
    color: '#64748b',
    lineHeight: 22,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 16,
    lineHeight: 20,
  },
  bundleOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    marginBottom: 12,
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 2,
    elevation: 1,
  },
  selectedBundleOption: {
    borderColor: '#10b981',
    backgroundColor: '#f0fdf4',
    shadowColor: '#10b981',
    shadowOpacity: 0.1,
  },
  bundleOptionContent: {
    flex: 1,
  },
  bundleOptionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 4,
  },
  bundleOptionSubtitle: {
    fontSize: 14,
    color: '#64748b',
    lineHeight: 20,
  },
  inputContainer: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 10,
  },
  textInput: {
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    backgroundColor: '#fff',
    color: '#1e293b',
  },
  input: {
    marginBottom: 20,
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#64748b',
  },
  submitButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#434fa8',
    alignItems: 'center',
    shadowColor: '#434fa8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  submitButtonDisabled: {
    backgroundColor: '#9ca3af',
    shadowOpacity: 0.1,
  },
  submitButtonTextDisabled: {
    color: '#f3f4f6',
  },
  bundleStats: {
    fontSize: 15,
    color: '#64748b',
    marginTop: 6,
    lineHeight: 22,
  },
  bundleValue: {
    fontSize: 15,
    color: '#434fa8',
    fontWeight: '600',
    marginTop: 4,
  },
  bundleOrderSelection: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  selectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 16,
  },
  bundledOrderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.02,
    shadowRadius: 4,
    elevation: 1,
  },
  selectedBundledOrder: {
    borderColor: '#434fa8',
    backgroundColor: '#f8f9ff',
  },
  bundledOrderContent: {
    flex: 1,
    marginRight: 16,
  },
  bundledOrderTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 6,
  },
  bundleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  bundleMetrics: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  metricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  orderNumberBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#f0f2ff',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  orderNumberText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#434fa8',
  },
  orderDetails: {
    flex: 1,
  },
  orderDetailsGrid: {
    marginTop: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 10,
  },
  singleOrderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  pickupTimeSection: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  pickupTimeTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 6,
    marginTop: 0,
  },
  pickupTimeSubtitle: {
    fontSize: 13,
    color: '#6b7280',
    marginBottom: 16,
    lineHeight: 18,
  },
  timeSlotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  timeSlotButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    backgroundColor: '#fff',
    minWidth: '45%',
    alignItems: 'center',
  },
  selectedTimeSlot: {
    borderColor: '#434fa8',
    backgroundColor: '#f0f4ff',
  },
  timeSlotText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#64748b',
  },
  selectedTimeSlotText: {
    color: '#434fa8',
    fontWeight: '600',
  },
  selectedTimeInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#f0fdf4',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    gap: 8,
  },
  selectedTimeInfoText: {
    fontSize: 14,
    color: '#166534',
    fontWeight: '500',
  },
  dateSectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 10,
    marginTop: 16,
  },
  timeSectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1e293b',
    marginBottom: 10,
    marginTop: 16,
  },
  datePickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  dateButton: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    backgroundColor: '#fff',
    minWidth: '30%',
    alignItems: 'center',
    position: 'relative',
  },
  selectedDateButton: {
    borderColor: '#434fa8',
    backgroundColor: '#f0f4ff',
  },
  dateButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748b',
  },
  selectedDateButtonText: {
    color: '#434fa8',
    fontWeight: '600',
  },
  todayLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: '#6b7280',
    marginTop: 2,
  },
  requiredNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 10,
    backgroundColor: '#fffbeb',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fde68a',
    marginTop: 12,
    gap: 6,
  },
  requiredNoteText: {
    fontSize: 13,
    color: '#92400e',
    fontWeight: '500',
    lineHeight: 18,
    flex: 1,
  }
});

export default NegotiationModal; 