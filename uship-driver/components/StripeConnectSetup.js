import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';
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
      
      // Debug logging for conditional logic
      console.log('🔍 Debug - Account Status Analysis:', {
        rawData: result.data,
        isConnected: result.data?.isConnected,
        accountId: result.data?.accountId,
        status: result.data?.status,
        chargesEnabled: result.data?.chargesEnabled,
        payoutsEnabled: result.data?.payoutsEnabled,
        needsSetup: !result.data || !result.data.isConnected || !result.data.accountId,
        isPending: result.data?.isConnected && result.data?.status === 'pending',
        isComplete: result.data?.isConnected && result.data?.status === 'enabled' && result.data?.chargesEnabled && result.data?.payoutsEnabled
      });
    } catch (error) {
      console.error('Error checking account status:', {
        error: error.message,
        stack: error.stack,
        userId: currentUser.id
      });
      setError('Failed to check account status');
      // Set accountStatus to null when there's an error to ensure needsSetup is true
      setAccountStatus(null);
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
        return '#10b981'; // Green
      case 'pending':
        return '#f59e0b'; // Amber
      case 'not_connected':
        return '#ef4444'; // Red
      default:
        return '#6b7280'; // Grey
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

  // Determine if user has an existing account
  const hasExistingAccount = accountStatus?.isConnected && accountStatus?.accountId;
  const isFullyEnabled = accountStatus?.status === 'enabled' && accountStatus?.chargesEnabled && accountStatus?.payoutsEnabled;

  // Better logic to determine if user needs setup
  const needsSetup = !accountStatus || !accountStatus.isConnected || !accountStatus.accountId;
  const isPending = accountStatus?.isConnected && accountStatus?.status === 'pending';
  const isComplete = accountStatus?.isConnected && accountStatus?.status === 'enabled' && accountStatus?.chargesEnabled && accountStatus?.payoutsEnabled;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseButton}>
              <Ionicons name="close" size={24} color="#6b7280" />
            </TouchableOpacity>
            <View style={styles.modalTitleContainer}>
              <Ionicons name="card" size={20} color="#434fa8" />
              <Text style={styles.modalTitle}>
                {needsSetup ? 'Set Up Payment Account' : 'Edit Payment Account'}
              </Text>
            </View>
            <View style={styles.modalSpacer} />
          </View>

          <ScrollView style={styles.modalContent} showsVerticalScrollIndicator={false}>
            {accountStatus && (
              <View style={[styles.statusContainer, { borderColor: getStatusColor(accountStatus.status) }]}>
                <View style={[styles.statusDot, { backgroundColor: getStatusColor(accountStatus.status) }]} />
                <Text style={[styles.statusText, { color: getStatusColor(accountStatus.status) }]}>
                  {getStatusText(accountStatus.status)}
                </Text>
              </View>
            )}

            {isComplete ? (
              <View style={styles.successContainer}>
                <Ionicons name="checkmark-circle" size={48} color="#10b981" />
                <Text style={styles.successText}>Your payment account is fully set up and ready to receive payments!</Text>
                
                <View style={styles.accountDetailsContainer}>
                  <Text style={styles.accountDetailsTitle}>Account Details:</Text>
                  <View style={styles.accountDetailRow}>
                    <Text style={styles.accountDetailLabel}>Account ID:</Text>
                    <Text style={styles.accountDetailValue}>{accountStatus?.accountId}</Text>
                  </View>
                  <View style={styles.accountDetailRow}>
                    <Text style={styles.accountDetailLabel}>Charges Enabled:</Text>
                    <Text style={[styles.accountDetailValue, { color: accountStatus?.chargesEnabled ? '#10b981' : '#ef4444' }]}>
                      {accountStatus?.chargesEnabled ? 'Yes' : 'No'}
                    </Text>
                  </View>
                  <View style={styles.accountDetailRow}>
                    <Text style={styles.accountDetailLabel}>Payouts Enabled:</Text>
                    <Text style={[styles.accountDetailValue, { color: accountStatus?.payoutsEnabled ? '#10b981' : '#ef4444' }]}>
                      {accountStatus?.payoutsEnabled ? 'Yes' : 'No'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.iconContainer}>
                  <Ionicons name="wallet-outline" size={48} color="#434fa8" />
                </View>
                
                <Text style={styles.heading}>
                  {needsSetup ? 'Set Up Your Payment Account' : 'Complete Your Payment Setup'}
                </Text>
                
                <Text style={styles.description}>
                  {needsSetup 
                    ? 'To receive payments for your deliveries, you\'ll need to set up a Stripe account. This process includes:'
                    : 'Your payment account setup is incomplete. You need to finish the verification process to receive payments.'
                  }
                </Text>
                
                {needsSetup && (
                  <View style={styles.stepsContainer}>
                    <View style={styles.step}>
                      <Ionicons name="person-outline" size={24} color="#434fa8" />
                      <Text style={styles.stepText}>Verify your identity</Text>
                    </View>
                    
                    <View style={styles.step}>
                      <Ionicons name="card-outline" size={24} color="#434fa8" />
                      <Text style={styles.stepText}>Add your bank account</Text>
                    </View>
                    
                    <View style={styles.step}>
                      <Ionicons name="shield-checkmark-outline" size={24} color="#434fa8" />
                      <Text style={styles.stepText}>Complete verification</Text>
                    </View>
                  </View>
                )}

                {isPending && (
                  <View style={styles.pendingContainer}>
                    <Ionicons name="time-outline" size={24} color="#f59e0b" />
                    <Text style={styles.pendingText}>
                      Your account is pending verification. Please complete the remaining steps in your browser.
                    </Text>
                  </View>
                )}

                {error && (
                  <View style={styles.errorContainer}>
                    <Ionicons name="alert-circle-outline" size={24} color="#ef4444" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}
              </>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            {!isComplete && (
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
                      {needsSetup ? 'Start Setup' : 'Complete Setup'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
            
            {isComplete && (
              <TouchableOpacity
                style={styles.closeButton}
                onPress={onClose}
              >
                <Text style={styles.closeButtonText}>Close</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
    maxHeight: '95%', // Increased to 95% to show almost all content
    minHeight: '80%', // Added minimum height to ensure consistent sizing
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    backgroundColor: '#f8f9fa',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  modalCloseButton: {
    padding: 5,
  },
  modalTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
  },
  modalSpacer: {
    width: 34,
  },
  modalContent: {
    padding: 24,
    flex: 1,
  },
  modalFooter: {
    padding: 24,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 20,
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
    color: '#10b981',
    marginBottom: 24,
  },
  accountDetailsContainer: {
    width: '100%',
    backgroundColor: '#f8f9fa',
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  accountDetailsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 16,
    textAlign: 'center',
  },
  accountDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  accountDetailLabel: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },
  accountDetailValue: {
    fontSize: 14,
    color: '#1f2937',
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  iconContainer: {
    marginBottom: 20,
    alignItems: 'center',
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
    marginBottom: 24,
    lineHeight: 24,
  },
  stepsContainer: {
    width: '100%',
    marginBottom: 24,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: '#f9fafb',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  stepText: {
    fontSize: 16,
    color: '#333',
    marginLeft: 12,
  },
  pendingContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#fef3c7',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#f59e0b',
    marginBottom: 20,
  },
  pendingText: {
    fontSize: 14,
    color: '#92400e',
    marginLeft: 12,
    flex: 1,
    lineHeight: 20,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFE5E5',
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
  },
  errorText: {
    fontSize: 14,
    color: '#ef4444',
    marginLeft: 8,
    flex: 1,
  },
  setupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#434fa8',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 12,
    minHeight: 56,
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
  closeButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderRadius: 12,
    minHeight: 56,
  },
  closeButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6b7280',
  },
});

export default StripeConnectSetup; 