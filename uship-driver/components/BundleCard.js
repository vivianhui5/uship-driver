import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Dimensions
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OrderCard from './OrderCard';

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function BundleCard({ bundle, onPress }) {
  const {
    packages,
    totalPrice = 0,
    extraMin = 0,
    valueRatio = 0,
    type
  } = bundle || {};

  const isBundle = type === 'bundle';
  const safeValueRatio = Number(valueRatio) || 0;
  const safeExtraMin = Number(extraMin) || 0;
  const formattedValueRatio = safeValueRatio.toFixed(2);
  const formattedExtraMin = Math.round(safeExtraMin);

  const handlePress = () => {
    if (isBundle) {
      // For bundles, create a proper bundle object with all required fields
      const bundleData = {
        id: `bundle-${packages[0].id}`, // Create a unique ID for the bundle
        isBundle: true,
        bundleOrders: packages,
        totalPrice: Number(totalPrice || 0),
        extraMin: Number(extraMin || 0),
        valueRatio: Number(valueRatio || 0),
        type: 'bundle',
        // Use first order's addresses as default for the bundle
        pickupAddress: packages[0].pickupAddress,
        destinationAddress: packages[0].destinationAddress,
        bidPrice: Number(totalPrice || 0) // Use total price as the bid price for bundles
      };
      onPress(bundleData);
    } else {
      // For individual orders, pass the order directly
      onPress(packages[0]);
    }
  };

  // If no bundle or packages, don't render anything
  if (!bundle || !packages || packages.length === 0) {
    return null;
  }

  return (
    <View
      style={[
        styles.container,
        isBundle ? styles.bundleContainer : styles.individualContainer
      ]}
    >
      {/* Header Section */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[
            styles.typeIndicator,
            isBundle ? styles.bundleIndicator : styles.individualIndicator
          ]}>
            <Ionicons
              name={isBundle ? "cube-outline" : "cube"}
              size={20}
              color={isBundle ? "#007AFF" : "#28a745"}
            />
          </View>
          <View>
            <Text style={styles.typeText}>
              {isBundle ? `Bundle (${packages.length} Orders)` : 'Single Order'}
            </Text>
            <Text style={styles.valueText}>
              ${Number(totalPrice || 0).toFixed(2)} • {formattedExtraMin} min detour
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.valueRatioContainer}>
            <Text style={styles.valueRatioText}>
              ${formattedValueRatio}/hr
            </Text>
            <Text style={styles.valueRatioLabel}>value ratio</Text>
          </View>
        </View>
      </View>

      {/* Orders Section */}
      <ScrollView
        horizontal={isBundle}
        showsHorizontalScrollIndicator={true}
        pagingEnabled={isBundle}
        contentContainerStyle={styles.ordersContainer}
      >
        {packages.map((order, index) => (
          <View
            key={order.id}
            style={[
              styles.orderWrapper,
              isBundle && index < packages.length - 1 && styles.orderSpacing
            ]}
          >
            <OrderCard
              order={order}
              isInBundle={isBundle}
              orderIndex={index + 1}
              totalOrders={packages.length}
              showOfferButton={false}
            />
          </View>
        ))}
      </ScrollView>

      {/* Bundle Action Button */}
      <TouchableOpacity
        style={styles.actionButton}
        onPress={handlePress}
      >
        <Text style={styles.actionButtonText}>
          {isBundle ? 'Make Bundle Offer' : 'Make Offer'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  bundleContainer: {
    borderColor: '#007AFF',
    borderWidth: 1,
  },
  individualContainer: {
    borderColor: '#28a745',
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  typeIndicator: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  bundleIndicator: {
    backgroundColor: '#F0F7FF',
  },
  individualIndicator: {
    backgroundColor: '#F0FFF4',
  },
  typeText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 4,
  },
  valueText: {
    fontSize: 14,
    color: '#666',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  valueRatioContainer: {
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 8,
    borderRadius: 8,
  },
  valueRatioText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
  },
  valueRatioLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  ordersContainer: {
    flexDirection: 'row',
  },
  orderWrapper: {
    flex: 1,
    width: SCREEN_WIDTH - 72, // Screen width minus container padding and list padding
  },
  orderSpacing: {
    marginRight: 16,
  },
  actionButton: {
    backgroundColor: '#007AFF',
    borderRadius: 8,
    padding: 12,
    alignItems: 'center',
    marginTop: 16,
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
}); 