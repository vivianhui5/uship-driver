import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  SafeAreaView,
  Dimensions,
  Animated,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { auth } from '../config/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../config/firebase';

const { height: screenHeight, width: screenWidth } = Dimensions.get('window');

// Helper function to wait for profile to be accessible using Firestore listener
const waitForProfileAccessible = (driverId) => {
  return new Promise((resolve) => {
    console.log('🔐 Setting up Firestore listener for profile:', driverId);
    
    const unsubscribe = onSnapshot(
      doc(db, 'drivers', driverId),
      (doc) => {
        if (doc.exists()) {
          console.log('🔐 Profile detected via Firestore listener:', doc.id);
          unsubscribe(); // Clean up listener
          resolve(); // Profile is accessible
        }
      },
      (error) => {
        console.log('🔐 Firestore listener error:', error.message);
        // Don't resolve on error - keep waiting
      }
    );
    
    // Fallback timeout (in case listener never fires)
    setTimeout(() => {
      console.log('🔐 Firestore listener timeout, checking manually...');
      unsubscribe();
      resolve(); // Proceed anyway
    }, 10000); // 10 second timeout
  });
};

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [fullName, setFullName] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [showEmailExistsModal, setShowEmailExistsModal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  
  const { login, signup, logout, currentUser, userProfile, loading: authLoading, refreshProfile, forceRefreshProfile } = useAuth();
  
  // Check if user is already authenticated and has a profile
  React.useEffect(() => {
    if (currentUser && userProfile && !authLoading) {
      console.log('✅ User already authenticated with profile, redirecting...');
      // User is already logged in and has a profile, redirect to main app
      // This will be handled by the navigation logic in App.js
    }
  }, [currentUser, userProfile, authLoading]);
  
  // Animation values
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const totalSteps = isSignUp ? 3 : 1;

  const nextStep = () => {
    if (currentStep === 1 && !fullName.trim() && isSignUp) {
      Alert.alert('Error', 'Please enter your full legal name');
      return;
    }
    
    if (currentStep === 1 && (!email.trim() || !password.trim()) && !isSignUp) {
      Alert.alert('Error', 'Please fill in email and password');
      return;
    }
    
    if (currentStep === 2 && isSignUp && (!email.trim() || !phoneNumber.trim())) {
      Alert.alert('Error', 'Please fill in email and phone number');
      return;
    }

    if (currentStep === 3 && isSignUp && (!username.trim() || !password.trim())) {
      Alert.alert('Error', 'Please fill in username and password');
      return;
    }

    // Animate to next step
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: -screenWidth,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      })
    ]).start(() => {
      setCurrentStep(currentStep + 1);
      slideAnim.setValue(screenWidth);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
    });
  };

  const prevStep = () => {
    if (currentStep === 1) return;
    
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: screenWidth,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      })
    ]).start(() => {
      setCurrentStep(currentStep - 1);
      slideAnim.setValue(-screenWidth);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: true,
      }).start();
    });
  };

  const handleSubmit = async () => {
    if (authLoading) {
      console.log('⏳ Auth is still loading, please wait...');
      return;
    }
    if (isSignUp) {
      // For sign-up, check all fields
      if (!fullName || !email || !phoneNumber || !username || !password) {
        Alert.alert('Error', 'Please fill in all fields');
        return;
      }
    } else {
      // For sign-in, only check email and password
      if (!email || !password) {
        Alert.alert('Error', 'Please fill in email and password');
        return;
      }
    }

    setLoading(true);
    try {
      if (isSignUp) {
        await handleSignUp();
      } else {
        await handleLogin();
      }
    } catch (error) {
      // Show friendly modal for email already in use
      if (error.code === 'auth/email-already-in-use') {
        setShowEmailExistsModal(true);
      } else {
        // For other errors, still use alert
        Alert.alert('Error', error.message);
      }
    }
    setLoading(false);
  };

  const handleLogin = async () => {
    try {
      await login(email, password);
    } catch (error) {
      throw error;
    }
  };

  const handleSignUp = async () => {
    try {
      setLoading(true); // Show loading state during account creation
      
      const userData = {
        username,
        fullName,
        phoneNumber
      };

      console.log('🔐 Creating driver account...');
      const { createDriverAccount } = await import('../services/authService');
      const result = await createDriverAccount(email, password, userData);
      console.log('🔐 Driver account created successfully');

      // Get the driver ID from the result or current user
      const driverId = result?.id || auth.currentUser?.uid;
      if (!driverId) {
        throw new Error('Could not determine driver ID after account creation');
      }
      console.log('🔐 Using driver ID for profile check:', driverId);

      // Wait for profile to be accessible using Firestore listener
      console.log('🔐 Waiting for profile to be accessible...');
      await waitForProfileAccessible(driverId);
      console.log('🔐 Profile accessibility confirmed! Proceeding with login...');

      // Auto-login after account creation
      console.log('🔐 Logging in with new account...');
      await login(email, password);
      console.log('🔐 Login successful');
      
      // Don't show success alert - let the auth context handle the redirect
      console.log('🔐 Account creation complete - auth context will handle redirect');
      
    } catch (error) {
      console.error('🔐 Error in account creation:', error);
      throw error;
    } finally {
      setLoading(false); // Hide loading state
    }
  };

  const renderStepIndicator = () => {
    if (!isSignUp) return null;
    
    return (
      <View style={styles.stepIndicator}>
        {Array.from({ length: totalSteps }, (_, index) => (
          <View key={index} style={styles.stepContainer}>
            <View style={[
              styles.stepCircle,
              currentStep > index + 1 ? styles.stepCompleted :
              currentStep === index + 1 ? styles.stepActive :
              styles.stepInactive
            ]}>
              {currentStep > index + 1 ? (
                <Ionicons name="checkmark" size={16} color="#fff" />
              ) : (
                <Text style={[
                  styles.stepNumber,
                  currentStep === index + 1 ? styles.stepNumberActive : styles.stepNumberInactive
                ]}>
                  {index + 1}
                </Text>
              )}
            </View>
            {index < totalSteps - 1 && (
              <View style={[
                styles.stepLine,
                currentStep > index + 1 ? styles.stepLineCompleted : styles.stepLineInactive
              ]} />
            )}
          </View>
        ))}
      </View>
    );
  };

  const renderStep1 = () => (
    <Animated.View 
      style={[
        styles.stepContainer,
        { transform: [{ translateX: slideAnim }], opacity: fadeAnim }
      ]}
    >
      {/* Header Section */}
      <View style={styles.header}>


        <View style={styles.logoContainer}>
          <View style={styles.logoIcon}>
            <Ionicons name="car" size={18} color="#fff" />
          </View>
        </View>
        <Text style={styles.appName}>UShip Driver</Text>
        <Text style={styles.tagline}>Drive. Deliver. Earn.</Text>
      </View>

      {/* Step indicator for signup */}
      {renderStepIndicator()}

      {/* Form Section */}
      <View style={styles.formContainer}>


        <View style={styles.formHeader}>
          <Text style={styles.formTitle}>
            {isSignUp ? 'What\'s your name?' : 'Welcome Back'}
          </Text>
          <Text style={styles.formSubtitle}>
            {isSignUp ? 'Enter your full legal name' : 'Sign in to your account'}
          </Text>
        </View>

        {isSignUp ? (
          // Sign-up: Show full name input
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Full Legal Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your full legal name"
              placeholderTextColor="#999"
              value={fullName}
              onChangeText={setFullName}
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={nextStep}
            />
          </View>
        ) : (
          // Sign-in: Show email + password inputs
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email Address</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your email"
              placeholderTextColor="#999"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              returnKeyType="next"
            />
          </View>
        )}

        {!isSignUp && (
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordInputContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter your password"
                placeholderTextColor="#999"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword(!showPassword)}
                activeOpacity={0.7}
              >
                <Ionicons 
                  name={showPassword ? "eye-off" : "eye"} 
                  size={20} 
                  color="#666" 
                />
              </TouchableOpacity>
            </View>
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.nextButton, 
            isSignUp 
              ? (!fullName.trim() && styles.buttonDisabled)
              : (!email.trim() || !password.trim()) && styles.buttonDisabled
          ]}
          onPress={isSignUp ? nextStep : handleSubmit}
          disabled={
            isSignUp 
              ? !fullName.trim()
              : !email.trim() || !password.trim()
          }
          activeOpacity={0.8}
        >
          <Text style={styles.nextButtonText}>
            {isSignUp ? 'Continue' : 'Sign In'}
          </Text>
          {isSignUp ? (
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          ) : (
            <Ionicons name="log-in" size={20} color="#fff" />
          )}
        </TouchableOpacity>

        {/* Switch Section */}
        <View style={styles.switchContainer}>
          <TouchableOpacity
            style={styles.switchButton}
            onPress={() => {
              setIsSignUp(!isSignUp);
              setCurrentStep(1); // Reset to first step when switching
            }}
          >
            <Text style={styles.switchText}>
              {isSignUp ? 'Already have an account? Sign In' : "Don't have an account? Sign Up"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );

  const renderStep2 = () => (
    <Animated.View 
      style={[
        styles.stepContainer,
        { transform: [{ translateX: slideAnim }], opacity: fadeAnim }
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.appName}>UShip Driver</Text>
        <Text style={styles.tagline}>Contact Information</Text>
      </View>

      {/* Step indicator */}
      {renderStepIndicator()}

      <View style={styles.formContainer}>


        <View style={styles.formHeader}>
          <Text style={styles.formTitle}>Contact Information</Text>
          <Text style={styles.formSubtitle}>
            Set up your email and phone number
          </Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Email Address</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your email"
            placeholderTextColor="#999"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            returnKeyType="next"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Phone Number</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your phone number"
            placeholderTextColor="#999"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            keyboardType="phone-pad"
            autoComplete="tel"
            returnKeyType="done"
            onSubmitEditing={nextStep}
          />
        </View>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={prevStep}
          >
            <Ionicons name="arrow-back" size={20} color="#434fa8" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.nextButton, (!email.trim() || !phoneNumber.trim()) && styles.buttonDisabled]}
            onPress={nextStep}
            disabled={!email.trim() || !phoneNumber.trim()}
            activeOpacity={0.8}
          >
            <Text style={styles.nextButtonText}>Continue</Text>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </TouchableOpacity>
        </View>

        {/* Return to Sign In */}
        <View style={styles.switchContainer}>
          <TouchableOpacity
            style={styles.switchButton}
            onPress={() => {
              setIsSignUp(false);
              setCurrentStep(1);
            }}
          >
            <Text style={styles.switchText}>Return to Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );

  const renderStep3 = () => (
    <Animated.View 
      style={[
        styles.stepContainer,
        { transform: [{ translateX: slideAnim }], opacity: fadeAnim }
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.appName}>UShip Driver</Text>
        <Text style={styles.tagline}>Account Details</Text>
      </View>

      {/* Step indicator */}
      {renderStepIndicator()}

      <View style={styles.formContainer}>


        <View style={styles.formHeader}>
          <Text style={styles.formTitle}>Account Details</Text>
          <Text style={styles.formSubtitle}>
            Set up your username and password
          </Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Username</Text>
          <TextInput
            style={styles.input}
            placeholder="Choose a username"
            placeholderTextColor="#999"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoComplete="username"
            returnKeyType="next"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Password</Text>
          <View style={styles.passwordInputContainer}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Create a password"
              placeholderTextColor="#999"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showSignupPassword}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
            />
            <TouchableOpacity
              style={styles.eyeButton}
              onPress={() => setShowSignupPassword(!showSignupPassword)}
              activeOpacity={0.7}
            >
              <Ionicons 
                name={showSignupPassword ? "eye-off" : "eye"} 
                size={20} 
                color="#666" 
              />
            </TouchableOpacity>
          </View>
          <Text style={styles.passwordHint}>
            Must be at least 6 characters long
          </Text>
        </View>

        {loading && (
          <View style={styles.loadingMessage}>
            <Text style={styles.loadingText}>Creating your driver account...</Text>
            <Text style={styles.loadingSubtext}>This may take a few moments</Text>
          </View>
        )}

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.backButton, loading && styles.buttonDisabled]}
            onPress={prevStep}
            disabled={loading}
          >
            <Ionicons name="arrow-back" size={20} color="#434fa8" />
            <Text style={styles.backButtonText}>Back</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.submitButton, (!username.trim() || !password.trim()) && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={!username.trim() || !password.trim() || loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <View style={styles.loadingButtonContent}>
                <ActivityIndicator color="white" size="small" />
                <Text style={styles.submitButtonText}>Creating...</Text>
              </View>
            ) : (
              <Text style={styles.submitButtonText}>Create Account</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Return to Sign In */}
        <View style={styles.switchContainer}>
          <TouchableOpacity
            style={styles.switchButton}
            onPress={() => {
              setIsSignUp(false);
              setCurrentStep(1);
            }}
          >
            <Text style={styles.switchText}>Return to Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );

  // Show loading state while auth is being checked
  if (authLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#434fa8" />
          <Text style={styles.loadingText}>Checking authentication...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // If user is already authenticated and has a profile, show loading
  if (currentUser && userProfile) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#434fa8" />
          <Text style={styles.loadingText}>Redirecting to app...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>


      <KeyboardAvoidingView 
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView 
          style={styles.scrollView} 
          contentContainerStyle={styles.scrollContainer}
          showsVerticalScrollIndicator={false}
        >
          {currentStep === 1 ? renderStep1() : 
           currentStep === 2 && isSignUp ? renderStep2() : 
           currentStep === 3 && isSignUp ? renderStep3() : 
           renderStep1()}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Friendly Email Exists Modal */}
      <Modal
        visible={showEmailExistsModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowEmailExistsModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={styles.modalIconContainer}>
                <Ionicons name="information-circle" size={32} color="#434fa8" />
              </View>
              <Text style={styles.modalTitle}>Account Already Exists</Text>
              <Text style={styles.modalSubtitle}>
                This email is already in use. 
              </Text>
            </View>
            
            <View style={styles.modalContent}>
              <Text style={styles.modalMessage}>
                Don't think so? Perhaps you've registered as a BoxRides Customer? If so, please sign in with the same credentials instead of creating a new account.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.modalCloseX}
              onPress={() => setShowEmailExistsModal(false)}
            >
              <Ionicons name="close" size={24} color="#9ca3af" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalButton}
              onPress={() => {
                setShowEmailExistsModal(false);
                setIsSignUp(false); // Switch to sign in mode
                setCurrentStep(1); // Reset to first step
              }}
            >
              <Text style={styles.modalButtonText}>Back to Sign In</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  keyboardView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContainer: {
    flexGrow: 1,
  },
  
  // Header Section
  header: {
    alignItems: 'center',
    marginBottom: 20,
    paddingTop: 5,
  },
  logoContainer: {
    marginBottom: 8,
  },
  logoIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#434fa8',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#434fa8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  appName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 4,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },

  // Step Indicator
  stepIndicator: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 32,
  },
  stepContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepActive: {
    backgroundColor: '#434fa8',
  },
  stepCompleted: {
    backgroundColor: '#28a745',
  },
  stepInactive: {
    backgroundColor: '#e0e0e0',
  },
  stepNumber: {
    fontSize: 14,
    fontWeight: '600',
  },
  stepNumberActive: {
    color: '#fff',
  },
  stepNumberInactive: {
    color: '#999',
  },
  stepLine: {
    width: 40,
    height: 2,
    marginHorizontal: 8,
  },
  stepLineCompleted: {
    backgroundColor: '#28a745',
  },
  stepLineInactive: {
    backgroundColor: '#e0e0e0',
  },

  // Form Section
  formContainer: {
    backgroundColor: '#ffffff',
    marginHorizontal: 20,
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 8,
  },
  formHeader: {
    alignItems: 'center',
    marginBottom: 32,
  },
  formTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 8,
    textAlign: 'center',
  },
  formSubtitle: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 22,
  },

  // Input Section
  inputGroup: {
    marginBottom: 24,
    width: '100%',
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1a1a1a',
    marginBottom: 10,
  },
  input: {
    backgroundColor: '#f8f9fa',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    fontSize: 16,
    color: '#1a1a1a',
    minHeight: 50,
    textAlignVertical: 'center',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
  },
  // Special styling for password inputs to prevent iOS weirdness
  passwordInput: {
    backgroundColor: 'transparent',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 0,
    fontSize: 16,
    color: '#1a1a1a',
    minHeight: 50,
    textAlignVertical: 'center',
    fontFamily: Platform.OS === 'ios' ? 'System' : 'Roboto',
    // iOS-specific fixes
    textContentType: 'none', // Prevents iOS from trying to autofill
    flex: 1,
  },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    minHeight: 50,
  },
  eyeButton: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  passwordHint: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
    fontStyle: 'italic',
  },

  // Button Section
  nextButton: {
    backgroundColor: '#434fa8',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    flexDirection: 'row',
    minWidth: 120,
    justifyContent: 'center',
    shadowColor: '#434fa8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  nextButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
  submitButton: {
    backgroundColor: '#434fa8',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    minWidth: 160, // Increased for loading state
    maxWidth: 160, // Fixed width to prevent expansion
    shadowColor: '#434fa8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    backgroundColor: '#9ca3af',
    shadowOpacity: 0,
    elevation: 0,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  loadingButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },

  // Button Row for step 2 and 3
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 24,
    gap: 12,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#434fa8',
    backgroundColor: 'transparent',
    minWidth: 120,
    justifyContent: 'center',
  },
  backButtonText: {
    color: '#434fa8',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },

  // Switch Section
  switchContainer: {
    alignItems: 'center',
  },
  switchButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  switchText: {
    color: '#434fa8',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  loadingButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 140, // Ensure consistent button width
  },

  // Step Container
  stepContainer: {
    flex: 1,
    width: screenWidth,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  
  // Loading states
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  loadingText: {
    fontSize: 16,
    color: '#6b7280',
    marginTop: 16,
    textAlign: 'center',
  },
  loadingMessage: {
    alignItems: 'center',
    marginBottom: 20,
    paddingHorizontal: 20,
  },
  loadingSubtext: {
    fontSize: 14,
    color: '#9ca3af',
    marginTop: 4,
    textAlign: 'center',
  },
  
  // Email Exists Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 24,
    marginHorizontal: 20,
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  modalIconContainer: {
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 22,
  },
  modalContent: {
    marginBottom: 24,
  },
  modalMessage: {
    fontSize: 15,
    color: '#374151',
    textAlign: 'center',
    lineHeight: 22,
  },
  modalCloseX: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#f9fafb',
  },
  modalButton: {
    backgroundColor: '#434fa8',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#434fa8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  modalButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  

}); 