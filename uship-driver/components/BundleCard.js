import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Dimensions,
  Modal,
  Pressable,
  Linking,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView from 'react-native-maps';
import { Marker, Polyline } from 'react-native-maps';

const SCREEN_WIDTH = Dimensions.get('window').width;

export default function BundleCard({ bundle, onPress, onNavigateToProfile, driverRoute }) {
  const {
    packages,
    totalPrice = 0,
    extraMin = 0,
    valueRatio = 0,
    type
  } = bundle || {};

  const [showMapModal, setShowMapModal] = useState(false);

  // Debug logging for coordinate data
  console.log('🗺️ BundleCard received driverRoute:', driverRoute);
  console.log('🗺️ BundleCard received packages:', packages?.[0]?.pickupCoords, packages?.[0]?.destinationCoords);

  const isBundle = type === 'bundle';
  const safeValueRatio = Number(valueRatio) || 0;
  const safeExtraMin = Number(extraMin) || 0;
  const formattedValueRatio = safeValueRatio.toFixed(2);
  const formattedExtraMin = Math.round(safeExtraMin);

  const handlePress = () => {
    console.log('🔘 Action button pressed - handling order acceptance');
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

  const openMapModal = () => {
    setShowMapModal(true);
  };

  const closeMapModal = () => {
    setShowMapModal(false);
  };

  const openFullRouteInAppleMaps = () => {
    try {
      // Check if we have all the necessary coordinates
      if (!driverRoute?.start || !driverRoute?.end) {
        Alert.alert('Route Not Available', 'Please set your start and destination locations first.');
        return;
      }

      const pickupCoords = packages[0]?.pickupCoords;
      const destCoords = packages[0]?.destinationCoords;
      
      if (!pickupCoords || !destCoords) {
        Alert.alert('Package Route Not Available', 'Package pickup and delivery locations are not available.');
        return;
      }

      // Extract coordinates
      const startLat = driverRoute.start.latitude;
      const startLng = driverRoute.start.longitude;
      const endLat = driverRoute.end.latitude;
      const endLng = driverRoute.end.longitude;
      const pickupLat = pickupCoords.lat || pickupCoords.latitude;
      const pickupLng = pickupCoords.lon || pickupCoords.lng || pickupCoords.longitude;
      const dropoffLat = destCoords.lat || destCoords.latitude;
      const dropoffLng = destCoords.lon || destCoords.lng || destCoords.longitude;

      if (!startLat || !startLng || !endLat || !endLng || !pickupLat || !pickupLng || !dropoffLat || !dropoffLng) {
        Alert.alert('Coordinates Missing', 'Some route coordinates are missing or invalid.');
        return;
      }

      // Create Apple Maps URL with multiple waypoints
      // Format: start -> pickup -> dropoff -> end
      const mapsUrl = `http://maps.apple.com/?saddr=${startLat},${startLng}&daddr=${pickupLat},${pickupLng}&daddr=${dropoffLat},${dropoffLng}&daddr=${endLat},${endLng}&dirflg=d`;
      
      console.log('🗺️ Opening Apple Maps with route:', mapsUrl);
      
      Linking.canOpenURL(mapsUrl).then(supported => {
        if (supported) {
          Linking.openURL(mapsUrl);
        } else {
          Alert.alert('Apple Maps Not Available', 'Apple Maps is not available on this device.');
        }
      }).catch(error => {
        console.error('Error opening Apple Maps:', error);
        Alert.alert('Error', 'Unable to open Apple Maps. Please try again.');
      });
      
    } catch (error) {
      console.error('Error opening full route in Apple Maps:', error);
      Alert.alert('Error', 'Unable to open Apple Maps. Please try again.');
    }
  };

  // Calculate map region to show all points
  const getMapRegion = () => {
    try {
      const allPoints = [];
      
      // Add driver route points if available
      if (driverRoute?.start && driverRoute?.end) {
        if (driverRoute.start.latitude && driverRoute.start.longitude) {
          allPoints.push(driverRoute.start);
        }
        if (driverRoute.end.latitude && driverRoute.end.longitude) {
          allPoints.push(driverRoute.end);
        }
      }
      
      // Add package points
      if (packages[0]?.pickupCoords) {
        const lat = packages[0].pickupCoords.lat || packages[0].pickupCoords.latitude;
        const lon = packages[0].pickupCoords.lon || packages[0].pickupCoords.longitude;
        if (lat != null && lon != null) {
          allPoints.push({ latitude: lat, longitude: lon });
        }
      }
      
      if (packages[0]?.destinationCoords) {
        const lat = packages[0].destinationCoords.lat || packages[0].destinationCoords.latitude;
        const lon = packages[0].destinationCoords.lon || packages[0].destinationCoords.longitude;
        if (lat != null && lon != null) {
          allPoints.push({ latitude: lat, longitude: lon });
        }
      }
      
      // Default region if no valid points
      if (allPoints.length === 0) {
        return {
          latitude: 37.7749,
          longitude: -122.4194,
          latitudeDelta: 0.1,
          longitudeDelta: 0.1
        };
      }
      
      const lats = allPoints.map(p => p.latitude).filter(lat => lat != null && !isNaN(lat));
      const lngs = allPoints.map(p => p.longitude).filter(lng => lng != null && !isNaN(lng));
      
      if (lats.length === 0 || lngs.length === 0) {
        return {
          latitude: 37.7749,
          longitude: -122.4194,
          latitudeDelta: 0.1,
          longitudeDelta: 0.1
        };
      }
      
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      
      const centerLat = (minLat + maxLat) / 2;
      const centerLng = (minLng + maxLng) / 2;
      const latDelta = Math.max((maxLat - minLat) * 1.5, 0.01);
      const lngDelta = Math.max((maxLng - minLng) * 1.5, 0.01);
      
      const region = {
        latitude: centerLat,
        longitude: centerLng,
        latitudeDelta: latDelta,
        longitudeDelta: lngDelta
      };
      
      console.log('🗺️ Map region calculated:', region);
      return region;
      
    } catch (error) {
      console.error('❌ Error calculating map region:', error);
      // Return default region on error
      return {
        latitude: 37.7749,
        longitude: -122.4194,
        latitudeDelta: 0.1,
        longitudeDelta: 0.1
      };
    }
  };

  // If no bundle or packages, don't render anything
  if (!bundle || !packages || packages.length === 0) {
    return null;
  }

  return (
    <View style={[
      styles.container,
      isBundle ? styles.bundleContainer : styles.individualContainer
    ]}>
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
              ? 'Unknown' 
              : safeExtraMin === 0 
                ? 'No detour' 
                : `${formattedExtraMin} min`
            }
          </Text>
        </View>
      </View>

      {/* Route Information */}
      <TouchableOpacity 
        style={styles.routeSection}
        onPress={() => {
          console.log('🗺️ Route section clicked - opening map modal');
          openMapModal();
        }}
        activeOpacity={0.7}
        delayPressIn={0}
        delayPressOut={0}
      >
        <View style={styles.routeHeader}>
          <Ionicons name="map-outline" size={14} color="#666" />
          <Text style={styles.routeHeaderText}>Route</Text>
          <Ionicons name="expand-outline" size={14} color="#666" style={{ marginLeft: 'auto' }} />
        </View>
        <View style={styles.routeDetails}>
          <View style={styles.routeItem}>
            <View style={styles.routeIconContainer}>
              <Ionicons name="location" size={16} color="#28a745" />
            </View>
                         <Text style={styles.pickupText} numberOfLines={2}>
               {packages[0].pickupAddress}
             </Text>
          </View>
          <View style={styles.routeArrow}>
            <Ionicons name="arrow-down" size={12} color="#9ca3af" />
          </View>
          <View style={styles.routeItem}>
            <View style={styles.routeIconContainer}>
              <Ionicons name="flag" size={16} color="#dc3545" />
            </View>
                         <Text style={styles.dropoffText} numberOfLines={2}>
               {packages[0].destinationAddress}
             </Text>
          </View>
        </View>
        {packages[0].deadline && (
          <>
            <View style={[styles.routeHeader, { marginTop: 20 }]}>
              <Ionicons name="time-outline" size={14} color="#666" />
              <Text style={styles.routeHeaderText}>Deadline</Text>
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
          </>
        )}
      </TouchableOpacity>

      {/* Action Button */}
      <TouchableOpacity 
        style={styles.actionSection}
        onPress={handlePress}
        activeOpacity={0.8}
      >
        <Text style={styles.actionButtonText}>
          {isBundle ? 'Make Bundle Offer' : 'Accept Order'}
        </Text>
        <Ionicons name="arrow-forward" size={16} color="#fff" />
      </TouchableOpacity>

      {/* Map View Modal */}
      <Modal visible={showMapModal} animationType="slide" transparent={false} onRequestClose={closeMapModal}>
        <View style={styles.modalContainer}>
          {/* Close Button - Absolute top layer */}
          <Pressable 
            onPress={() => {
              console.log('🔴 Top close button pressed');
              closeMapModal();
            }} 
            style={({ pressed }) => [
              styles.closeButton,
              pressed && { opacity: 0.7 }
            ]}
            hitSlop={{ top: 20, bottom: 20, left: 20, right: 20 }}
          >
            <Ionicons name="close" size={28} color="#333" />
          </Pressable>

          {/* Map */}
          <MapView
            style={styles.map}
            initialRegion={getMapRegion()}
            showsUserLocation={false}
            showsMyLocationButton={false}
            zoomEnabled={true}
            scrollEnabled={true}
            rotateEnabled={true}
            pitchEnabled={true}
            showsCompass={true}
            showsScale={true}
            showsTraffic={false}
            showsBuildings={true}
            showsIndoors={true}
            showsPointsOfInterest={true}
            minZoomLevel={5}
            maxZoomLevel={20}
          >
            {/* Driver Start */}
            {driverRoute?.start && (
              <Marker
                coordinate={driverRoute.start}
                title="Driver Start"
                description="Your starting location"
                pinColor="#434fa8"
              />
            )}

            {/* Driver End */}
            {driverRoute?.end && (
              <Marker
                coordinate={driverRoute.end}
                title="Driver Destination"
                description="Your final destination"
                pinColor="#dc3545"
              />
            )}

            {/* Package Pickup */}
            {(() => {
              const pickupCoords = packages[0]?.pickupCoords;
              if (pickupCoords) {
                const lat = pickupCoords.lat || pickupCoords.latitude;
                const lon = pickupCoords.lon || pickupCoords.lng || pickupCoords.longitude;
                if (lat != null && lon != null && !isNaN(lat) && !isNaN(lon)) {
                  console.log('🗺️ Adding pickup marker:', { lat, lon });
                  return (
                    <Marker
                      coordinate={{ latitude: lat, longitude: lon }}
                      title="Package Pickup"
                      description="Pickup location"
                      pinColor="#28a745"
                    />
                  );
                }
              }
              console.log('🗺️ No valid pickup coordinates:', pickupCoords);
              return null;
            })()}

            {/* Package Dropoff */}
            {(() => {
              const destCoords = packages[0]?.destinationCoords;
              if (destCoords) {
                const lat = destCoords.lat || destCoords.latitude;
                const lon = destCoords.lon || destCoords.lng || destCoords.longitude;
                if (lat != null && lon != null && !isNaN(lat) && !isNaN(lon)) {
                  console.log('🗺️ Adding dropoff marker:', { lat, lon });
                  return (
                    <Marker
                      coordinate={{ latitude: lat, longitude: lon }}
                      title="Package Dropoff"
                      description="Delivery location"
                      pinColor="#f59e0b"
                    />
                  );
                }
              }
              console.log('🗺️ No valid dropoff coordinates:', destCoords);
              return null;
            })()}
          </MapView>

          {/* Detour Time Overlay - Lower over the map */}
          <View style={styles.detourOverlay}>
            <View style={styles.detourIconContainer}>
              <Ionicons name="time-outline" size={18} color="#434fa8" />
            </View>
            <View style={styles.detourTextContainer}>
              <Text style={styles.detourLabel}>Detour</Text>
              <Text style={styles.detourValue}>
                {safeExtraMin === -1 ? 'Unknown' : safeExtraMin === 0 ? 'No detour' : `${formattedExtraMin}m`}
              </Text>
            </View>
          </View>

          {/* Route Summary */}
          <View style={styles.routeSummary}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <View style={[styles.summaryDot, { backgroundColor: '#434fa8' }]} />
                <Text style={styles.summaryText}>Driver Start</Text>
              </View>
              <View style={styles.summaryItem}>
                <View style={[styles.summaryDot, { backgroundColor: '#dc3545' }]} />
                <Text style={styles.summaryText}>Driver Destination</Text>
              </View>
            </View>
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <View style={[styles.summaryDot, { backgroundColor: '#28a745' }]} />
                <Text style={styles.summaryText}>Package Pickup</Text>
              </View>
              <View style={styles.summaryItem}>
                <View style={[styles.summaryDot, { backgroundColor: '#f59e0b' }]} />
                <Text style={styles.summaryText}>Package Dropoff</Text>
              </View>
            </View>
          </View>

          {/* Bottom Buttons Container */}
          <View style={styles.bottomButtonsContainer}>
            <View style={styles.buttonRow}>
              <TouchableOpacity 
                style={styles.openInMapsButton}
                onPress={openFullRouteInAppleMaps}
              >
                <Ionicons name="navigate" size={20} color="#fff" />
                <Text style={styles.openInMapsText}>Open in Apple Maps</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.acceptOrderButton}
                onPress={() => {
                  closeMapModal(); // Close the map modal first
                  handlePress(); // Then open the negotiation modal
                }}
              >
                <Ionicons name="checkmark-circle" size={20} color="#fff" />
                <Text style={styles.acceptOrderText}>Accept Order</Text>
              </TouchableOpacity>
            </View>
            

          </View>
        </View>
      </Modal>
    </View>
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
  routeHeaderText: {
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
  routeItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  routeIconContainer: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    marginTop: 2,
    flexShrink: 0,
  },
  pickupText: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '500',
    flex: 1,
    flexShrink: 1,
  },
  routeArrow: {
    alignItems: 'center',
    marginVertical: 8,
  },
  dropoffText: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '500',
    flex: 1,
    flexShrink: 1,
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
    fontSize: 14,
    color: '#dc2626',
    fontWeight: '600',
    marginTop: 8,
  },

  dimensionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  closeButton: {
    position: 'absolute',
    top: 65,
    left: 20,
    zIndex: 99999,
    backgroundColor: '#ffffff',
    borderRadius: 30,
    width: 60,
    height: 60,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 999,
    borderWidth: 2,
    borderColor: '#e5e7eb',
  },
  map: {
    flex: 1,
  },
  mapPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    padding: 20,
  },
  routeSummary: {
    paddingVertical: 15,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 10,
  },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-start',
  },
  summaryDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 10,
    marginLeft: 5,
  },
  summaryText: {
    fontSize: 13,
    color: '#6b7280',
    fontWeight: '500',
  },
  appleMapsButton: {
    padding: 10,
  },
  openInMapsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#434fa8',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    flex: 1,
    marginRight: 10,
  },
  openInMapsText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 10,
  },
  detourOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'absolute',
    top: 80,
    right: 10,
    backgroundColor: '#f0f9eb',
    borderRadius: 8,
    padding: 12,
    zIndex: 10,
    width: '40%',
  },
  detourIconContainer: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#e0f2f7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  detourTextContainer: {
    flex: 1,
  },
  detourLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 2,
  },
  detourValue: {
    fontSize: 16,
    color: '#374151',
    fontWeight: '500',
  },
  bottomButtonsContainer: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  acceptOrderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#28a745',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    flex: 1,
    marginLeft: 10,
  },
  acceptOrderText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 10,
  },
  closeButton: {
    position: 'absolute',
    top: 65,
    left: 20,
    zIndex: 99999,
    backgroundColor: '#ffffff',
    borderRadius: 30,
    width: 60,
    height: 60,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 999,
    borderWidth: 2,
    borderColor: '#e5e7eb',
  },
  bottomCloseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f4f6',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 15,
    alignSelf: 'center',
  },
  bottomCloseText: {
    color: '#6b7280',
    fontSize: 16,
    fontWeight: '500',
    marginLeft: 8,
  },
}); 