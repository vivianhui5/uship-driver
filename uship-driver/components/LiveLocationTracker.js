import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Alert, TouchableOpacity, Platform, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { subscribeToDriverLocation, getEstimatedArrivalTime, calculateDistance } from '../services/locationService';
import { onSnapshot } from 'firebase/firestore';

export default function LiveLocationTracker({ orderId, destinationCoords, onClose, compact = false, isPaused = false }) {
  // Add prop validation and debugging
  console.log('LiveLocationTracker props:', {
    orderId,
    destinationCoords,
    onClose: typeof onClose,
    compact,
    isPaused
  });

  // Validate orderId
  if (!orderId) {
    console.warn('LiveLocationTracker: orderId is missing');
    return (
      <View style={[compact ? styles.compactContainer : styles.container, styles.errorContainer]}>
        <Text style={styles.errorText}>Error: Order ID is required</Text>
      </View>
    );
  }

  // Ensure all props are safe
  const safeProps = {
    orderId: String(orderId || ''),
    destinationCoords: destinationCoords || null,
    onClose: onClose || null,
    compact: Boolean(compact),
    isPaused: Boolean(isPaused)
  };

  const [driverLocation, setDriverLocation] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [eta, setEta] = useState(null);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!safeProps.orderId) {
      // If no orderId, wait for actual driver location before showing anything
      return;
    }

    console.log('Starting location tracking for order:', safeProps.orderId);
    
    // Subscribe to driver location updates
    const unsubscribe = subscribeToDriverLocation(safeProps.orderId, async (location, paused = false) => {
      if (location) {
        console.log('Received real driver location:', {
          latitude: location.latitude,
          longitude: location.longitude,
          timestamp: location.timestamp
        });
        setDriverLocation(location);
        setLastUpdate(new Date());
        setIsActive(true);
        
        // Calculate ETA from driver location to real destination coordinates
        if (safeProps.destinationCoords && (safeProps.destinationCoords.latitude || safeProps.destinationCoords.lat) && (safeProps.destinationCoords.longitude || safeProps.destinationCoords.lon)) {
          // Normalize coordinate format for the calculation
          const normalizedDestination = {
            latitude: safeProps.destinationCoords.latitude || safeProps.destinationCoords.lat,
            longitude: safeProps.destinationCoords.longitude || safeProps.destinationCoords.lon
          };
          
          try {
            console.log('🚗 Calculating ETA using Google Maps...');
            const etaInfo = await getEstimatedArrivalTime(location, normalizedDestination);
            setEta(etaInfo);
            console.log('✅ ETA calculated:', etaInfo);
          } catch (error) {
            console.error('❌ Error calculating ETA:', error);
            setEta(null);
          }
        } else {
          setEta(null);
        }
      }
    });

    return () => {
      console.log('Cleaning up location subscription');
      unsubscribe();
    };
  }, [safeProps.orderId, safeProps.destinationCoords]);

  const formatETA = (minutes) => {
    if (!minutes || typeof minutes !== 'number') return 'Unknown';
    
    if (minutes < 60) {
      return `${Math.round(minutes)} minutes`;
    } else {
      const hours = Math.floor(minutes / 60);
      const remainingMinutes = Math.round(minutes % 60);
      if (remainingMinutes === 0) {
        return `${hours} hour${hours > 1 ? 's' : ''}`;
      } else {
        return `${hours} hour${hours > 1 ? 's' : ''} ${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''}`;
      }
    }
  };

  const formatLastUpdate = () => {
    if (!lastUpdate) return 'Never';
    
    try {
      const now = new Date();
      const diffInSeconds = Math.floor((now - lastUpdate) / 1000);
      
      if (diffInSeconds < 60) {
        return `${diffInSeconds} seconds ago`;
      } else if (diffInSeconds < 3600) {
        return `${Math.floor(diffInSeconds / 60)} minutes ago`;
      } else {
        return lastUpdate.toLocaleTimeString();
      }
    } catch (error) {
      console.warn('Error formatting last update:', error);
      return 'Unknown';
    }
  };

  const recenterMap = () => {
    if (mapRef.current && driverLocation) {
      mapRef.current.animateToRegion({
        latitude: driverLocation.latitude,
        longitude: driverLocation.longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }, 1000);
    }
  };

  if (error) {
    return (
      <View style={[safeProps.compact ? styles.compactContainer : styles.container, styles.errorContainer]}>
        <Text style={styles.errorText}>Error: {error}</Text>
      </View>
    );
  }

  if (!driverLocation) {
    return (
      <View style={[safeProps.compact ? styles.compactContainer : styles.container, styles.loadingContainer]}>
        <Ionicons name="location-outline" size={32} color="#ccc" />
        <Text style={styles.loadingText}>Waiting for driver location...</Text>
        <Text style={styles.loadingSubtext}>
          Location sharing will begin when the driver starts the route
        </Text>
      </View>
    );
  }

  return (
    <View style={safeProps.compact ? styles.compactContainer : styles.container}>
      <View style={styles.header}>
        <Ionicons name="location-outline" size={24} color="#666" />
        <Text style={styles.title}>Live Location Tracking</Text>
        {safeProps.onClose && (
          <TouchableOpacity onPress={safeProps.onClose} style={styles.closeButton}>
            <Ionicons name="close" size={24} color="#666" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.statusContainer}>
        <View style={styles.statusIndicator}>
          <View style={[styles.activeIndicator, safeProps.isPaused && styles.pausedIndicator]} />
          <Text style={[styles.statusText, safeProps.isPaused && styles.pausedStatusText]}>
            {safeProps.isPaused ? 'Location sharing paused' : 'Driver location is being tracked'}
          </Text>
        </View>
        <Text style={styles.lastUpdateText}>Last update: {formatLastUpdate()}</Text>
        {safeProps.isPaused && (
          <Text style={styles.pausedNote}>
            You have temporarily paused location sharing and your customer no longer can see your current location. 
          </Text>
        )}
      </View>

      {driverLocation && (
        <View style={styles.locationInfo}>
          <View style={styles.mapContainer}>
            <MapView
              ref={mapRef}
              provider={PROVIDER_GOOGLE}
              style={styles.map}
              initialRegion={{
                latitude: driverLocation.latitude,
                longitude: driverLocation.longitude,
                latitudeDelta: 0.005,
                longitudeDelta: 0.005,
              }}
              showsUserLocation={false}
              showsMyLocationButton={false}
              showsCompass={true}
              rotateEnabled={true}
              scrollEnabled={true}
              zoomEnabled={true}
              followsUserLocation={true}
              showsScale={true}
            >
              <Marker
                coordinate={{
                  latitude: driverLocation.latitude || 0,
                  longitude: driverLocation.longitude || 0,
                }}
                title="Driver Location"
                description={`Last updated: ${formatLastUpdate()}`}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                <View style={styles.markerContainer}>
                  <Ionicons name="location" size={24} color="#007AFF" />
                </View>
              </Marker>
              
              {destinationCoords && destinationCoords.latitude && destinationCoords.longitude && (
                <Marker
                  coordinate={{
                    latitude: destinationCoords.latitude || destinationCoords.lat || 0,
                    longitude: destinationCoords.longitude || destinationCoords.lon || 0,
                  }}
                  title="Destination"
                  anchor={{ x: 0.5, y: 1.0 }}
                >
                  <View style={styles.destinationMarkerContainer}>
                    <Ionicons name="flag" size={24} color="#FF9500" />
                  </View>
                </Marker>
              )}
            </MapView>
            
            {/* Recenter button overlay */}
            <TouchableOpacity 
              style={styles.recenterButton}
              onPress={recenterMap}
              activeOpacity={0.7}
            >
              <Ionicons name="locate" size={20} color="#007AFF" />
            </TouchableOpacity>
          </View>

          

          {driverLocation.speed && driverLocation.speed > 0 && (
            <View style={styles.speedContainer}>
              <Ionicons name="speedometer-outline" size={16} color="#007AFF" />
              <Text style={styles.speedText}>
                {Math.round((driverLocation.speed || 0) * 3.6)} km/h
              </Text>
            </View>
          )}
        </View>
      )}

      {eta && (
        <View style={styles.etaContainer}>
          <Text style={styles.etaLabel}>Estimated Arrival</Text>
          <Text style={styles.etaText}>
            {formatETA(eta.estimatedMinutes)}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    borderRadius: 12,
    margin: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  compactContainer: {
    backgroundColor: '#fff',
    borderRadius: 8,
    margin: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e1e8ed',
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginLeft: 8,
  },
  closeButton: {
    padding: 4,
  },
  statusContainer: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e1e8ed',
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  activeIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#28a745',
    marginRight: 8,
  },
  pausedIndicator: {
    backgroundColor: '#FF9500',
  },
  statusText: {
    fontSize: 14,
    color: '#28a745',
    fontWeight: '500',
  },
  pausedStatusText: {
    color: '#FF9500',
  },
  lastUpdateText: {
    fontSize: 12,
    color: '#666',
  },
  pausedNote: {
    fontSize: 12,
    color: '#FF9500',
    marginTop: 4,
    fontStyle: 'italic',
  },
  locationInfo: {
    padding: 16,
  },
  mapContainer: {
    height: 200,
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 12,
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  recenterButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: '#fff',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  markerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  destinationMarkerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  coordinatesContainer: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
  },
  coordinatesLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 8,
  },
  coordinatesGrid: {
    gap: 4,
  },
  coordinateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  coordinateLabel: {
    fontSize: 12,
    color: '#666',
    fontWeight: '500',
  },
  coordinateValue: {
    fontSize: 12,
    color: '#1a1a1a',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  accuracyText: {
    fontSize: 11,
    color: '#888',
    marginTop: 4,
  },
  headingText: {
    fontSize: 11,
    color: '#888',
  },
  speedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f0f7ff',
    borderRadius: 6,
    padding: 8,
  },
  speedText: {
    fontSize: 12,
    color: '#007AFF',
    fontWeight: '500',
    marginLeft: 4,
  },
  etaContainer: {
    backgroundColor: '#f0f7ff',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
  },
  etaLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
    marginBottom: 4,
  },
  etaText: {
    fontSize: 16,
    color: '#007AFF',
    fontWeight: '500',
  },
  distanceText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
    marginTop: 12,
    marginBottom: 4,
  },
  loadingSubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    lineHeight: 20,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  errorText: {
    fontSize: 16,
    color: '#dc3545',
    textAlign: 'center',
  },
}); 