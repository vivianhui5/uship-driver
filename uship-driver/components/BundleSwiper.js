import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Animated,
  Platform,
  ScrollView
} from 'react-native';
import { PanGestureHandler, State } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import MyTaskOrderCard from './MyTaskOrderCard';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.3;
const CARD_HEIGHT = SCREEN_HEIGHT * 0.7;

export default function BundleSwiper({ bundle, onAccept, onReject }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const [mapReady, setMapReady] = useState(false);

  // Calculate map region to show all points
  const getMapRegion = () => {
    const points = bundle.packages.reduce((acc, pkg) => {
      acc.push(pkg.pickup);
      acc.push(pkg.dropoff);
      return acc;
    }, []);

    const lats = points.map(p => p[0]);
    const lngs = points.map(p => p[1]);

    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latDelta = (maxLat - minLat) * 1.5;
    const lngDelta = (maxLng - minLng) * 1.5;

    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(latDelta, 0.02),
      longitudeDelta: Math.max(lngDelta, 0.02),
    };
  };

  const onGestureEvent = Animated.event(
    [{ nativeEvent: { translationX: translateX, translationY: translateY } }],
    { useNativeDriver: true }
  );

  const onHandlerStateChange = ({ nativeEvent }) => {
    if (nativeEvent.oldState === State.ACTIVE) {
      const { translationX, translationY } = nativeEvent;

      // Determine if swipe was horizontal or vertical
      if (Math.abs(translationX) > Math.abs(translationY)) {
        // Horizontal swipe
        if (Math.abs(translationX) > SWIPE_THRESHOLD) {
          const toValue = translationX > 0 ? SCREEN_WIDTH : -SCREEN_WIDTH;
          Animated.timing(translateX, {
            toValue,
            duration: 200,
            useNativeDriver: true,
          }).start(() => {
            // Reset position
            translateX.setValue(0);
            translateY.setValue(0);
            
            if (translationX > 0) {
              onAccept(bundle);
            } else {
              onReject(bundle);
            }
          });
        } else {
          // Return to center
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      } else {
        // Vertical swipe - just return to center
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      }
    }
  };

  // Calculate rotation based on swipe
  const rotate = translateX.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ['-10deg', '0deg', '10deg'],
  });

  // Calculate opacity for accept/reject overlays
  const acceptOpacity = translateX.interpolate({
    inputRange: [0, SCREEN_WIDTH / 4],
    outputRange: [0, 1],
  });

  const rejectOpacity = translateX.interpolate({
    inputRange: [-SCREEN_WIDTH / 4, 0],
    outputRange: [1, 0],
  });

  return (
    <View style={styles.container}>
      <PanGestureHandler
        onGestureEvent={onGestureEvent}
        onHandlerStateChange={onHandlerStateChange}
      >
        <Animated.View
          style={[
            styles.card,
            {
              transform: [
                { translateX },
                { translateY },
                { rotate }
              ]
            }
          ]}
        >
          {/* Accept/Reject Overlays */}
          <Animated.View
            style={[
              styles.overlay,
              styles.acceptOverlay,
              { opacity: acceptOpacity }
            ]}
          >
            <Ionicons name="checkmark-circle" size={60} color="#4CAF50" />
            <Text style={styles.overlayText}>ACCEPT</Text>
          </Animated.View>

          <Animated.View
            style={[
              styles.overlay,
              styles.rejectOverlay,
              { opacity: rejectOpacity }
            ]}
          >
            <Ionicons name="close-circle" size={60} color="#F44336" />
            <Text style={styles.overlayText}>REJECT</Text>
          </Animated.View>

          {/* Bundle Content */}
          <ScrollView style={styles.bundleContent}>
            {/* Header */}
            <View style={styles.bundleHeader}>
              <Text style={styles.bundleTitle}>
                {bundle.type === 'individual' ? 'Single Delivery' : `Bundle (${bundle.packages.length} items)`}
              </Text>
              <Text style={styles.bundleValue}>
                ${bundle.totalPrice.toFixed(2)} • {bundle.extraMin.toFixed(0)}min
              </Text>
            </View>

            {/* Map View */}
            {bundle.type === 'bundle' && (
              <View style={styles.mapContainer}>
                <MapView
                  provider={PROVIDER_GOOGLE}
                  style={styles.map}
                  initialRegion={getMapRegion()}
                  onMapReady={() => setMapReady(true)}
                >
                  {mapReady && bundle.packages.map((pkg, index) => (
                    <React.Fragment key={index}>
                      {/* Pickup Marker */}
                      <Marker
                        coordinate={{
                          latitude: pkg.pickup[0],
                          longitude: pkg.pickup[1]
                        }}
                        pinColor="#4CAF50"
                        title={`Pickup ${index + 1}`}
                      />
                      {/* Dropoff Marker */}
                      <Marker
                        coordinate={{
                          latitude: pkg.dropoff[0],
                          longitude: pkg.dropoff[1]
                        }}
                        pinColor="#F44336"
                        title={`Dropoff ${index + 1}`}
                      />
                    </React.Fragment>
                  ))}
                </MapView>
              </View>
            )}

            {/* Package Cards */}
            <View style={styles.packagesContainer}>
              {bundle.packages.map((pkg, index) => (
                <View key={index} style={styles.packageCard}>
                  <View style={styles.packageHeader}>
                    <Text style={styles.packageTitle}>Package {index + 1}</Text>
                    <Text style={styles.packagePrice}>${pkg.price.toFixed(2)}</Text>
                  </View>
                  <MyTaskOrderCard
                    order={pkg}
                    style={styles.orderCard}
                    compact={true}
                  />
                </View>
              ))}
            </View>

            {/* Footer */}
            <View style={styles.bundleFooter}>
              <Text style={styles.valueRatio}>
                Value Ratio: ${(bundle.valueRatio || 0).toFixed(2)}/min
              </Text>
              {bundle.type === 'bundle' && (
                <Text style={styles.bundleStats}>
                  Total Distance: {bundle.totalDistance?.toFixed(1)}km
                </Text>
              )}
            </View>
          </ScrollView>
        </Animated.View>
      </PanGestureHandler>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: SCREEN_WIDTH - 32,
    height: CARD_HEIGHT,
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
      },
      android: {
        elevation: 5,
      },
    }),
  },
  bundleContent: {
    flex: 1,
  },
  bundleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e1e8ed',
  },
  bundleTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1a1a1a',
  },
  bundleValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#007AFF',
  },
  mapContainer: {
    height: 200,
    margin: 16,
    borderRadius: 8,
    overflow: 'hidden',
  },
  map: {
    flex: 1,
  },
  packagesContainer: {
    padding: 16,
  },
  packageCard: {
    marginBottom: 16,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 12,
  },
  packageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  packageTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
  },
  packagePrice: {
    fontSize: 14,
    fontWeight: '500',
    color: '#007AFF',
  },
  orderCard: {
    marginBottom: 0,
  },
  bundleFooter: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#e1e8ed',
  },
  valueRatio: {
    fontSize: 14,
    color: '#666',
    textAlign: 'right',
  },
  bundleStats: {
    fontSize: 14,
    color: '#666',
    textAlign: 'right',
    marginTop: 4,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
    borderRadius: 16,
  },
  acceptOverlay: {
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
  },
  rejectOverlay: {
    backgroundColor: 'rgba(244, 67, 54, 0.2)',
  },
  overlayText: {
    fontSize: 32,
    fontWeight: 'bold',
    marginTop: 8,
  },
}); 