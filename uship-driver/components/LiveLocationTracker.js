import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import { isBackgroundLocationRunning } from '../services/locationService';

export default function LiveLocationTracker({ orderId, destinationCoords, onClose, compact = false, isPaused = false }) {
  const [currentLocation, setCurrentLocation] = useState(null);
  const [region, setRegion] = useState(null);
  const mapRef = useRef(null);
  
  // Check background location status
  const backgroundRunning = isBackgroundLocationRunning();
  
  // Get current location and set up map region
  useEffect(() => {
    const getCurrentLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          console.log('Location permission denied');
          return;
        }

        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        const newLocation = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };

        setCurrentLocation(newLocation);
        
        // Start zoomed to driver location, then show destination if available
        const driverRegion = {
          ...newLocation,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
        
        setRegion(driverRegion);
        
        // If we have a destination, show both after a short delay
        if (destinationCoords) {
          setTimeout(() => {
            const latDelta = Math.abs(newLocation.latitude - destinationCoords.lat) * 1.5;
            const lonDelta = Math.abs(newLocation.longitude - destinationCoords.lon) * 1.5;
            
            setRegion({
              latitude: (newLocation.latitude + destinationCoords.lat) / 2,
              longitude: (newLocation.longitude + destinationCoords.lon) / 2,
              latitudeDelta: Math.max(latDelta, 0.01),
              longitudeDelta: Math.max(lonDelta, 0.01),
            });
          }, 2000); // Show both locations after 2 seconds
        }
      } catch (error) {
        console.error('Error getting location:', error);
      }
    };

    if (!isPaused) {
      getCurrentLocation();
      
      // Update location every 10 seconds when not paused
      const locationInterval = setInterval(getCurrentLocation, 10000);
      return () => clearInterval(locationInterval);
    }
  }, [destinationCoords, isPaused]);
  
  return (
    <View style={[compact ? styles.compactContainer : styles.container, styles.locationSharingContainer]}>
      <View style={styles.mainContent}>
        <View style={styles.locationRow}>
          <Ionicons name="location" size={20} color={isPaused ? "#f59e0b" : "#10b981"} />
          <Text style={[styles.locationSharingText, isPaused && styles.pausedLocationText]}>
            {isPaused ? 'Your location sharing is paused. For navigation please open in maps.' : 'Your location is being shared with the customer. For navigation please open in maps.'}
          </Text>
        </View>
      </View>
      
      {/* Map View - Show driver location and destination */}
      {!isPaused && currentLocation && region && (
        <View style={[styles.mapContainer, compact && styles.compactMapContainer]}>
          <MapView
            ref={mapRef}
            style={styles.map}
            region={region}
            showsUserLocation={true}
            showsMyLocationButton={false}
            showsCompass={true}
            rotateEnabled={false}
            scrollEnabled={true}
            zoomEnabled={true}
            initialRegion={{
              ...currentLocation,
              latitudeDelta: 0.01,
              longitudeDelta: 0.01,
            }}
          >
            {/* Driver's current location marker */}
            <Marker
              coordinate={currentLocation}
              title="Your Location"
              description="Driver's current position"
            >
              <View style={styles.driverMarker}>
                <View style={styles.driverMarkerDot} />
                <View style={styles.driverMarkerPulse} />
              </View>
            </Marker>
            
            {/* Destination marker */}
            {destinationCoords && (
              <Marker
                coordinate={{
                  latitude: destinationCoords.lat,
                  longitude: destinationCoords.lon,
                }}
                title="Destination"
                description="Package drop-off location"
              >
                <View style={styles.destinationMarker}>
                  <Ionicons name="location" size={20} color="#ef4444" />
                </View>
              </Marker>
            )}
          </MapView>
          
          {/* Focus on Driver Button */}
          <TouchableOpacity 
            style={styles.focusButton}
            onPress={() => {
              if (mapRef.current && currentLocation) {
                mapRef.current.animateToRegion({
                  ...currentLocation,
                  latitudeDelta: 0.01,
                  longitudeDelta: 0.01,
                }, 1000);
              }
            }}
          >
            <Ionicons name="locate" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
      
      {/* Debug Info - Show background location status */}
      <View style={styles.debugContainer}>
        <View style={styles.debugRow}>
          <Ionicons 
            name={isPaused ? "pause-circle" : (backgroundRunning ? "checkmark-circle" : "close-circle")} 
            size={16} 
            color={isPaused ? "#f59e0b" : (backgroundRunning ? "#10b981" : "#ef4444")} 
          />
          <Text style={styles.debugText}>
            Background: {isPaused ? "Paused" : (backgroundRunning ? "Active" : "Inactive")}
          </Text>
        </View>
        <Text style={styles.debugSubtext}>
          {isPaused 
            ? "Location sharing is paused - no updates being sent" 
            : backgroundRunning 
              ? "Location updates continue when app is closed" 
              : "Location stops when app is closed"
          }
        </Text>
      </View>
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
  locationSharingContainer: {
    padding: 16,
    backgroundColor: '#f0f4ff',
    borderRadius: 12,
    marginTop: 16,
    width: '100%',
  },
  mainContent: {
    marginBottom: 12,
  },
  mapContainer: {
    height: 200,
    marginBottom: 12,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  map: {
    flex: 1,
  },
  compactMapContainer: {
    height: 150,
    marginBottom: 8,
  },
  driverMarker: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverMarkerDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#10b981',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  driverMarkerPulse: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(16, 185, 129, 0.3)',
    borderWidth: 2,
    borderColor: 'rgba(16, 185, 129, 0.5)',
    animation: 'pulse 2s infinite',
  },
  destinationMarker: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  focusButton: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#434fa8',
    width: 44,
    height: 44,
    borderRadius: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationSharingText: {
    fontSize: 14,
    color: '#10b981',
    fontWeight: '500',
    marginLeft: 8,
    flex: 1,
  },
  pausedLocationText: {
    color: '#f59e0b',
  },
  pausedRow: {
    marginLeft: 28, // Align with text (icon width + margin)
    marginTop: 4,
  },
  pausedText: {
    fontSize: 12,
    color: '#f59e0b',
    fontStyle: 'italic',
  },
  debugContainer: {
    padding: 12,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  debugRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  debugText: {
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 8,
    color: '#374151',
  },
  debugSubtext: {
    fontSize: 10,
    color: '#6b7280',
    textAlign: 'left',
    marginLeft: 24, // Align with debug text
    lineHeight: 14,
  },
}); 