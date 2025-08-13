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
import AddressInput from './AddressInput';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';

const NegotiationModal = ({
  visible,
  onClose,
  order,
  currentUser,
  onSubmit
}) => {
  const [negotiationType, setNegotiationType] = useState('accept'); // 'accept' or 'counter'
  const [selectedBundleOrder, setSelectedBundleOrder] = useState(null); // For bundle negotiations
  const [pickupAddress, setPickupAddress] = useState('');
  const [destinationAddress, setDestinationAddress] = useState('');
  const [proposedPrice, setProposedPrice] = useState('');
  const [pickupCoords, setPickupCoords] = useState(null);
  const [destinationCoords, setDestinationCoords] = useState(null);
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);

  useEffect(() => {
    if (order && visible) {
      console.log('🔍 Initializing NegotiationModal with order:', order);
      // Reset selected bundle order when modal opens
      setSelectedBundleOrder(null);
      setNegotiationType('accept');
      
      // For bundles, don't pre-populate fields until an order is selected
      if (!order.isBundle) {
        setPickupAddress(order.pickupAddress || '');
        setDestinationAddress(order.destinationAddress || '');
        setProposedPrice(order.bidPrice?.toString() || '');
        fetchCoordinates(order.pickupAddress, 'pickup');
        fetchCoordinates(order.destinationAddress, 'destination');
      }
    }
  }, [order, visible]);

  // Update form when a bundle order is selected
  useEffect(() => {
    if (selectedBundleOrder) {
      setPickupAddress(selectedBundleOrder.pickupAddress || '');
      setDestinationAddress(selectedBundleOrder.destinationAddress || '');
      setProposedPrice(selectedBundleOrder.bidPrice?.toString() || '');
      fetchCoordinates(selectedBundleOrder.pickupAddress, 'pickup');
      fetchCoordinates(selectedBundleOrder.destinationAddress, 'destination');
    }
  }, [selectedBundleOrder]);

  const fetchCoordinates = async (address, type) => {
    if (!address) return;
    
    try {
      // Use secure Cloud Function instead of direct API call
      const geocodeAddress = httpsCallable(functions, 'geocodeAddress');
      const result = await geocodeAddress({ address });
      
      if (result.data.success && result.data.coordinates) {
        const coords = {
          lat: result.data.coordinates.lat,
          lng: result.data.coordinates.lng
        };
        console.log(`📍 Fetched coordinates for ${type} via Cloud Function:`, coords);
        if (type === 'pickup') {
          setPickupCoords(coords);
        } else {
          setDestinationCoords(coords);
        }
      }
    } catch (error) {
      console.error(`Error fetching coordinates for ${type}:`, error);
    }
  };

  const handleSubmit = async () => {
    console.log('📝 Starting handleSubmit...');
    
    if (order.isBundle && !selectedBundleOrder && negotiationType === 'counter') {
      Alert.alert('Error', 'Please select an order from the bundle to negotiate');
      return;
    }

    if (negotiationType === 'counter') {
      // Validate required fields for counter-offer
      if (!pickupAddress) {
        Alert.alert('Error', 'Please select a pickup address from the suggestions');
        return;
      }
      if (!destinationAddress) {
        Alert.alert('Error', 'Please select a destination address from the suggestions');
        return;
      }
      if (!proposedPrice.trim()) {
        Alert.alert('Error', 'Please enter a proposed price');
        return;
      }
      
      const price = parseFloat(proposedPrice);
      if (isNaN(price) || price <= 0) {
        Alert.alert('Error', 'Please enter a valid price');
        return;
      }

      if (!pickupCoords?.lat || !pickupCoords?.lng || !destinationCoords?.lat || !destinationCoords?.lng) {
        Alert.alert('Error', 'Please select valid addresses from the suggestions');
        return;
      }
    }

    const negotiationData = {
      type: negotiationType,
      pickupAddress: pickupAddress,
      destinationAddress: destinationAddress,
      pickupCoords: pickupCoords,
      destinationCoords: destinationCoords,
      proposedPrice: negotiationType === 'counter' ? parseFloat(proposedPrice) : (selectedBundleOrder?.bidPrice || order.bidPrice),
      driverInfo: {
        driverId: currentUser.id,
        driverName: currentUser.username,
        driverEmail: currentUser.email
      }
    };

    // If this is a bundle negotiation, include the selected order
    if (order.isBundle) {
      if (negotiationType === 'accept') {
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
        // For counter-offers, only include the selected order
        negotiationData.orderId = selectedBundleOrder.id;
        negotiationData.originalPrice = selectedBundleOrder.bidPrice;
      }
    } else {
      negotiationData.orderId = order.id;
      negotiationData.originalPrice = order.bidPrice;
    }

    try {
      await onSubmit(negotiationData);
      onClose();
    } catch (error) {
      console.error('Error submitting negotiation:', error);
      Alert.alert('Error', 'Failed to submit negotiation. Please try again.');
    }
  };

  const handleAddressSelect = (address, type) => {
    const formattedAddress = address.formatted_address || address.display_name;
    const coords = {
      lat: address.geometry?.location?.lat || address.lat || 0,
      lng: address.geometry?.location?.lng || address.lon || 0
    };
    
    if (type === 'pickup') {
      setPickupAddress(formattedAddress);
      setPickupCoords(coords);
    } else {
      setDestinationAddress(formattedAddress);
      setDestinationCoords(coords);
    }
  };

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
            {order?.isBundle ? 'Bundle Offer' : 'Make Offer'}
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
                {negotiationType === 'counter' && (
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
                )}
              </>
            ) : (
              <>
                <View style={styles.singleOrderHeader}>
                  <Ionicons name="document-text-outline" size={24} color="#434fa8" />
                  <Text style={styles.orderTitle}>Order #{order?.id.slice(-6)}</Text>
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
                  <View style={styles.detailRow}>
                    <Ionicons name="cube-outline" size={18} color="#f59e0b" />
                    <Text style={styles.orderDetail}>Package: {order?.packageDescription}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Ionicons name="cash-outline" size={18} color="#10b981" />
                    <Text style={styles.orderDetail}>Customer Price: ${order?.bidPrice}</Text>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* Negotiation Type Selection */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your Offer</Text>
            
            <TouchableOpacity
              style={[
                styles.radioOption,
                negotiationType === 'accept' && styles.selectedOption
              ]}
              onPress={() => {
                setNegotiationType('accept');
                setSelectedBundleOrder(null);
              }}
            >
              <View style={styles.radioButton}>
                {negotiationType === 'accept' && <View style={styles.radioSelected} />}
              </View>
              <View style={styles.radioContent}>
                <Text style={styles.radioTitle}>Accept as-is</Text>
                <Text style={styles.radioSubtitle}>
                  {order.isBundle 
                    ? `Accept entire bundle for $${order.totalPrice}`
                    : `Accept the order with current terms: $${order.bidPrice}`
                  }
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.radioOption,
                negotiationType === 'counter' && styles.selectedOption
              ]}
              onPress={() => setNegotiationType('counter')}
            >
              <View style={styles.radioButton}>
                {negotiationType === 'counter' && <View style={styles.radioSelected} />}
              </View>
              <View style={styles.radioContent}>
                <Text style={styles.radioTitle}>Make counter-offer</Text>
                <Text style={styles.radioSubtitle}>
                  {order.isBundle 
                    ? 'Select an order from the bundle to negotiate individually'
                    : 'Propose changes to pickup, destination, or price'
                  }
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Counter-offer Details */}
          {negotiationType === 'counter' && (!order.isBundle || selectedBundleOrder) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Counter-offer Details</Text>
              
              <AddressInput
                label="Pickup Address"
                placeholder="Enter pickup address"
                value={pickupAddress}
                onChangeText={setPickupAddress}
                onSelectAddress={(address) => handleAddressSelect(address, 'pickup')}
                style={styles.input}
                required
              />

              <AddressInput
                label="Destination Address"
                placeholder="Enter destination address"
                value={destinationAddress}
                onChangeText={setDestinationAddress}
                onSelectAddress={(address) => handleAddressSelect(address, 'destination')}
                style={styles.input}
                required
              />

              <View style={styles.inputContainer}>
                <Text style={styles.inputLabel}>Proposed Price *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Enter your price"
                  value={proposedPrice}
                  onChangeText={setProposedPrice}
                  keyboardType="numeric"
                />
              </View>
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={onClose}
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.submitButton}
            onPress={handleSubmit}
          >
            <Text style={styles.submitButtonText}>
              {negotiationType === 'accept' 
                ? (order?.isBundle ? 'Accept Bundle' : 'Accept Order')
                : 'Send Counter-Offer'
              }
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
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 24,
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
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  orderInfo: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 16,
    marginBottom: 24,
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
    marginBottom: 28,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 20,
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
    paddingHorizontal: 24,
    paddingVertical: 24,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    gap: 16,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 16,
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
    paddingVertical: 16,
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
    marginTop: 20,
    paddingTop: 20,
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
  }
});

export default NegotiationModal; 