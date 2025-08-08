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
                <Text style={styles.orderTitle}>Bundle of {order.bundleOrders.length} Orders</Text>
                <Text style={styles.bundleStats}>
                  Total Value: ${order.totalPrice} • Extra Time: {Math.round(order.extraMin)}min
                </Text>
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
                          <Text style={styles.bundledOrderTitle}>Order #{index + 1}</Text>
                          <Text style={styles.orderDetail}>From: {bundledOrder.pickupAddress}</Text>
                          <Text style={styles.orderDetail}>To: {bundledOrder.destinationAddress}</Text>
                          <Text style={styles.orderDetail}>Price: ${bundledOrder.price || bundledOrder.bidPrice}</Text>
                        </View>
                        <Ionicons
                          name={selectedBundleOrder?.id === bundledOrder.id ? "checkmark-circle" : "radio-button-off"}
                          size={24}
                          color={selectedBundleOrder?.id === bundledOrder.id ? "#007AFF" : "#666"}
                        />
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </>
            ) : (
              <>
                <Text style={styles.orderTitle}>Order #{order?.id.slice(-6)}</Text>
                <Text style={styles.orderDetail}>From: {order?.pickupAddress}</Text>
                <Text style={styles.orderDetail}>To: {order?.destinationAddress}</Text>
                <Text style={styles.orderDetail}>Package: {order?.packageDescription}</Text>
                <Text style={styles.orderDetail}>Customer Price: ${order?.bidPrice}</Text>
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
    backgroundColor: '#fff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e1e5e9',
  },
  closeButton: {
    padding: 5,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1a1a1a',
  },
  placeholder: {
    width: 34,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  orderInfo: {
    backgroundColor: '#f8f9fa',
    padding: 16,
    borderRadius: 12,
    marginTop: 20,
    marginBottom: 24,
  },
  orderTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 8,
  },
  orderDetail: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 16,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
    borderWidth: 2,
    borderColor: '#e1e5e9',
    borderRadius: 12,
    marginBottom: 12,
  },
  selectedOption: {
    borderColor: '#007AFF',
    backgroundColor: '#f0f8ff',
  },
  radioButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#ccc',
    marginRight: 12,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#007AFF',
  },
  radioContent: {
    flex: 1,
  },
  radioTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  radioSubtitle: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  inputContainer: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1a1a1a',
    marginBottom: 8,
  },
  textInput: {
    borderWidth: 1,
    borderColor: '#e1e5e9',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    backgroundColor: '#fff',
  },
  input: {
    marginBottom: 16,
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderTopWidth: 1,
    borderTopColor: '#e1e5e9',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e5e9',
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#666',
  },
  submitButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    backgroundColor: '#007AFF',
    alignItems: 'center',
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#fff',
  },
  bundleStats: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  bundleValue: {
    fontSize: 14,
    color: '#007AFF',
    fontWeight: '500',
    marginTop: 2,
  },
  bundleOrderSelection: {
    marginTop: 16,
  },
  selectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 12,
  },
  bundledOrderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    backgroundColor: '#fff',
    borderRadius: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e1e5e9',
  },
  selectedBundledOrder: {
    borderColor: '#007AFF',
    backgroundColor: '#f0f8ff',
  },
  bundledOrderContent: {
    flex: 1,
    marginRight: 12,
  },
  bundledOrderTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 4,
  }
});

export default NegotiationModal; 