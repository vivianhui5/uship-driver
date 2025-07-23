import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Alert, TouchableOpacity, Platform, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { subscribeToDriverLocation, getEstimatedArrivalTime, calculateDistance } from '../services/locationService';
import { onSnapshot } from 'firebase/firestore';

export default function LiveLocationTracker({ orderId, destinationCoords, onClose, compact = false, isPaused = false }) {
  const [driverLocation, setDriverLocation] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [eta, setEta] = useState(null);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!orderId) {
      // If no orderId, wait for actual driver location before showing anything
      return;
    }

    console.log('Starting location tracking for order:', orderId);
    
    // Subscribe to driver location updates
    const unsubscribe = subscribeToDriverLocation(orderId, (location, paused = false) => {
      if (location) {
        setDriverLocation(location);
        setLastUpdate(new Date());
        setIsActive(true);
        
        // Calculate ETA from driver location to real destination coordinates
        if (destinationCoords && (destinationCoords.latitude || destinationCoords.lat) && (destinationCoords.longitude || destinationCoords.lon)) {
          // Normalize coordinate format for the calculation
          const normalizedDestination = {
            latitude: destinationCoords.latitude || destinationCoords.lat,
            longitude: destinationCoords.longitude || destinationCoords.lon
          };
          
          const etaInfo = getEstimatedArrivalTime(location, normalizedDestination);
          setEta(etaInfo);
        } else {
          setEta(null);
        }
      }
    });

    return () => {
      console.log('Cleaning up location subscription');
      unsubscribe();
    };
  }, [orderId, destinationCoords]);

  const setDummyData = () => {
    // Only set dummy data if we don't have real location data
    if (!driverLocation) {
    const dummyDriverLocation = {
        latitude: 37.7749, // Default to San Francisco
        longitude: -122.4194,
      timestamp: new Date(),
      accuracy: 12,
        speed: 25,
      heading: 45
    };
    
    setDriverLocation(dummyDriverLocation);
    setLastUpdate(new Date());
    setIsActive(true);
    }
    
    // Calculate ETA if we have destination coordinates
    if (destinationCoords && (destinationCoords.latitude || destinationCoords.lat) && (destinationCoords.longitude || destinationCoords.lon)) {
      const normalizedDestination = {
        latitude: destinationCoords.latitude || destinationCoords.lat,
        longitude: destinationCoords.longitude || destinationCoords.lon
      };
      
      const etaInfo = getEstimatedArrivalTime(driverLocation, normalizedDestination);
      setEta(etaInfo);
    } else {
      setEta(null);
    }
  };

  const formatETA = (minutes) => {
    if (minutes < 60) {
      return `${minutes} minutes`;
    } else {
      const hours = Math.floor(minutes / 60);
      const remainingMinutes = minutes % 60;
      if (remainingMinutes === 0) {
        return `${hours} hour${hours > 1 ? 's' : ''}`;
      } else {
        return `${hours} hour${hours > 1 ? 's' : ''} ${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''}`;
      }
    }
  };

  const formatLastUpdate = () => {
    if (!lastUpdate) return 'Never';
    const now = new Date();
    const diffInSeconds = Math.floor((now - lastUpdate) / 1000);
    
    if (diffInSeconds < 60) {
      return `${diffInSeconds} seconds ago`;
    } else if (diffInSeconds < 3600) {
      return `${Math.floor(diffInSeconds / 60)} minutes ago`;
    } else {
      return lastUpdate.toLocaleTimeString();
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
      <View style={[compact ? styles.compactContainer : styles.container, styles.errorContainer]}>
        <Text style={styles.errorText}>Error: {error}</Text>
        </View>
    );
  }

  if (!driverLocation) {
    return (
      <View style={[compact ? styles.compactContainer : styles.container, styles.loadingContainer]}>
        <Ionicons name="location-outline" size={32} color="#ccc" />
        <Text style={styles.loadingText}>Waiting for driver location...</Text>
        <Text style={styles.loadingSubtext}>
          Location sharing will begin when the driver starts the route
        </Text>
      </View>
    );
  }

  return (
    <View style={compact ? styles.compactContainer : styles.container}>
      <View style={styles.header}>
        <Ionicons name="location-outline" size={24} color="#666" />
        <Text style={styles.title}>Live Location Tracking</Text>
        {onClose && (
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <Ionicons name="close" size={24} color="#666" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.statusContainer}>
        <View style={styles.statusIndicator}>
          <View style={[styles.activeIndicator, isPaused && styles.pausedIndicator]} />
          <Text style={[styles.statusText, isPaused && styles.pausedStatusText]}>
            {isPaused ? 'Location sharing paused' : 'Driver location is being tracked'}
          </Text>
        </View>
        <Text style={styles.lastUpdateText}>Last update: {formatLastUpdate()}</Text>
        {isPaused && (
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
                  latitude: driverLocation.latitude,
                  longitude: driverLocation.longitude,
                }}
                title="Driver Location"
                description={`Last updated: ${formatLastUpdate()}`}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                <View style={styles.markerContainer}>
                  <Ionicons name="location" size={24} color="#007AFF" />
                </View>
              </Marker>
              
              {destinationCoords && (
                <Marker
                  coordinate={{
                    latitude: destinationCoords.latitude || destinationCoords.lat,
                    longitude: destinationCoords.longitude || destinationCoords.lon,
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

          <View style={styles.coordinatesContainer}>
            <Text style={styles.coordinatesLabel}>Driver Location:</Text>
            <View style={styles.coordinatesGrid}>
              <View style={styles.coordinateRow}>
                <Text style={styles.coordinateLabel}>Latitude:</Text>
                <Text style={styles.coordinateValue}>
                  {driverLocation.latitude.toFixed(8)}°
                </Text>
              </View>
              <View style={styles.coordinateRow}>
                <Text style={styles.coordinateLabel}>Longitude:</Text>
                <Text style={styles.coordinateValue}>
                  {driverLocation.longitude.toFixed(8)}°
            </Text>
              </View>
            </View>
            {driverLocation.accuracy && (
              <Text style={styles.accuracyText}>
                Accuracy: ±{Math.round(driverLocation.accuracy)}m
              </Text>
            )}
            {driverLocation.heading !== undefined && (
              <Text style={styles.headingText}>
                Heading: {Math.round(driverLocation.heading)}°
              </Text>
            )}
          </View>

          {driverLocation.speed && driverLocation.speed > 0 && (
            <View style={styles.speedContainer}>
              <Ionicons name="speedometer-outline" size={16} color="#007AFF" />
              <Text style={styles.speedText}>
                {Math.round(driverLocation.speed * 3.6)} km/h
              </Text>
            </View>
          )}
        </View>
      )}

      {eta && (
        <View style={styles.etaContainer}>
          <Ionicons name="time-outline" size={20} color="#FF9500" />
          <View style={styles.etaInfo}>
            <Text style={styles.etaText} numberOfLines={2}>
              Estimated arrival: {formatETA(eta.estimatedMinutes)}
            </Text>
            <Text style={styles.distanceText}>
              Distance: {eta.distance.toFixed(1)} km
            </Text>
          </View>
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
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 14,
    color: '#dc3545',
    textAlign: 'center',
  },
}); 