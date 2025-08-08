import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';

const StripeConnectSetup = ({ visible, onClose, currentUser }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [accountStatus, setAccountStatus] = useState(null);
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);

  useEffect(() => {
    if (visible && currentUser?.id) {
      checkAccountStatus();
    }
  }, [visible, currentUser]);

  const checkAccountStatus = async () => {
    try {
      console.log('Checking account status for user:', currentUser.id);
      const getConnectAccountStatus = httpsCallable(functions, 'getConnectAccountStatus');
      const result = await getConnectAccountStatus({ driverId: currentUser.id });
      console.log('Account status response:', JSON.stringify(result.data, null, 2));
      setAccountStatus(result.data);
    } catch (error) {
      console.error('Error checking account status:', {
        error: error.message,
        stack: error.stack,
        userId: currentUser.id
      });
      setError('Failed to check account status');
    }
  };

  const handleSetupAccount = async () => {
    setLoading(true);
    setError(null);
    
    try {
      // Create Connect account
      const createConnectAccount = httpsCallable(functions, 'createConnectAccount');
      await createConnectAccount({ driverId: currentUser.id, driverInfo: currentUser });
      
      // Create onboarding link
      const createConnectOnboardingLink = httpsCallable(functions, 'createConnectOnboardingLink');
      const result = await createConnectOnboardingLink({ driverId: currentUser.id });
      
      // Open the onboarding URL
      const supported = await Linking.canOpenURL(result.data.url);
      if (supported) {
        await Linking.openURL(result.data.url);
        
        // Show instructions to user
        Alert.alert(
          'Setup Started',
          'The Stripe verification page is now open in your browser. Follow these steps:\n\n' +
          '1. Enter your personal information\n' +
          '2. Add your bank account details\n' +
          '3. Complete identity verification\n\n' +
          'After completing the setup, return to the app.',
          [{ text: 'Got it!' }]
        );
      } else {
        throw new Error('Unable to open setup link');
      }
      
      // Close the modal
      onClose();
      
    } catch (error) {
      console.error('Error setting up Connect account:', error);
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'enabled':
        return '#4CAF50';
      case 'pending':
        return '#FFC107';
      case 'not_connected':
        return '#FF3B30';
      default:
        return '#666';
    }
  };

  const getStatusText = (status) => {
    switch (status) {
      case 'enabled':
        return 'Account Enabled';
      case 'pending':
        return 'Setup Pending';
      case 'not_connected':
        return 'Not Connected';
      default:
        return 'Unknown Status';
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={onClose}>
            <Ionicons name="arrow-back" size={24} color="#007AFF" />
          </TouchableOpacity>
          <Text style={styles.title}>Set Up Payments</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.content}>
          <View style={styles.section}>
            {accountStatus && (
              <View style={[styles.statusContainer, { borderColor: getStatusColor(accountStatus.status) }]}>
                <View style={[styles.statusDot, { backgroundColor: getStatusColor(accountStatus.status) }]} />
                <Text style={[styles.statusText, { color: getStatusColor(accountStatus.status) }]}>
                  {getStatusText(accountStatus.status)}
                </Text>
              </View>
            )}

            {accountStatus?.isConnected && accountStatus.status === 'enabled' ? (
              <View style={styles.successContainer}>
                <Ionicons name="checkmark-circle" size={48} color="#4CAF50" />
                <Text style={styles.successText}>Your payment account is fully set up and ready to receive payments!</Text>
              </View>
            ) : (
              <>
                <View style={styles.iconContainer}>
                  <Ionicons name="wallet-outline" size={48} color="#007AFF" />
                </View>
                
                <Text style={styles.heading}>
                  Set Up Your Payment Account
                </Text>
                
                <Text style={styles.description}>
                  To receive payments for your deliveries, you'll need to set up a Stripe account. This process includes:
                </Text>
                
                <View style={styles.stepsContainer}>
                  <View style={styles.step}>
                    <Ionicons name="person-outline" size={24} color="#007AFF" />
                    <Text style={styles.stepText}>Verify your identity</Text>
                  </View>
                  
                  <View style={styles.step}>
                    <Ionicons name="card-outline" size={24} color="#007AFF" />
                    <Text style={styles.stepText}>Add your bank account</Text>
                  </View>
                  
                  <View style={styles.step}>
                    <Ionicons name="shield-checkmark-outline" size={24} color="#007AFF" />
                    <Text style={styles.stepText}>Complete verification</Text>
                  </View>
                </View>

                {error && (
                  <View style={styles.errorContainer}>
                    <Ionicons name="alert-circle-outline" size={24} color="#FF3B30" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={[styles.setupButton, loading && styles.setupButtonDisabled]}
                  onPress={handleSetupAccount}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="arrow-forward" size={20} color="#fff" />
                      <Text style={styles.setupButtonText}>
                        {accountStatus?.isConnected ? 'Complete Setup' : 'Start Setup'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    paddingTop: 60,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  backButton: {
    padding: 5,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  headerSpacer: {
    width: 34,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 24,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
  },
  successContainer: {
    alignItems: 'center',
    padding: 20,
  },
  successText: {
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
    color: '#4CAF50',
  },
  iconContainer: {
    marginBottom: 24,
  },
  heading: {
    fontSize: 24,
    fontWeight: '600',
    color: '#1a1a1a',
    textAlign: 'center',
    marginBottom: 16,
  },
  description: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 24,
  },
  stepsContainer: {
    width: '100%',
    marginBottom: 32,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: '#f8f9fa',
    padding: 16,
    borderRadius: 12,
  },
  stepText: {
    fontSize: 16,
    color: '#333',
    marginLeft: 12,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFE5E5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 24,
  },
  errorText: {
    fontSize: 14,
    color: '#FF3B30',
    marginLeft: 8,
    flex: 1,
  },
  setupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#007AFF',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 16,
  },
  setupButtonDisabled: {
    backgroundColor: '#ccc',
  },
  setupButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
    marginLeft: 8,
  },
});

export default StripeConnectSetup; 