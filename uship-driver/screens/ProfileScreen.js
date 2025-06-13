import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  Alert, 
  ScrollView, 
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Linking,
  RefreshControl
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import StripeConnectSetup from '../components/StripeConnectSetup';
import { getConnectAccountBalance, createPayoutToBank, updateExternalPayoutAccount } from '../services/paymentService';

export default function ProfileScreen({ currentUser, onLogout, updateUser, navigation }) {
  // Edit profile modal states
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    username: '',
    email: '',
    phoneNumber: '',
    role: ''
  });

  // Stripe Connect modal state
  const [showStripeConnectModal, setShowStripeConnectModal] = useState(false);

  const [balance, setBalance] = useState(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [processingPayout, setProcessingPayout] = useState(false);
  const [updatingBankAccount, setUpdatingBankAccount] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (currentUser?.id) {
      loadBalance();
    }
  }, [currentUser]);

  const loadBalance = async () => {
    try {
      setLoadingBalance(true);
      const balanceData = await getConnectAccountBalance(currentUser.id);
      setBalance(balanceData);
    } catch (error) {
      console.error('Error loading balance:', error);
    } finally {
      setLoadingBalance(false);
    }
  };

  const handleEditProfile = () => {
    setProfileForm({
      username: currentUser.username || '',
      email: currentUser.email || '',
      phoneNumber: currentUser.phoneNumber || '',
      role: currentUser.role || ''
    });
    setShowEditProfileModal(true);
  };

  const handleSaveProfile = async () => {
    if (!profileForm.username || !profileForm.email) {
      Alert.alert('Error', 'Username and email are required');
      return;
    }

    setEditingProfile(true);
    
    try {
      const { db } = await import('../config/firebase');
      const { doc, updateDoc } = await import('firebase/firestore');

      // Update in Firestore
      await updateDoc(doc(db, 'drivers', currentUser.id), {
        username: profileForm.username,
        email: profileForm.email,
        phoneNumber: profileForm.phoneNumber,
        role: profileForm.role,
        updatedAt: new Date()
      });

      // Update local storage
      const updatedUser = {
        ...currentUser,
        username: profileForm.username,
        email: profileForm.email,
        phoneNumber: profileForm.phoneNumber,
        role: profileForm.role
      };
      
      await AsyncStorage.setItem('currentUser', JSON.stringify(updatedUser));
      updateUser(updatedUser);

      Alert.alert('Success', 'Profile updated successfully');
      setShowEditProfileModal(false);
    } catch (error) {
      console.error('Error updating profile:', error);
      Alert.alert('Error', 'Failed to update profile');
    }
    
    setEditingProfile(false);
  };

  const closeEditProfileModal = () => {
    setShowEditProfileModal(false);
    setProfileForm({
      username: '',
      email: '',
      phoneNumber: '',
      role: ''
    });
  };

  const handleCashOut = async () => {
    console.log('💵 Starting cash out process:', {
      driverId: currentUser.id,
      availableBalance: balance?.available,
      timestamp: new Date().toISOString()
    });

    if (!balance || balance.available <= 0) {
      console.error('❌ No available balance:', {
        balance,
        driverId: currentUser.id
      });
      Alert.alert('Error', 'No available balance to cash out');
      return;
    }

    Alert.alert(
      'Confirm Cash Out',
      `Are you sure you want to cash out $${balance.available.toFixed(2)} to your linked bank account?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            console.log('❌ Cash out cancelled by user');
          }
        },
        {
          text: 'Cash Out',
          onPress: async () => {
            try {
              console.log('✅ User confirmed cash out');
              setProcessingPayout(true);
              
              console.log('🔄 Initiating payout...', {
                amount: balance.available,
                driverId: currentUser.id
              });
              
              await createPayoutToBank(currentUser.id, balance.available);
              
              console.log('✅ Payout initiated successfully');
              Alert.alert('Success', 'Your payout has been initiated. It may take 2-3 business days to appear in your bank account.');
              
              console.log('🔄 Refreshing balance...');
              await loadBalance();
              console.log('✅ Balance refreshed');
            } catch (error) {
              console.error('❌ Error processing payout:', {
                error: error.message,
                stack: error.stack,
                driverId: currentUser.id,
                amount: balance.available,
                timestamp: new Date().toISOString()
              });
              Alert.alert('Error', error.message || 'Failed to process payout. Please try again.');
            } finally {
              setProcessingPayout(false);
              console.log('🏁 Cash out process completed');
            }
          }
        }
      ]
    );
  };

  const handleUpdateBankAccount = async () => {
    try {
      console.log('🔄 Starting bank account update process');
      setUpdatingBankAccount(true);
      
      const { url } = await updateExternalPayoutAccount(currentUser.id);
      
      // Open the Stripe Connect onboarding URL in the device's browser
      await Linking.openURL(url);
      
      console.log('✅ Bank account update URL opened');
    } catch (error) {
      console.error('❌ Error updating bank account:', {
        error: error.message,
        stack: error.stack,
        driverId: currentUser.id
      });
      Alert.alert('Error', error.message || 'Failed to update bank account. Please try again.');
    } finally {
      setUpdatingBankAccount(false);
    }
  };

  const onRefresh = React.useCallback(async () => {
    console.log('🔄 Refreshing profile data...');
    setRefreshing(true);
    try {
      await loadBalance();
      console.log('✅ Profile data refreshed');
    } catch (error) {
      console.error('❌ Error refreshing profile:', error);
    } finally {
      setRefreshing(false);
    }
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Profile</Text>
        <Text style={styles.subtitle}>Manage your account settings</Text>
        <TouchableOpacity 
          style={styles.refreshButton}
          onPress={onRefresh}
          disabled={refreshing}
        >
          <Ionicons 
            name="refresh" 
            size={24} 
            color="#007AFF" 
            style={[refreshing && styles.refreshingIcon]} 
          />
        </TouchableOpacity>
      </View>

      <ScrollView 
        style={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#007AFF']}
            tintColor="#007AFF"
          />
        }
      >
        {/* Profile Info Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="person-outline" size={24} color="#007AFF" />
            <Text style={styles.sectionTitle}>Profile Information</Text>
          </View>

          <View style={styles.profileInfo}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Username</Text>
              <Text style={styles.infoValue}>{currentUser?.username || 'Not set'}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={styles.infoValue}>{currentUser?.email || 'Not set'}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Phone</Text>
              <Text style={styles.infoValue}>{currentUser?.phoneNumber || 'Not set'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Role</Text>
              <Text style={styles.infoValue}>{currentUser?.role || 'Driver'}</Text>
            </View>
          </View>
                
          <TouchableOpacity
            style={styles.editButton}
            onPress={handleEditProfile}
          >
            <Ionicons name="pencil" size={20} color="#fff" />
            <Text style={styles.editButtonText}>Edit Profile</Text>
          </TouchableOpacity>
        </View>

        {/* Payment Setup Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ionicons name="wallet-outline" size={24} color="#007AFF" />
            <Text style={styles.sectionTitle}>Payment Setup</Text>
          </View>
          
          {loadingBalance ? (
            <View style={styles.balanceContainer}>
              <ActivityIndicator color="#007AFF" />
            </View>
          ) : balance ? (
            <View style={styles.balanceContainer}>
              <View style={styles.balanceRow}>
                <Text style={styles.balanceLabel}>Available Balance</Text>
                <Text style={styles.balanceAmount}>
                  ${balance.available.toFixed(2)} {balance.currency.toUpperCase()}
                </Text>
              </View>
              <View style={styles.balanceRow}>
                <Text style={styles.balanceLabel}>Pending Balance</Text>
                <Text style={styles.balanceAmount}>
                  ${balance.pending.toFixed(2)} {balance.currency.toUpperCase()}
                </Text>
              </View>
              <View style={styles.bankAccountActions}>
                <TouchableOpacity
                  style={[styles.updateBankButton, updatingBankAccount && styles.updateBankButtonDisabled]}
                  onPress={handleUpdateBankAccount}
                  disabled={updatingBankAccount}
                >
                  <Ionicons name="card-outline" size={20} color="#fff" />
                  <Text style={styles.updateBankButtonText}>
                    {updatingBankAccount ? 'Updating...' : 'Update Bank Account'}
                  </Text>
                </TouchableOpacity>
                {balance.available > 0 && (
                  <TouchableOpacity
                    style={[styles.cashOutButton, processingPayout && styles.cashOutButtonDisabled]}
                    onPress={handleCashOut}
                    disabled={processingPayout}
                  >
                    <Ionicons name="cash-outline" size={20} color="#fff" />
                    <Text style={styles.cashOutButtonText}>
                      {processingPayout ? 'Processing...' : 'Cash Out'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ) : (
            <Text style={styles.setupPrompt}>
              Please set up your payment account to receive payments
            </Text>
          )}
          
          <TouchableOpacity
            style={styles.paymentButton}
            onPress={() => setShowStripeConnectModal(true)}
          >
            <Ionicons name="card-outline" size={20} color="#fff" />
            <Text style={styles.paymentButtonText}>
              {balance ? 'Manage Payment Account' : 'Set Up Payment Account'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Logout Section */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={onLogout}
          >
            <Ionicons name="log-out-outline" size={20} color="#dc3545" />
            <Text style={styles.logoutButtonText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={showEditProfileModal}
        animationType="slide"
        transparent={true}
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalContainer}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity onPress={closeEditProfileModal}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Username</Text>
              <TextInput
                style={styles.input}
                value={profileForm.username}
                onChangeText={(text) => setProfileForm({ ...profileForm, username: text })}
                placeholder="Enter username"
              />
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={profileForm.email}
                onChangeText={(text) => setProfileForm({ ...profileForm, email: text })}
                placeholder="Enter email"
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Phone Number</Text>
              <TextInput
                style={styles.input}
                value={profileForm.phoneNumber}
                onChangeText={(text) => setProfileForm({ ...profileForm, phoneNumber: text })}
                placeholder="Enter phone number"
                keyboardType="phone-pad"
              />
            </View>

            <TouchableOpacity
              style={[styles.saveButton, editingProfile && styles.saveButtonDisabled]}
              onPress={handleSaveProfile}
              disabled={editingProfile}
            >
              {editingProfile ? (
                <Text style={styles.saveButtonText}>Saving...</Text>
              ) : (
                <Text style={styles.saveButtonText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Stripe Connect Setup Modal */}
      <StripeConnectSetup
        visible={showStripeConnectModal}
        onClose={() => setShowStripeConnectModal(false)}
        currentUser={currentUser}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    padding: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e1e8ed',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1a1a1a',
  },
  subtitle: {
    fontSize: 16,
    color: '#666',
    marginTop: 4,
  },
  content: {
    flex: 1,
  },
  section: {
    backgroundColor: '#fff',
    marginTop: 20,
    padding: 20,
    borderRadius: 10,
    marginHorizontal: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginLeft: 10,
  },
  profileInfo: {
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  infoLabel: {
    fontSize: 16,
    color: '#666',
  },
  infoValue: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    padding: 12,
    borderRadius: 8,
  },
  editButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  paymentButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#007AFF',
    padding: 12,
    borderRadius: 8,
  },
  paymentButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#dc3545',
  },
  logoutButtonText: {
    color: '#dc3545',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  formGroup: {
    marginBottom: 15,
  },
  label: {
    fontSize: 16,
    color: '#666',
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    color: '#333',
  },
  saveButton: {
    backgroundColor: '#007AFF',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 20,
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  balanceContainer: {
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    padding: 16,
    marginBottom: 16,
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  balanceLabel: {
    fontSize: 16,
    color: '#666',
  },
  balanceAmount: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  setupPrompt: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 16,
  },
  cashOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#28a745',
    padding: 12,
    borderRadius: 8,
    marginTop: 12,
  },
  cashOutButtonDisabled: {
    opacity: 0.7,
  },
  cashOutButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  bankAccountActions: {
    marginTop: 12,
    gap: 8,
  },
  updateBankButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#6c757d',
    padding: 12,
    borderRadius: 8,
  },
  updateBankButtonDisabled: {
    opacity: 0.7,
  },
  updateBankButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  refreshButton: {
    padding: 8,
  },
  refreshingIcon: {
    opacity: 0.5,
  },
}); 