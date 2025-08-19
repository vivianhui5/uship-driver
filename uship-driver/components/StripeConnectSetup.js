import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';
import { app } from '../config/firebase';

const StripeConnectSetup = ({ visible, onClose, currentUser, stripeStatus: propStripeStatus, checkingStripe: propCheckingStripe, onEditBankAccount }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [accountStatus, setAccountStatus] = useState(null);
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);

  useEffect(() => {
    if (visible && currentUser?.id) {
      if (propStripeStatus) {
        // Use the status passed from parent component
        setAccountStatus(propStripeStatus);
      } else {
        // Fallback to checking status ourselves
        checkAccountStatus();
      }
    }
  }, [visible, currentUser, propStripeStatus]);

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
      const accountResult = await createConnectAccount({ driverId: currentUser.id, driverInfo: currentUser });
      
      console.log('🔗 Stripe account result:', accountResult.data);
      
      // Create onboarding link
      const createConnectOnboardingLink = httpsCallable(functions, 'createConnectOnboardingLink');
      const result = await createConnectOnboardingLink({ driverId: currentUser.id });
      
      console.log('🔗 Stripe onboarding URL:', result.data.url);
      
      // Open the onboarding URL
      const supported = await Linking.canOpenURL(result.data.url);
      if (supported) {
        await Linking.openURL(result.data.url);
        
        // Show instructions to user
        Alert.alert(
          'Setup Started',
          'The Stripe verification page is now open in your browser. Complete the setup and return to the app to see your updated status.',
          [{ 
            text: 'Got it!',
            onPress: () => {
              // Close the modal
              onClose();
            }
          }]
        );
        
      } else {
        throw new Error('Unable to open setup link');
      }
      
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

  // Simplified logic - if charges and payouts are enabled, setup is complete
  const isComplete = accountStatus?.chargesEnabled && accountStatus?.payoutsEnabled;
  const needsSetup = !accountStatus || !accountStatus.isConnected || !isComplete;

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
            {propCheckingStripe ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#434fa8" />
                <Text style={styles.loadingText}>Checking payment account status...</Text>
              </View>
            ) : accountStatus ? (
              <>


                {isComplete ? (
                  <View style={styles.successContainer}>
                    <Ionicons name="checkmark-circle" size={48} color="#10b981" />
                    <Text style={styles.successText}>Payment Setup Complete</Text>
                    <Text style={styles.successSubtext}>Your account is ready to receive payments</Text>
                    
                    <View style={styles.actionButtonsContainer}>
                      <TouchableOpacity 
                        style={styles.editAccountButton}
                        onPress={() => {
                          onClose();
                          if (onEditBankAccount) {
                            onEditBankAccount();
                          }
                        }}
                      >
                        <Ionicons name="pencil" size={20} color="#434fa8" />
                        <Text style={styles.editAccountButtonText}>Edit Account</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <View style={styles.setupContainer}>
                    <Ionicons name="wallet-outline" size={48} color="#434fa8" />
                    <Text style={styles.setupText}>Payment Setup Required</Text>
                    <Text style={styles.setupSubtext}>Complete your Stripe account setup to receive payments</Text>
                    
                    <View style={styles.actionButtonsContainer}>
                      <TouchableOpacity 
                        style={styles.setupButton}
                        onPress={() => {
                          console.log('🔴 Setup button pressed');
                          handleSetupAccount();
                        }}
                        disabled={loading}
                      >
                        {loading ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <>
                            <Ionicons name="arrow-forward" size={20} color="#fff" />
                            <Text style={styles.setupButtonText}>Complete Setup</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </>
            ) : (
              <View style={styles.setupContainer}>
                <Ionicons name="wallet-outline" size={48} color="#434fa8" />
                <Text style={styles.setupText}>Set Up Payment Account</Text>
                <Text style={styles.setupSubtext}>Create your Stripe account to receive payments for deliveries</Text>
                
                <View style={styles.actionButtonsContainer}>
                  <TouchableOpacity 
                    style={styles.setupButton}
                    onPress={() => {
                      console.log('🔴 Start Setup button pressed');
                      handleSetupAccount();
                    }}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <>
                        <Ionicons name="arrow-forward" size={20} color="#fff" />
                        <Text style={styles.setupButtonText}>Start Setup</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>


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
    maxHeight: '80%',
    minHeight: '50%',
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
    padding: 20,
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
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 12,
    flex: 1,
    marginRight: 10,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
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
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6b7280',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#6b7280',
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
    width: '100%',
    gap: 12,
  },
  successSubtext: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
  },
  setupSubtext: {
    fontSize: 18,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  editAccountButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e0e7ff',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#c7d2fe',
  },
  editAccountButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#434fa8',
    marginLeft: 8,
  },
  setupContainer: {
    padding: 20,
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginBottom: 16,
  },
  setupText: {
    fontSize: 20,
    color: '#333',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 26,
    fontWeight: '600',
  },
});

export default StripeConnectSetup; 