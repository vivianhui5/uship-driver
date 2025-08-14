import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';
import { Ionicons } from '@expo/vector-icons';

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
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);

  const searchAddress = async (text) => {
    onChangeText(text);
    
    if (!text.trim()) {
      setPredictions([]);
      setShowPredictions(false);
      return;
    }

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
        
        onChangeText(address);
        onSelectAddress({
          formatted_address: address,
          display_name: address,
          geometry: result.data.geometry,
          lat: result.data.geometry?.location?.lat,
          lon: result.data.geometry?.location?.lng
        });
        setShowPredictions(false);
        setPredictions([]);
      }
    } catch (error) {
      console.error('Error getting place details:', error);
    }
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
          placeholderTextColor="#999"
        />
        {value ? (
          <TouchableOpacity onPress={() => {
            onChangeText('');
            setPredictions([]);
            setShowPredictions(false);
          }}>
            <Ionicons name="close-circle" size={20} color="#999" />
          </TouchableOpacity>
        ) : null}
      </View>
      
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
});