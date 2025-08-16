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

export default function BundleCard({ bundle, onPress, onNavigateToProfile }) {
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
      activeOpacity={0.95}
    >
      {/* Header with subtle indicator */}
      <View style={styles.headerSection}>
        <View style={styles.typeIndicator}>
          <View style={[
            styles.indicatorDot,
            isBundle ? styles.bundleDot : styles.individualDot
          ]} />
          <Text style={styles.typeText}>
            {isBundle ? `${packages.length} Orders` : 'Single Order'}
          </Text>
          {packages[0]?.customerName && (
            <Text style={styles.customerName}> • {packages[0].customerName}</Text>
          )}
        </View>
        <View style={styles.valueRatioBadge}>
          <Text style={styles.valueRatioText}>
            ${formattedValueRatio}/hr
          </Text>
        </View>
      </View>

      {/* Price and Time Section */}
      <View style={styles.mainInfoSection}>
        <View style={styles.priceSection}>
          <Text style={styles.priceLabel}>Total Price</Text>
          <Text style={styles.priceText}>
            ${Number(totalPrice || 0).toFixed(2)}
          </Text>
        </View>
        <View style={styles.timeSection}>
          <Text style={styles.timeLabel}>Detour Time</Text>
          <Text style={styles.timeText}>
            {safeExtraMin === -1 
              ? 'N/A - Enter route' 
              : safeExtraMin > 0 
                ? `+${formattedExtraMin} min` 
                : 'No detour'
            }
          </Text>
        </View>
      </View>

      {/* Route Information */}
      <View style={styles.routeSection}>
        <View style={styles.routeHeader}>
          <Ionicons name="location-outline" size={16} color="#6b7280" />
          <Text style={styles.routeTitle}>Route</Text>
        </View>
        <View style={styles.routeDetails}>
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

      {/* Package Dimensions and Weight - More Prominent */}
      {(packages[0]?.packageDimensions || packages[0]?.packageWeight) && (
        <View style={[styles.routeSection, { marginTop: 16 }]}>
          <View style={styles.routeHeader}>
            <Ionicons name="resize-outline" size={16} color="#6b7280" />
            <Text style={styles.routeTitle}>Package Details</Text>
          </View>
          <View style={styles.routeDetails}>
            <View style={styles.dimensionsRow}>
              {packages[0]?.packageDimensions && (
                <Text style={styles.dimensionsText}>
                  {typeof packages[0].packageDimensions === 'object' 
                    ? `${packages[0].packageDimensions.length || 0}" × ${packages[0].packageDimensions.width || 0}" × ${packages[0].packageDimensions.height || 0}"`
                    : packages[0].packageDimensions
                  }
                </Text>
              )}
              {packages[0]?.packageDimensions && packages[0]?.packageWeight && (
                <Text style={styles.dimensionsSeparator}> • </Text>
              )}
              {packages[0]?.packageWeight && (
                <Text style={styles.dimensionsText}>{packages[0].packageWeight} lbs</Text>
              )}
            </View>
          </View>
        </View>
      )}

      {/* Package and Customer Details */}
      <View style={styles.detailsSection}>
        {/* Package Description */}
        {packages[0]?.packageDescription && (
          <View style={styles.detailRow}>
            <Ionicons name="package-outline" size={14} color="#6b7280" />
            <Text style={styles.detailText} numberOfLines={1}>
              {packages[0].packageDescription}
            </Text>
          </View>
        )}
      </View>

      {/* Due Date - More Prominent */}
      {packages[0]?.deadline && (
        <View style={styles.routeSection}>
          <View style={styles.routeHeader}>
            <Ionicons name="time-outline" size={16} color="#dc2626" />
            <Text style={styles.routeTitle}>Due Date</Text>
          </View>
          <View style={styles.routeDetails}>
            <Text style={styles.deadlineText}>
              {(() => {
                const deadlineDate = new Date(packages[0].deadline.toDate ? packages[0].deadline.toDate() : packages[0].deadline);
                const dateStr = deadlineDate.toLocaleDateString();
                const hour = deadlineDate.getHours();
                let timeOfDay = '';
                
                if (hour < 12) {
                  timeOfDay = 'morning';
                } else if (hour < 17) {
                  timeOfDay = 'afternoon';
                } else {
                  timeOfDay = 'evening';
                }
                
                return `${dateStr} (end of ${timeOfDay})`;
              })()}
            </Text>
          </View>
        </View>
      )}

      {/* Action Button */}
      <View style={styles.actionSection}>
        <Text style={styles.actionButtonText}>
          {isBundle ? 'Make Bundle Offer' : 'Accept Order'}
        </Text>
        <Ionicons name="arrow-forward" size={16} color="#fff" />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    marginBottom: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#f3f4f6',
  },
  bundleContainer: {
    // Removed left border - keeping it clean
  },
  individualContainer: {
    // Removed left border - keeping it clean
  },
  headerSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  typeIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  indicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 8,
  },
  bundleDot: {
    backgroundColor: '#3b82f6',
  },
  individualDot: {
    backgroundColor: '#10b981',
  },
  typeText: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },
  customerName: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '400',
  },
  valueRatioBadge: {
    backgroundColor: '#f8fafc',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  valueRatioText: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '600',
  },
  mainInfoSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  priceSection: {
    flex: 1,
  },
  priceLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
    fontWeight: '500',
  },
  priceText: {
    fontSize: 24,
    color: '#111827',
    fontWeight: '700',
  },
  timeSection: {
    flex: 1,
    alignItems: 'flex-end',
  },
  timeLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
    fontWeight: '500',
  },
  timeText: {
    fontSize: 18,
    color: '#dc2626',
    fontWeight: '600',
  },
  routeSection: {
    marginBottom: 0,
  },
  routeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  routeTitle: {
    fontSize: 14,
    color: '#6b7280',
    marginLeft: 6,
    fontWeight: '500',
  },
  routeDetails: {
    backgroundColor: '#f9fafb',
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#f3f4f6',
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  routeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6b7280',
    marginRight: 12,
  },
  routeText: {
    fontSize: 14,
    color: '#374151',
    flexShrink: 1,
    fontWeight: '500',
  },
  routeLine: {
    width: 1,
    height: 20,
    backgroundColor: '#d1d5db',
    marginHorizontal: 16,
    marginVertical: 4,
  },
  detailsSection: {
    marginBottom: 20,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 14,
    color: '#4b5563',
    marginLeft: 8,
    fontWeight: '400',
    flex: 1,
  },
  actionSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#434fa8',
    borderRadius: 8,
    padding: 16,
    marginTop: 16,
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  dimensionsText: {
    fontSize: 14,
    color: '#4b5563',
    fontWeight: '400',
  },
  dimensionsSeparator: {
    marginHorizontal: 8,
  },
  deadlineText: {
    fontSize: 16,
    color: '#dc2626',
    fontWeight: '600',
  },
  dimensionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
}); 