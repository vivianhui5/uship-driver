import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isBackgroundLocationRunning } from '../services/locationService';

export default function LiveLocationTracker({ orderId, destinationCoords, onClose, compact = false, isPaused = false }) {
  // Check background location status
  const backgroundRunning = isBackgroundLocationRunning();
  
  return (
    <View style={[compact ? styles.compactContainer : styles.container, styles.locationSharingContainer]}>
      <View style={styles.mainContent}>
        <View style={styles.locationRow}>
          <Ionicons name="location" size={20} color={isPaused ? "#f59e0b" : "#10b981"} />
          <Text style={[styles.locationSharingText, isPaused && styles.pausedLocationText]}>
            {isPaused ? 'Your location sharing is paused' : 'Your location is being shared with the customer'}
          </Text>
        </View>
      </View>
      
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