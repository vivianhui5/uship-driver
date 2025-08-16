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
  RefreshControl,
  SafeAreaView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import StripeConnectSetup from '../components/StripeConnectSetup';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../config/firebase';
import { testBackgroundLocationStatus, checkBackgroundLocationHealth, testStartBackgroundLocation, checkBackgroundLocationActivity } from '../services/locationService';

export default function ProfileScreen({ currentUser, onLogout, navigation }) {
  const { refreshProfile } = useAuth();
  
  // Initialize Firebase Functions
  const functions = getFunctions(app);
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
  const [loadingBalance, setLoadingBalance] = useState(true); // Start as true so loading shows immediately
  const [processingPayout, setProcessingPayout] = useState(false);
  const [updatingBankAccount, setUpdatingBankAccount] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [activePaymentTab, setActivePaymentTab] = useState('setup'); // 'setup' or 'history'
  const [hasStripeAccount, setHasStripeAccount] = useState(false); // Track Stripe Connect account status
  
  // Reviews state - get from currentUser object
  const [reviewStats, setReviewStats] = useState(null);
  const [loadingReviews, setLoadingReviews] = useState(false);

  useEffect(() => {
    if (currentUser?.id) {
      console.log('🔄 ProfileScreen useEffect triggered for user:', currentUser.id);
      loadBalance();
      loadTransactions();
      loadReviews();
      checkStripeAccountStatus();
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

  const checkStripeAccountStatus = async () => {
    try {
      console.log('🔍 Checking Stripe account status for driver:', currentUser.id);
      
      // Call Firebase Function to get real-time Stripe account status
      const getDriverBalance = httpsCallable(functions, 'getDriverBalance');
      const result = await getDriverBalance({ driverId: currentUser.id });
      
      console.log('🔍 Stripe account check result:', result.data);
      
      // Check if the user has a valid Stripe Connect account
      // If getDriverBalance succeeds, it means they have a Stripe account
      // If it fails with "No Stripe Connect account found", they don't have one
      if (result.data && (result.data.available > 0 || result.data.pending > 0 || result.data.available === 0)) {
        console.log('✅ Stripe Connect account found and active');
        setHasStripeAccount(true);
        console.log('✅ hasStripeAccount set to true');
      } else {
        console.log('❌ No valid Stripe Connect account found');
        setHasStripeAccount(false);
        console.log('❌ hasStripeAccount set to false');
      }
      
    } catch (error) {
      console.log('❌ Error checking Stripe account status:', error.message);
      
      // If the error specifically mentions no Stripe account, definitely set to false
      if (error.message && error.message.includes('No Stripe Connect account found')) {
        console.log('🔒 Confirmed: No Stripe Connect account');
        setHasStripeAccount(false);
      } else {
        // For other errors, we can't determine, so assume no account
        setHasStripeAccount(false);
      }
      console.log('❌ hasStripeAccount set to false due to error');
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
      setLoadingReviews(true);
      
      // Get rating data from currentUser object
      const ratingData = {
        averageRating: currentUser.averageRating || 0,
        totalReviews: currentUser.totalReviews || 0
      };
      
      // Only show reviews if we have data
      if (ratingData.totalReviews > 0) {
        setReviewStats(ratingData);
      } else {
        setReviewStats(null);
      }
    } catch (error) {
      console.error('Error loading reviews:', error);
      setReviewStats(null);
    } finally {
      setLoadingReviews(false);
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
    // Validate all fields are filled
    if (!profileForm.username?.trim()) {
      Alert.alert('Error', 'Username is required');
      return;
    }
    
    if (!profileForm.email?.trim()) {
      Alert.alert('Error', 'Email is required');
      return;
    }
    
    if (!profileForm.phoneNumber?.trim()) {
      Alert.alert('Error', 'Phone number is required');
      return;
    }
    
    if (!profileForm.role?.trim()) {
      Alert.alert('Error', 'Role is required');
      return;
    }

    setEditingProfile(true);
    
    try {
      const { db } = await import('../config/firebase');
      const { doc, updateDoc } = await import('firebase/firestore');

      // Update in Firestore
      await updateDoc(doc(db, 'drivers', currentUser.id), {
        username: profileForm.username.trim(),
        email: profileForm.email.trim(),
        phoneNumber: profileForm.phoneNumber.trim(),
        role: profileForm.role.trim(),
        updatedAt: new Date()
      });

      // Update local state without navigation
      setProfileForm({
        username: profileForm.username.trim(),
        email: profileForm.email.trim(),
        phoneNumber: profileForm.phoneNumber.trim(),
        role: profileForm.role.trim()
      });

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
      
      // If no Stripe account found, redirect to setup instead
      if (error.message && error.message.includes('No Stripe Connect account found')) {
        console.log('🔄 No Stripe account found, redirecting to setup...');
        setHasStripeAccount(false);
        setShowStripeConnectModal(true);
      } else {
        Alert.alert('Error', error.message || 'Failed to update bank account. Please try again.');
      }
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
        loadReviews(),
        checkStripeAccountStatus()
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
    <SafeAreaView style={styles.container}>
      {/* Clean Header */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>Profile</Text>
            <Text style={styles.headerSubtitle}>
              {currentUser?.username || 'Driver'}
            </Text>
          </View>
          <TouchableOpacity style={styles.settingsButton} onPress={handleEditProfile}>
            <Ionicons name="settings-outline" size={20} color="#434fa8" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView 
        style={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#434fa8"
            colors={["#434fa8"]}
          />
        }
      >
        
        {/* Main Profile Display */}
        <View style={styles.profileDisplay}>
            <View style={styles.profileAvatar}>
              <Text style={styles.avatarText}>
                {currentUser?.username?.charAt(0)?.toUpperCase() || 'D'}
              </Text>
            </View>
          
              <Text style={styles.profileName}>{currentUser?.username}</Text>
              <Text style={styles.profileEmail}>{currentUser?.email}</Text>
          
          {/* Reviews Section */}
          <View style={styles.reviewsSection}>
          {loadingReviews ? (
            <View style={styles.loadingState}>
                <ActivityIndicator size="small" color="#434fa8" />
                <Text style={styles.loadingText}>Loading reviews...</Text>
            </View>
            ) : reviewStats ? (
              <View style={styles.ratingDisplay}>
                <View style={styles.starsContainer}>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Ionicons
                      key={index}
                      name={index < reviewStats.averageRating ? 'star' : 'star-outline'}
                      size={24}
                      color="#f59e0b"
                    />
                  ))}
                </View>
                <Text style={styles.ratingScore}>
                  {reviewStats.averageRating.toFixed(1)}
                </Text>
              <Text style={styles.reviewCount}>
                  {reviewStats.totalReviews} reviews
              </Text>
            </View>
          ) : (
            <View style={styles.emptyRating}>
                <Ionicons name="star-outline" size={24} color="#d1d5db" />
              <Text style={styles.emptyRatingText}>No reviews yet</Text>
              <Text style={styles.emptyRatingSubtext}>
                Complete deliveries to get rated
              </Text>
            </View>
          )}
            </View>
          </View>

        {/* Quick Actions */}
        <View style={styles.quickActions}>
          <TouchableOpacity style={styles.actionButton} onPress={handleEditProfile}>
            <Ionicons name="pencil" size={20} color="#434fa8" />
            <Text style={styles.actionButtonText}>Edit Information</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
            style={styles.actionButton} 
            onPress={() => {
              if (hasStripeAccount) {
                handleUpdateBankAccount();
              } else {
                setShowStripeConnectModal(true);
              }
            }}
            disabled={updatingBankAccount}
          >
            <Ionicons name="card-outline" size={20} color="#434fa8" />
            <Text style={styles.actionButtonText}>
              {updatingBankAccount 
                ? 'Updating...' 
                : hasStripeAccount 
                  ? 'Edit Payment' 
                  : 'Set Up Payment'
              }
            </Text>
              </TouchableOpacity>
            </View>

        {/* Balance Display - Always show, with loading state */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceTitle}>Available Balance</Text>
          {loadingBalance ? (
            <View style={styles.loadingState}>
              <ActivityIndicator size="small" color="#434fa8" />
              <Text style={styles.loadingText}>Loading balance...</Text>
            </View>
          ) : balance ? (
            <>
              <Text style={styles.balanceAmount}>
                ${balance.available.toFixed(2)}
              </Text>
              {balance.available > 0 && (
                <TouchableOpacity
                  style={[styles.cashOutButton, processingPayout && styles.cashOutButtonDisabled]}
                  onPress={handleCashOut}
                  disabled={processingPayout}
                >
                  <Ionicons 
                    name="cash-outline" 
                    size={20} 
                    color="#fff" 
                  />
                  <Text style={styles.cashOutButtonText}>
                    {processingPayout ? 'Processing...' : 'Cash Out'}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          ) : (
            <View style={styles.emptyBalance}>
              <Text style={styles.emptyBalanceText}>$0.00</Text>
              <Text style={styles.emptyBalanceSubtext}>No earnings yet</Text>
            </View>
          )}
        </View>

        {/* Logout Section */}
        <View style={styles.logoutSection}>
          <TouchableOpacity
            style={styles.testButton}
            onPress={async () => {
              try {
                const result = await checkBackgroundLocationHealth();
                Alert.alert(
                  'Background Location Health Check',
                  `Task Registered: ${result.taskRegistered}\nForeground Permission: ${result.permissions.foreground}\nBackground Permission: ${result.permissions.background}\nTask Running: ${result.taskRunning}\nActive Subscriptions: ${result.activeSubscriptions}\nLast Update: ${result.lastUpdate || 'Never'}`,
                  [{ text: 'OK' }]
                );
              } catch (error) {
                Alert.alert('Test Error', error.message);
              }
            }}
          >
            <Ionicons name="bug-outline" size={20} color="#ffffff" />
            <Text style={styles.testButtonText}>Check Background Location</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.testButton, { backgroundColor: '#10b981', marginTop: 8 }]}
            onPress={async () => {
              try {
                const result = await testStartBackgroundLocation();
                Alert.alert(
                  'Background Location Test',
                  `Success: ${result.success}\nMessage: ${result.message}${result.orderId ? `\nTest Order: ${result.orderId}` : ''}`,
                  [{ text: 'OK' }]
                );
              } catch (error) {
                Alert.alert('Test Error', error.message);
              }
            }}
          >
            <Ionicons name="play-outline" size={20} color="#ffffff" />
            <Text style={styles.testButtonText}>Start Test Background Location</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.testButton, { backgroundColor: '#8b5cf6', marginTop: 8 }]}
            onPress={async () => {
              try {
                const result = await checkBackgroundLocationActivity();
                const details = Object.entries(result.subscriptionDetails)
                  .map(([orderId, details]) => 
                    `Order ${orderId}:\n  Paused: ${details.paused}\n  Last Update: ${details.lastUpdate}\n  Source: ${details.locationSource || 'None'}`
                  )
                  .join('\n\n');
                
                Alert.alert(
                  'Background Location Activity',
                  `Task Registered: ${result.taskRegistered}\nTask Running: ${result.taskRunning}\nActive Subscriptions: ${result.activeSubscriptions}\n\nSubscription Details:\n${details || 'No active subscriptions'}`,
                  [{ text: 'OK' }]
                );
              } catch (error) {
                Alert.alert('Test Error', error.message);
              }
            }}
          >
            <Ionicons name="analytics-outline" size={20} color="#ffffff" />
            <Text style={styles.testButtonText}>Check Background Activity</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[styles.logoutButton, { backgroundColor: '#dc3545', borderWidth: 0 }]}
            onPress={onLogout}
          >
            <Ionicons name="exit-outline" size={20} color="#ffffff" />
            <Text style={[styles.logoutButtonText, { color: '#ffffff', fontWeight: '600' }]}>Logout</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={showEditProfileModal}
        animationType="fade"
        transparent={true}
        onRequestClose={closeEditProfileModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={closeEditProfileModal} style={styles.modalCloseButton}>
                <Ionicons name="close" size={24} color="#6b7280" />
              </TouchableOpacity>
              <View style={styles.modalTitleContainer}>
                <Ionicons name="person" size={20} color="#434fa8" />
                <Text style={styles.modalTitle}>Edit Profile</Text>
              </View>
              <View style={styles.modalSpacer} />
            </View>

            <View style={styles.modalContent}>
              <View style={styles.formGroup}>
                <Text style={styles.label}>Username <Text style={styles.required}>*</Text></Text>
                <TextInput
                  style={[styles.input, !profileForm.username?.trim() && styles.inputError]}
                  value={profileForm.username}
                  onChangeText={(text) => setProfileForm({ ...profileForm, username: text })}
                  placeholder="Enter username"
                  placeholderTextColor="#9ca3af"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Email <Text style={styles.required}>*</Text></Text>
                <TextInput
                  style={[styles.input, !profileForm.email?.trim() && styles.inputError]}
                  value={profileForm.email}
                  onChangeText={(text) => setProfileForm({ ...profileForm, email: text })}
                  placeholder="Enter email"
                  placeholderTextColor="#9ca3af"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Phone Number <Text style={styles.required}>*</Text></Text>
                <TextInput
                  style={[styles.input, !profileForm.phoneNumber?.trim() && styles.inputError]}
                  value={profileForm.phoneNumber}
                  onChangeText={(text) => setProfileForm({ ...profileForm, phoneNumber: text })}
                  placeholder="Enter phone number"
                  placeholderTextColor="#9ca3af"
                  keyboardType="phone-pad"
                />
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.label}>Role <Text style={styles.required}>*</Text></Text>
                <TextInput
                  style={[styles.input, !profileForm.role?.trim() && styles.inputError]}
                  value={profileForm.role}
                  onChangeText={(text) => setProfileForm({ ...profileForm, role: text })}
                  placeholder="Enter your role"
                  placeholderTextColor="#9ca3af"
                />
              </View>
            </View>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.saveButton, editingProfile && styles.saveButtonDisabled]}
                onPress={handleSaveProfile}
                disabled={editingProfile}
              >
                {editingProfile ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Ionicons name="checkmark" size={18} color="#ffffff" />
                    <Text style={styles.saveButtonText}>Save Changes</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Stripe Connect Setup Modal */}
      <StripeConnectSetup
        visible={showStripeConnectModal}
        onClose={() => setShowStripeConnectModal(false)}
        currentUser={currentUser}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  content: {
    flex: 1,
  },
  
  // Clean Header
  header: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 15,
    color: '#6b7280',
    fontWeight: '500',
  },
  settingsButton: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#f0f4ff',
  },
  
  // Main Profile Display
  profileDisplay: {
    backgroundColor: '#ffffff',
    marginHorizontal: 24,
    marginTop: 20,
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    alignItems: 'center',
  },
  profileAvatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#434fa8',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 15,
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#ffffff',
  },
  profileName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  profileEmail: {
    fontSize: 16,
    color: '#6b7280',
    marginBottom: 15,
  },
  reviewsSection: {
    alignItems: 'center',
    marginTop: 15,
  },
  loadingState: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  loadingText: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 8,
  },
  ratingDisplay: {
    alignItems: 'center',
  },
  starsContainer: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  ratingScore: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
  },
  reviewCount: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
  },
  emptyRating: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  emptyRatingText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#6b7280',
    marginTop: 8,
    marginBottom: 4,
  },
  emptyRatingSubtext: {
    fontSize: 12,
    color: '#9ca3af',
    textAlign: 'center',
  },

  // Quick Actions
  quickActions: {
    flexDirection: 'row',
    marginHorizontal: 24,
    marginTop: 16,
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  actionButtonText: {
    color: '#434fa8',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },

  // Balance Card
  balanceCard: {
    backgroundColor: '#ffffff',
    marginHorizontal: 24,
    marginTop: 16,
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    alignItems: 'center',
  },
  balanceTitle: {
    fontSize: 16,
    color: '#6b7280',
    marginBottom: 8,
  },
  balanceAmount: {
    fontSize: 28,
    fontWeight: '700',
    color: '#28a745',
    marginBottom: 16,
  },
  cashOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#28a745',
    padding: 12,
    borderRadius: 8,
    paddingHorizontal: 24,
  },
  cashOutButtonDisabled: {
    opacity: 0.6,
    backgroundColor: '#48c765',
  },
  cashOutButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  emptyBalance: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  emptyBalanceText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#6b7280',
    marginBottom: 4,
  },
  emptyBalanceSubtext: {
    fontSize: 14,
    color: '#9ca3af',
    textAlign: 'center',
  },

  // Logout Section
  logoutSection: {
    marginHorizontal: 24,
    marginTop: 24,
    marginBottom: 32,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dc3545',
    padding: 16,
    borderRadius: 12,
    borderWidth: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
    // Force the styles to take precedence
    minHeight: 56,
    width: '100%',
  },
  logoutButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  testButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#434fa8',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
    marginBottom: 12, // Add some space below the test button
  },
  testButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 20,
    width: '90%',
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  modalCloseButton: {
    padding: 5,
  },
  modalTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
  },
  modalSpacer: {
    width: 40, // Adjust as needed for spacing
  },
  modalContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  modalFooter: {
    paddingHorizontal: 20,
    paddingBottom: 20,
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
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#1f2937',
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  inputError: {
    borderColor: '#dc3545',
    borderWidth: 2,
  },
  required: {
    color: '#dc3545',
    fontWeight: 'bold',
  },
  saveButton: {
    backgroundColor: '#434fa8',
    padding: 15,
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.7,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
}); 