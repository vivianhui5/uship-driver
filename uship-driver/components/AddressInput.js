import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';
import { Ionicons } from '@expo/vector-icons';
import { RecentAddressesService } from '../services/recentAddressesService';

export default function AddressInput({ 
  label,
  placeholder,
  value,
  onChangeText,
  onSelectAddress,
  style,
  icon = 'location-outline'
}) {
  const [predictions, setPredictions] = useState([]);
  const [showPredictions, setShowPredictions] = useState(false);
  const [recentAddresses, setRecentAddresses] = useState([]);
  const [showRecentAddresses, setShowRecentAddresses] = useState(false);
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);

  // Load recent addresses when component mounts
  useEffect(() => {
    loadRecentAddresses();
  }, []);

  const loadRecentAddresses = async () => {
    try {
      const addresses = await RecentAddressesService.getRecentAddresses();
      setRecentAddresses(addresses);
    } catch (error) {
      console.error('Error loading recent addresses:', error);
    }
  };

  const searchAddress = async (text) => {
    onChangeText(text);
    
    if (!text.trim()) {
      setPredictions([]);
      setShowPredictions(false);
      // Show recent addresses when input is empty
      setShowRecentAddresses(recentAddresses.length > 0);
      return;
    }

    // Hide recent addresses when typing
    setShowRecentAddresses(false);

    try {
      // Use secure Cloud Function instead of direct API call
      const getPlaceSuggestions = httpsCallable(functions, 'getPlaceSuggestions');
      const result = await getPlaceSuggestions({ input: text });
      
      if (result.data.predictions) {
        setPredictions(result.data.predictions);
        setShowPredictions(true);
      }
    } catch (error) {
      console.error('Error fetching address predictions:', error);
      setPredictions([]);
      setShowPredictions(false);
    }
  };

  const handleSelectAddress = async (placeId) => {
    try {
      // Use secure Cloud Function instead of direct API call
      const getPlaceDetails = httpsCallable(functions, 'getPlaceDetails');
      const result = await getPlaceDetails({ placeId });
      
      if (result.data) {
        const address = result.data.formatted_address;
        const coords = {
          lat: result.data.geometry?.location?.lat,
          lng: result.data.geometry?.location?.lng
        };
        
        console.log('📍 Place details from Cloud Function:', {
          address,
          coords,
          fullGeometry: result.data.geometry
        });
        
        const addressData = {
          formatted_address: address,
          display_name: address,
          geometry: result.data.geometry,
          lat: result.data.geometry?.location?.lat,
          lon: result.data.geometry?.location?.lng
        };
        
        onChangeText(address);
        onSelectAddress(addressData);
        
        // Save to recent addresses
        await RecentAddressesService.addRecentAddress(addressData);
        await loadRecentAddresses(); // Refresh the list
        
        setShowPredictions(false);
        setShowRecentAddresses(false);
        setPredictions([]);
      }
    } catch (error) {
      console.error('Error getting place details:', error);
    }
  };

  const handleSelectRecentAddress = async (recentAddress) => {
    onChangeText(recentAddress.formatted_address);
    onSelectAddress({
      formatted_address: recentAddress.formatted_address,
      display_name: recentAddress.display_name,
      lat: recentAddress.lat,
      lon: recentAddress.lon
    });
    setShowRecentAddresses(false);
  };

  const handleRemoveRecentAddress = async (addressToRemove) => {
    await RecentAddressesService.removeRecentAddress(addressToRemove);
    await loadRecentAddresses(); // Refresh the list
  };

  return (
    <View style={[styles.container, style]}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputWrapper}>
        <Ionicons name={icon} size={20} color="#666" style={styles.inputIcon} />
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          value={value}
          onChangeText={searchAddress}
          onFocus={() => {
            if (!value.trim() && recentAddresses.length > 0) {
              setShowRecentAddresses(true);
            }
          }}
          placeholderTextColor="#999"
        />
        {value ? (
          <TouchableOpacity onPress={() => {
            onChangeText('');
            setPredictions([]);
            setShowPredictions(false);
            // Show recent addresses when clearing input
            if (recentAddresses.length > 0) {
              setShowRecentAddresses(true);
            }
          }}>
            <Ionicons name="close-circle" size={20} color="#999" />
          </TouchableOpacity>
        ) : null}
      </View>
      
      {/* Recent Addresses */}
      {showRecentAddresses && recentAddresses.length > 0 && (
        <View style={styles.recentAddressesContainer}>
          <View style={styles.recentHeader}>
            <Text style={styles.recentHeaderText}>Recent Searches</Text>
            <TouchableOpacity onPress={() => setShowRecentAddresses(false)}>
              <Ionicons name="close" size={16} color="#666" />
            </TouchableOpacity>
          </View>
          <ScrollView 
            style={styles.recentAddressesScrollView}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
          >
            {recentAddresses.map((recentAddress, index) => (
              <TouchableOpacity
                key={`${recentAddress.formatted_address}-${index}`}
                style={styles.recentAddressItem}
                onPress={() => handleSelectRecentAddress(recentAddress)}
              >
                <View style={styles.recentAddressContent}>
                  <Ionicons name="time-outline" size={16} color="#666" />
                  <Text style={styles.recentAddressText} numberOfLines={2}>
                    {recentAddress.formatted_address}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleRemoveRecentAddress(recentAddress.formatted_address)}
                  style={styles.removeRecentButton}
                >
                  <Ionicons name="close-circle" size={16} color="#999" />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
      
      {showPredictions && predictions.length > 0 && (
        <View style={styles.predictionsContainer}>
          <ScrollView 
            style={styles.predictionsScrollView}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
          >
            {predictions.slice(0, 5).map((prediction) => (
              <TouchableOpacity
                key={prediction.place_id}
                style={styles.predictionItem}
                onPress={() => handleSelectAddress(prediction.place_id)}
              >
                <Ionicons name="location-outline" size={16} color="#434fa8" />
                <Text style={styles.predictionText} numberOfLines={2}>
                  {prediction.description}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
    fontWeight: '500',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e1e5e9',
    paddingHorizontal: 12,
    minHeight: 48,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: '#333',
    paddingVertical: 12,
  },
  predictionsContainer: {
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e5e9',
    marginTop: 4,
    maxHeight: 200,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
    overflow: 'hidden',
  },
  predictionsScrollView: {
    maxHeight: 200,
  },
  predictionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  predictionText: {
    flex: 1,
    fontSize: 14,
    color: '#333',
    marginLeft: 8,
  },
  // Recent addresses styles
  recentAddressesContainer: {
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e1e5e9',
    marginTop: 4,
    maxHeight: 200,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 5,
    overflow: 'hidden',
  },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    backgroundColor: '#f8f9fa',
  },
  recentHeaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  recentAddressesScrollView: {
    maxHeight: 150,
  },
  recentAddressItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  recentAddressContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  recentAddressText: {
    flex: 1,
    fontSize: 14,
    color: '#333',
    marginLeft: 8,
  },
  removeRecentButton: {
    padding: 4,
  },
});