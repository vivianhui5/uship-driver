import React from 'react';
import { TouchableOpacity, Text, StyleSheet, Alert, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Linking } from 'react-native';

const RedirectMap = ({ order, style = {} }) => {
  const openAppleMaps = () => {
    try {
      let url;
      
      if (Platform.OS === 'ios') {
        // For iOS, use Apple Maps
        if (order.status === 'accepted') {
          // Order accepted but not picked up: Current Location -> Pickup -> Destination
          const pickup = encodeURIComponent(order.pickupAddress || '');
          const destination = encodeURIComponent(order.destinationAddress || '');
          url = `http://maps.apple.com/?saddr=Current+Location&daddr=${pickup}+to:${destination}`;
        } else if (order.status === 'on-the-way') {
          // Order picked up: Current Location -> Destination
          const destination = encodeURIComponent(order.destinationAddress || '');
          url = `http://maps.apple.com/?saddr=Current+Location&daddr=${destination}`;
        } else {
          // For other statuses, show pickup to destination
          const pickup = encodeURIComponent(order.pickupAddress || '');
          const destination = encodeURIComponent(order.destinationAddress || '');
          url = `http://maps.apple.com/?saddr=${pickup}&daddr=${destination}`;
        }
      } else {
        // For Android, use Google Maps
        if (order.status === 'accepted') {
          // Order accepted but not picked up: Current Location -> Pickup -> Destination
          const pickup = encodeURIComponent(order.pickupAddress || '');
          const destination = encodeURIComponent(order.destinationAddress || '');
          url = `https://www.google.com/maps/dir/?api=1&origin=Current+Location&destination=${destination}&waypoints=${pickup}`;
        } else if (order.status === 'on-the-way') {
          // Order picked up: Current Location -> Destination
          const destination = encodeURIComponent(order.destinationAddress || '');
          url = `https://www.google.com/maps/dir/?api=1&origin=Current+Location&destination=${destination}`;
        } else {
          // For other statuses, show pickup to destination
          const pickup = encodeURIComponent(order.pickupAddress || '');
          const destination = encodeURIComponent(order.destinationAddress || '');
          url = `https://www.google.com/maps/dir/?api=1&origin=${pickup}&destination=${destination}`;
        }
      }

      Linking.openURL(url).catch(() => {
        Alert.alert(
          'Error',
          'Unable to open maps. Please make sure you have a maps app installed.',
          [{ text: 'OK' }]
        );
      });
    } catch (error) {
      console.error('Error opening maps:', error);
      Alert.alert(
        'Error',
        'Unable to open maps. Please try again.',
        [{ text: 'OK' }]
      );
    }
  };

  // Don't render if we don't have valid addresses
  if (!order.pickupAddress || !order.destinationAddress) {
    return null;
  }

  return (
    <TouchableOpacity style={[styles.mapsButton, style]} onPress={openAppleMaps}>
      <Ionicons name="map-outline" size={14} color="#434fa8" />
      <Text style={styles.mapsButtonText}>Open in Maps</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  mapsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f9fa',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e8ed',
    marginTop: 8,
    marginBottom: 12,
    width: '100%',
  },
  mapsButtonText: {
    color: '#434fa8',
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 6,
  },
});

export default RedirectMap;
