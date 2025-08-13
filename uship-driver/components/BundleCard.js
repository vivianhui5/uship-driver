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
    <TouchableOpacity
      style={[
        styles.container,
        isBundle ? styles.bundleContainer : styles.individualContainer
      ]}
      onPress={handlePress}
      activeOpacity={0.9}
    >
      {/* Priority 1: Value Ratio & Price */}
      <View style={styles.prioritySection}>
        <View style={styles.valueRatioContainer}>
          <Text style={styles.valueRatioText}>
            ${formattedValueRatio}/hr
          </Text>
          <Text style={styles.valueRatioLabel}>Value Ratio</Text>
        </View>
        <View style={styles.priceContainer}>
          <Text style={styles.priceText}>
            ${Number(totalPrice || 0).toFixed(2)}
          </Text>
          <Text style={styles.priceLabel}>Total Price</Text>
        </View>
      </View>

      {/* Priority 2: Detour Time */}
      <View style={styles.detourSection}>
        <View style={styles.detourContainer}>
          <Ionicons name="time-outline" size={18} color="#f59e0b" />
          <Text style={styles.detourText}>
            +{formattedExtraMin} min detour
          </Text>
        </View>
      </View>

      {/* Priority 3: Location Information */}
      <View style={styles.locationSection}>
        <View style={styles.locationHeader}>
          <Ionicons name="location-outline" size={18} color="#434fa8" />
          <Text style={styles.locationTitle}>Route</Text>
        </View>
        <View style={styles.routeInfo}>
          <View style={styles.routePoint}>
            <View style={styles.routeDot} />
            <Text style={styles.routeText} numberOfLines={1}>
              {packages[0]?.pickupAddress || 'Pickup location'}
            </Text>
          </View>
          <View style={styles.routeLine} />
          <View style={styles.routePoint}>
            <View style={styles.routeDot} />
            <Text style={styles.routeText} numberOfLines={1}>
              {packages[0]?.destinationAddress || 'Destination'}
            </Text>
          </View>
        </View>
      </View>

      {/* Priority 4: Package Details & Customer Info */}
      <View style={styles.detailsSection}>
        <View style={styles.detailRow}>
          <View style={styles.detailItem}>
            <Ionicons name="cube-outline" size={16} color="#434fa8" />
            <Text style={styles.detailText}>
              {isBundle ? `${packages.length} Orders` : 'Single Order'}
            </Text>
          </View>
          {packages[0]?.packageDescription && (
            <View style={styles.detailItem}>
              <Ionicons name="package-outline" size={16} color="#8b5cf6" />
              <Text style={styles.detailText} numberOfLines={1}>
                {packages[0].packageDescription}
              </Text>
            </View>
          )}
        </View>
        
        {/* Customer Info */}
        {packages[0]?.customerName && (
          <View style={styles.customerInfo}>
            <Ionicons name="person-outline" size={16} color="#64748b" />
            <Text style={styles.customerText}>
              {packages[0].customerName}
            </Text>
          </View>
        )}
        
        {/* Deadline */}
        {packages[0]?.deadline && (
          <View style={styles.deadlineInfo}>
            <Ionicons name="time-outline" size={16} color="#ef4444" />
            <Text style={styles.deadlineText}>
              Due: {new Date(packages[0].deadline.toDate ? packages[0].deadline.toDate() : packages[0].deadline).toLocaleDateString()}
            </Text>
          </View>
        )}
      </View>

      {/* Action Button */}
      <View style={styles.actionSection}>
        <Text style={styles.actionButtonText}>
          {isBundle ? 'Make Bundle Offer' : 'Make Offer'}
        </Text>
        <Ionicons name="arrow-forward" size={18} color="#fff" />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    borderRadius: 16,
    marginBottom: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  bundleContainer: {
    borderColor: '#434fa8',
    borderWidth: 1.5,
  },
  individualContainer: {
    borderColor: '#28a745',
    borderWidth: 1.5,
  },
  prioritySection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  valueRatioContainer: {
    alignItems: 'center',
    backgroundColor: '#f0f2ff',
    padding: 12,
    borderRadius: 12,
    flex: 1,
    marginRight: 12,
  },
  valueRatioText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#434fa8',
  },
  valueRatioLabel: {
    fontSize: 12,
    color: '#434fa8',
    marginTop: 4,
    fontWeight: '500',
  },
  priceContainer: {
    alignItems: 'center',
    backgroundColor: '#f0f9ff',
    padding: 12,
    borderRadius: 12,
    flex: 1,
  },
  priceText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0ea5e9',
  },
  priceLabel: {
    fontSize: 12,
    color: '#0ea5e9',
    marginTop: 4,
    fontWeight: '500',
  },
  detourSection: {
    marginBottom: 20,
  },
  detourContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fffbeb',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  detourText: {
    fontSize: 14,
    color: '#d97706',
    fontWeight: '600',
    marginLeft: 8,
  },
  locationSection: {
    marginBottom: 20,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  locationTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1e293b',
    marginLeft: 8,
  },
  routeInfo: {
    backgroundColor: '#f8fafc',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  routeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#434fa8',
    marginRight: 12,
  },
  routeText: {
    fontSize: 14,
    color: '#475569',
    flexShrink: 1,
    fontWeight: '500',
  },
  routeLine: {
    width: 2,
    height: 30,
    backgroundColor: '#cbd5e1',
    marginHorizontal: 16,
  },
  detailsSection: {
    marginBottom: 20,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    padding: 10,
    borderRadius: 8,
    flex: 1,
    marginHorizontal: 4,
  },
  detailText: {
    fontSize: 14,
    color: '#475569',
    marginLeft: 8,
    fontWeight: '500',
  },
  customerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
    marginHorizontal: 4,
  },
  customerText: {
    fontSize: 14,
    color: '#475569',
    marginLeft: 8,
    fontWeight: '500',
  },
  deadlineInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef3f2',
    padding: 10,
    borderRadius: 8,
    marginTop: 8,
    marginHorizontal: 4,
  },
  deadlineText: {
    fontSize: 14,
    color: '#991b1b',
    marginLeft: 8,
    fontWeight: '500',
  },
  actionSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#434fa8',
    borderRadius: 12,
    padding: 16,
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  }
}); 