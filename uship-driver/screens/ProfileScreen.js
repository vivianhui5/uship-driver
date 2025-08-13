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
import { useAuth } from '../context/AuthContext';
import StripeConnectSetup from '../components/StripeConnectSetup';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';
import ScreenHeader from '../components/ScreenHeader';

export default function ProfileScreen({ currentUser, onLogout, navigation }) {
  const { refreshProfile } = useAuth();
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);
  // Edit profile modal states
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [isProfileExpanded, setIsProfileExpanded] = useState(false);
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
  const [transactions, setTransactions] = useState([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [activePaymentTab, setActivePaymentTab] = useState('setup'); // 'setup' or 'history'
  
  // Reviews state
  const [reviewStats, setReviewStats] = useState(null);
  const [loadingReviews, setLoadingReviews] = useState(false);

  useEffect(() => {
    if (currentUser?.id) {
      loadBalance();
      loadTransactions();
      loadReviews();
    }
  }, [currentUser]);

  const loadBalance = async () => {
    try {
      setLoadingBalance(true);
      const getDriverBalance = httpsCallable(functions, 'getDriverBalance');
      const result = await getDriverBalance({ driverId: currentUser.id });
      setBalance(result.data);
    } catch (error) {
      console.error('Error loading balance:', error);
      setBalance({ available: 0, pending: 0, currency: 'usd' });
    } finally {
      setLoadingBalance(false);
    }
  };

  const loadTransactions = async () => {
    try {
      setLoadingTransactions(true);
      const getDriverTransactions = httpsCallable(functions, 'getDriverTransactions');
      const result = await getDriverTransactions({ driverId: currentUser.id });
      setTransactions(result.data);
    } catch (error) {
      console.error('Error loading transactions:', error);
      setTransactions([]);
    } finally {
      setLoadingTransactions(false);
    }
  };

  const loadReviews = async () => {
    try {
      console.log('🔄 ProfileScreen: Starting to load reviews');
      setLoadingReviews(true);
      
      // Ensure we have a valid user ID
      if (!currentUser?.id) {
        console.warn('⚠️ ProfileScreen: No current user ID available for loading reviews');
        console.log('📄 ProfileScreen: currentUser object:', currentUser);
        setReviews([]);
        setReviewStats(null);
        return;
      }
      
      console.log('✅ ProfileScreen: Valid user ID found:', currentUser.id);
      console.log('👤 ProfileScreen: Current user details:', {
        id: currentUser.id,
        email: currentUser.email,
        username: currentUser.username
      });
      
      console.log('📦 ProfileScreen: Importing simplified rating function');
      const { getDriverRating } = await import('../services/reviewService');
      
      console.log('⭐ ProfileScreen: Getting driver rating from driver document');
      const ratingData = await getDriverRating(currentUser.id);
      
      console.log('📥 ProfileScreen: Received rating data:', ratingData);
      
      // Convert rating data to expected stats format
      const statsData = {
        averageRating: ratingData.averageRating,
        totalReviews: ratingData.totalReviews,
        starCounts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } // We don't have individual star counts, just overall average
      };
      
      setReviewStats(statsData);
      console.log('✅ ProfileScreen: Successfully set reviews and stats state');
    } catch (error) {
      console.error('❌ ProfileScreen: Error loading reviews:', {
        message: error.message,
        code: error.code,
        stack: error.stack,
        currentUserId: currentUser?.id,
        currentUserEmail: currentUser?.email
      });
      setReviewStats(null);
    } finally {
      setLoadingReviews(false);
      console.log('🏁 ProfileScreen: Finished loading reviews (loadingReviews set to false)');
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

      // Refresh the profile in context
      await refreshProfile();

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
              
              const createDriverPayout = httpsCallable(functions, 'createDriverPayout');
              const result = await createDriverPayout({ 
                driverId: currentUser.id, 
                amount: balance.available 
              });
              
              console.log('✅ Payout initiated successfully:', result.data);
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
      
      const updateDriverBankAccount = httpsCallable(functions, 'updateDriverBankAccount');
      const result = await updateDriverBankAccount({ driverId: currentUser.id });
      
      // Open the Stripe Connect onboarding URL in the device's browser
      await Linking.openURL(result.data.url);
      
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
      await Promise.all([
        loadBalance(),
        loadTransactions(),
        loadReviews()
      ]);
      console.log('✅ Profile data refreshed');
    } catch (error) {
      console.error('❌ Error refreshing profile:', error);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        icon="person-outline"
        title="Profile"
      />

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
          <TouchableOpacity 
            style={styles.sectionHeader}
            onPress={() => setIsProfileExpanded(!isProfileExpanded)}
          >
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.sectionIconContainer}>
                <Ionicons name="person-outline" size={24} color="#007AFF" />
              </View>
              <View>
                <Text style={styles.sectionTitle}>Profile Information</Text>
                <Text style={styles.sectionSubtext}>
                  Manage your personal information.
                </Text>
              </View>
            </View>
            <View style={styles.sectionHeaderRight}>
              <Ionicons
                name={isProfileExpanded ? 'chevron-up' : 'chevron-down'}
                size={20}
                color="#666"
              />
            </View>
          </TouchableOpacity>

          {isProfileExpanded && (
            <View style={styles.sectionContent}>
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
          )}
        </View>
        
        {/* Reviews Section - Simplified */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.sectionIconContainer}>
                <Ionicons name="star-outline" size={24} color="#007AFF" />
              </View>
              <Text style={styles.sectionTitle}>Driver Rating</Text>
            </View>
          </View>

          <View style={styles.sectionContent}>
            {loadingReviews ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator color="#007AFF" />
                <Text style={styles.loadingText}>Loading rating...</Text>
              </View>
            ) : reviewStats && reviewStats.totalReviews > 0 ? (
              <View style={styles.simpleRatingContainer}>
                <View style={styles.ratingDisplay}>
                  <Text style={styles.ratingNumber}>{reviewStats.averageRating.toFixed(1)}</Text>
                  <View style={styles.starsRow}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Ionicons
                        key={star}
                        name={star <= Math.round(reviewStats.averageRating) ? 'star' : 'star-outline'}
                        size={24}
                        color="#FFD700"
                      />
                    ))}
                  </View>
                  <Text style={styles.reviewCount}>
                    Based on {reviewStats.totalReviews} review{reviewStats.totalReviews !== 1 ? 's' : ''}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.noRatingContainer}>
                <Ionicons name="star-outline" size={48} color="#CCC" />
                <Text style={styles.noRatingText}>No rating yet</Text>
                <Text style={styles.noRatingSubtext}>
                  Complete deliveries to start receiving customer reviews
                </Text>
              </View>
            )}
          </View>
        </View>
        
        {/* Combined Payment Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.sectionIconContainer}>
                <Ionicons name="wallet-outline" size={24} color="#007AFF" />
              </View>
              <Text style={styles.sectionTitle}>Payments</Text>
            </View>
          </View>

          {/* Payment Section Content */}
          <View style={styles.sectionContent}>
            <View style={styles.paymentToggle}>
              <TouchableOpacity
                style={[
                  styles.toggleButton,
                  activePaymentTab === 'setup' && styles.toggleButtonActive
                ]}
                onPress={() => setActivePaymentTab('setup')}
              >
                <Ionicons 
                  name="card-outline" 
                  size={20} 
                  color={activePaymentTab === 'setup' ? '#fff' : '#007AFF'} 
                />
                <Text style={[
                  styles.toggleButtonText,
                  activePaymentTab === 'setup' && styles.toggleButtonTextActive
                ]}>Payment Setup</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.toggleButton,
                  activePaymentTab === 'history' && styles.toggleButtonActive
                ]}
                onPress={() => setActivePaymentTab('history')}
              >
                <Ionicons 
                  name="time-outline" 
                  size={20} 
                  color={activePaymentTab === 'history' ? '#fff' : '#007AFF'} 
                />
                <Text style={[
                  styles.toggleButtonText,
                  activePaymentTab === 'history' && styles.toggleButtonTextActive
                ]}>Activity</Text>
              </TouchableOpacity>
            </View>

            {/* Rest of the payment section content */}
            {activePaymentTab === 'setup' ? (
              <View>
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
                          <Ionicons 
                            name="cash-outline" 
                            size={22} 
                            color={processingPayout ? '#ccc' : '#fff'} 
                          />
                          <Text style={[
                            styles.cashOutButtonText,
                            processingPayout && { color: '#ccc' }
                          ]}>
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
            ) : (
              <View style={styles.transactionContainer}>
                {loadingTransactions ? (
                  <ActivityIndicator color="#007AFF" style={styles.loader} />
                ) : transactions.length === 0 ? (
                  <Text style={styles.emptyText}>No transactions yet</Text>
                ) : (
                  <ScrollView 
                    style={styles.transactionScroll}
                    nestedScrollEnabled={true}
                    showsVerticalScrollIndicator={false}
                  >
                    <View style={styles.transactionList}>
                      {transactions.map(transaction => (
                        <View key={transaction.id} style={styles.transactionItem}>
                          <View style={styles.transactionLeft}>
                            <View style={[
                              styles.transactionTypeIndicator,
                              { backgroundColor: transaction.type === 'transfer' ? '#28a745' : '#007AFF' }
                            ]} />
                            <View style={styles.transactionInfo}>
                              <Text style={styles.transactionDescription}>
                                {transaction.description}
                              </Text>
                              <Text style={styles.transactionDate}>
                                {formatDate(transaction.created)}
                              </Text>
                            </View>
                          </View>
                          <Text style={[
                            styles.transactionAmount,
                            { color: transaction.type === 'transfer' ? '#28a745' : '#007AFF' }
                          ]}>
                            {transaction.type === 'transfer' ? '+' : '-'}${transaction.amount.toFixed(2)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                )}
              </View>
            )}
          </View>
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
    marginTop: Platform.OS === 'ios' ? 50 : 40,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 15,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 50,
  },
  sectionIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F0F7FF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  sectionSubtext: {
    fontSize: 13,
    color: '#666',
  },
  sectionHeaderRight: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#f8f9fa',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  sectionContent: {
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
    paddingTop: 15,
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
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  paymentButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 10,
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
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#e1e5e9',
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e1e5e9',
  },
  balanceLabel: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  balanceAmount: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  setupPrompt: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 20,
    paddingVertical: 10,
    backgroundColor: '#fff9db',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ffe066',
  },
  bankAccountActions: {
    marginTop: 16,
    gap: 12,
  },
  updateBankButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#6c757d',
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  updateBankButtonDisabled: {
    opacity: 0.6,
    backgroundColor: '#8c959d',
  },
  updateBankButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 10,
  },
  cashOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#28a745',
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  cashOutButtonDisabled: {
    opacity: 0.6,
    backgroundColor: '#48c765',
  },
  cashOutButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 10,
  },
  refreshButton: {
    padding: 8,
  },
  refreshingIcon: {
    opacity: 0.5,
  },
  transactionList: {
    marginTop: 16,
  },
  transactionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e1e5e9',
    backgroundColor: '#fff',
    borderRadius: 8,
    marginBottom: 8,
  },
  transactionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  transactionInfo: {
    flex: 1,
  },
  transactionDescription: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
    marginBottom: 4,
  },
  transactionDate: {
    fontSize: 14,
    color: '#666',
  },
  transactionAmount: {
    fontSize: 16,
    fontWeight: '600',
  },
  loader: {
    marginVertical: 20,
  },
  emptyText: {
    textAlign: 'center',
    color: '#666',
    marginTop: 12,
  },
  paymentToggle: {
    flexDirection: 'row',
    backgroundColor: '#f0f2f5',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },
  toggleButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  toggleButtonActive: {
    backgroundColor: '#007AFF',
  },
  toggleButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#007AFF',
    marginLeft: 8,
  },
  toggleButtonTextActive: {
    color: '#fff',
  },
  transactionContainer: {
    minHeight: 200,
    maxHeight: 400,
  },
  transactionScroll: {
    flex: 1,
  },
  transactionTypeIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 12,
  },
  // Review styles
  reviewsContainer: {
    marginTop: 8,
  },
  reviewStatsContainer: {
    backgroundColor: '#f8f9fa',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  averageRatingContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  averageRatingNumber: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  starsContainer: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  totalReviewsText: {
    fontSize: 14,
    color: '#666',
  },
  starBreakdown: {
    marginTop: 8,
  },
  starBreakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  starLabel: {
    fontSize: 12,
    color: '#666',
    width: 24,
  },
  progressBarContainer: {
    flex: 1,
    height: 8,
    backgroundColor: '#e9ecef',
    borderRadius: 4,
    marginHorizontal: 8,
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#FFD700',
    borderRadius: 4,
  },
  starCount: {
    fontSize: 12,
    color: '#666',
    width: 20,
    textAlign: 'right',
  },
  reviewsList: {
    marginTop: 8,
  },
  reviewsListTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  reviewItem: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e9ecef',
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  reviewStars: {
    flexDirection: 'row',
  },
  reviewDate: {
    fontSize: 12,
    color: '#666',
  },
  reviewNote: {
    fontSize: 14,
    color: '#333',
    fontStyle: 'italic',
    lineHeight: 18,
  },
  noReviewsContainer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  noReviewsText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#666',
    marginTop: 12,
    marginBottom: 4,
  },
  noReviewsSubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    lineHeight: 20,
  },
  // Simplified rating styles
  simpleRatingContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  ratingDisplay: {
    alignItems: 'center',
  },
  ratingNumber: {
    fontSize: 42,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  starsRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  reviewCount: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
  },
  noRatingContainer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  noRatingText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#666',
    marginTop: 12,
    marginBottom: 4,
  },
  noRatingSubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    lineHeight: 20,
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  loadingText: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
  },
}); 