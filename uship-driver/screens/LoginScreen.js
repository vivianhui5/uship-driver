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

import { doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { createUserWithEmailAndPassword } from 'firebase/auth';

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
  const [fullName, setFullName] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [showEmailExistsModal, setShowEmailExistsModal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  
  // Email verification states
  const [verificationCode, setVerificationCode] = useState(['', '', '', '', '', '']);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationError, setVerificationError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  
  // Validation error states
  const [fullNameError, setFullNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  

  
  const { login, signup, logout, currentUser, userProfile, loading: authLoading, refreshProfile, forceRefreshProfile } = useAuth();
  
  // Check if user is already authenticated and has a profile
  React.useEffect(() => {
    if (currentUser && userProfile && !authLoading) {
      console.log('✅ User already authenticated with profile, redirecting...');
      // User is already logged in and has a profile, redirect to main app
      // This will be handled by the navigation logic in App.js
    }
  }, [currentUser, userProfile, authLoading]);

  // Resend cooldown timer
  React.useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);
  
  // Animation values
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  
  // Input refs for verification code
  const inputRefs = useRef([]);

  const totalSteps = isSignUp ? 3 : 1;

  const nextStep = () => {
    // Clear previous errors
    setFullNameError('');
    setEmailError('');
    setPasswordError('');
    
    if (currentStep === 1 && !fullName.trim() && isSignUp) {
      setFullNameError('Please enter your full legal name');
      return;
    }
    
    if (currentStep === 1 && (!email.trim() || !password.trim()) && !isSignUp) {
      if (!email.trim()) setEmailError('Please enter your email');
      if (!password.trim()) setPasswordError('Please enter your password');
      return;
    }
    
    if (currentStep === 2 && isSignUp && !verificationCode.every(digit => digit)) {
      setVerificationError('Please enter the complete verification code');
      return;
    }

    if (currentStep === 3 && isSignUp && !password.trim()) {
      setPasswordError('Please enter your password');
      return;
    }

    // If moving to step 2 (email verification), automatically send the code
    if (currentStep === 1 && isSignUp) {
      // Clear any previous verification data
      setVerificationCode(['', '', '', '', '', '']);
      setVerificationError('');
      setVerificationSent(false);
      sendVerificationCode();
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



  // Send verification code
  const sendVerificationCode = async () => {
    if (!email.trim()) {
      setEmailError('Please enter your email first');
      return;
    }

    setIsVerifying(true);
    setVerificationError('');

    try {
      const response = await fetch('https://us-central1-uship-4a210.cloudfunctions.net/sendVerificationCode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await response.json();

      if (data.success) {
        setVerificationSent(true);
        setResendCooldown(60); // 60 second cooldown
        setVerificationCode(['', '', '', '', '', '']); // Reset verification code
        setVerificationError(''); // Clear any previous errors
        
        // Focus the first input after resetting
        setTimeout(() => {
          if (inputRefs.current[0]) {
            inputRefs.current[0].focus();
          }
        }, 100);
      } else {
        setVerificationError(data.error || 'Failed to send verification code');
      }
    } catch (error) {
      setVerificationError('Network error. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  // Verify email code
  const verifyEmailCode = async () => {
    const code = verificationCode.join('');
    if (code.length !== 6) {
      setVerificationError('Please enter a valid 6-digit code');
      return;
    }

    setIsVerifying(true);
    setVerificationError('');

    try {
      const response = await fetch('https://us-central1-uship-4a210.cloudfunctions.net/verifyEmailCode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          email: email.trim(),
          code: code
        }),
      });

      const data = await response.json();

      if (data.success) {
        setVerificationError('');
        nextStep(); // Proceed to next step
      } else {
        setVerificationError(data.error || 'Invalid verification code');
      }
    } catch (error) {
      setVerificationError('Network error. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSubmit = async () => {
    if (authLoading) {
      console.log('⏳ Auth is still loading, please wait...');
      return;
    }
    

    
    // Clear previous errors
    setFullNameError('');
    setEmailError('');
    setPasswordError('');
    if (isSignUp) {
      // For sign-up, check all fields
      if (!fullName || !email || !password) {
        if (!fullName) setFullNameError('Please enter your full name');
        if (!email) setEmailError('Please enter your email');
        if (!password) setPasswordError('Please enter your password');
        return;
      }
    } else {
      // For sign-in, only check email and password
      if (!email || !password) {
        if (!email) setEmailError('Please enter your email');
        if (!password) setPasswordError('Please enter your password');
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
        fullName
      };

      console.log('🔐 Creating driver account...');
      
      // Step 1: Create Firebase Auth user first
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const driverId = userCredential.user.uid;
      console.log('🔐 Firebase Auth user created:', driverId);
      
      // Step 2: Create basic driver and customer documents (no Stripe yet)
      console.log('🔐 Creating basic driver and customer documents...');
      
      const driverData = {
        id: driverId,
        email: email,
        fullName: userData.fullName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        isAvailable: true,
        currentOrderId: null,
        stripeAccountStatus: "pending",
        stripeConnectAccountId: "" // For receiving payments
      };
      
      const customerData = {
        id: driverId,
        email: email,
        fullName: userData.fullName,
        createdAt: new Date().toISOString(),
        stripeCustomerId: null, // Will be set later
        defaultAddresses: [],
        paymentMethods: []
      };
      
      // Save both documents to Firestore
      await Promise.all([
        setDoc(doc(db, 'drivers', driverId), driverData),
        setDoc(doc(db, 'customers', driverId), customerData)
      ]);
      console.log('🔐 Basic driver and customer documents created');
      
      // Step 3: Login to complete the signup process
      console.log('🔐 Logging in to complete signup...');
      await login(email, password);
      console.log('🔐 Login successful, signup complete');
      
      console.log('🔐 Account creation complete - Basic setup (Stripe customer can be created later if needed)');
      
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
        <Text style={styles.appName}>BoxRides Driver</Text>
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
          // Sign-up: Show full name and email inputs
          <>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Full Legal Name</Text>
            <TextInput
                style={[styles.input, fullNameError && styles.inputError]}
              placeholder="Enter your full legal name"
              placeholderTextColor="#999"
              value={fullName}
                onChangeText={(text) => {
                  setFullName(text);
                  if (fullNameError) setFullNameError('');
                }}
              autoCapitalize="words"
                returnKeyType="next"
                onSubmitEditing={() => setEmail('')}
              />
              {fullNameError && <Text style={styles.errorText}>{fullNameError}</Text>}
            </View>
                          <View style={styles.inputGroup}>
                <Text style={styles.label}>Email Address</Text>
                <TextInput
                  style={[styles.input, emailError && styles.inputError]}
                  placeholder="Enter your email"
                  placeholderTextColor="#999"
                  value={email}
                  onChangeText={(text) => {
                    setEmail(text);
                    if (emailError) setEmailError('');
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
              returnKeyType="done"
              onSubmitEditing={nextStep}
            />
                {emailError && <Text style={styles.errorText}>{emailError}</Text>}
          </View>
          </>
        ) : (
          // Sign-in: Show email + password inputs
          <>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email Address</Text>
            <TextInput
                style={[styles.input, emailError && styles.inputError]}
              placeholder="Enter your email"
              placeholderTextColor="#999"
              value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (emailError) setEmailError('');
                }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              returnKeyType="next"
            />
              {emailError && <Text style={styles.errorText}>{emailError}</Text>}
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
              <View style={[styles.passwordInputContainer, passwordError && styles.inputError]}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Enter your password"
                placeholderTextColor="#999"
                value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (passwordError) setPasswordError('');
                  }}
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
              {passwordError && <Text style={styles.errorText}>{passwordError}</Text>}
          </View>
          </>
        )}

        <TouchableOpacity
          style={[
            styles.nextButton, 
            isSignUp 
              ? (!fullName.trim() || !email.trim()) && styles.buttonDisabled
              : (!email.trim() || !password.trim()) && styles.buttonDisabled
          ]}
          onPress={isSignUp ? nextStep : handleSubmit}
          disabled={
            isSignUp 
              ? !fullName.trim() || !email.trim()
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
              // Clear all errors when switching modes
              setFullNameError('');
              setEmailError('');
              setPasswordError('');
              setVerificationError('');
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
        <Text style={styles.tagline}>Email Verification</Text>
      </View>

      {/* Step indicator */}
      {renderStepIndicator()}

      <View style={styles.formContainer}>
        <View style={styles.formHeader}>
          <Text style={styles.formTitle}>Verify Your Email</Text>
          <Text style={styles.formSubtitle}>
            We've sent a 6-digit verification code to
          </Text>
          <Text style={styles.verificationEmail}>{email}</Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.codeLabel}>Enter verification code</Text>
          <View style={styles.codeInputs}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
          <TextInput
                key={index}
                ref={(ref) => (inputRefs.current[index] = ref)}
                style={[
                  styles.codeInput,
                  verificationCode[index] && styles.codeInputFilled,
                  verificationError && styles.codeInputError
                ]}
                value={verificationCode[index] || ''}
                onChangeText={(text) => {
                  const newCode = [...verificationCode];
                  newCode[index] = text;
                  setVerificationCode(newCode);
                  
                  // Auto-focus next input
                  if (text && index < 5) {
                    // Use setTimeout to ensure state update completes before focusing
                    setTimeout(() => {
                      // Focus the next input by finding it in the refs array
                      if (inputRefs.current[index + 1]) {
                        inputRefs.current[index + 1].focus();
                      }
                    }, 100);
                  }
                }}
                onKeyPress={(e) => {
                  if (e.nativeEvent.key === 'Backspace' && !verificationCode[index] && index > 0) {
                    // Focus previous input on backspace
                    if (inputRefs.current[index - 1]) {
                      inputRefs.current[index - 1].focus();
                    }
                  }
                }}
                keyboardType="number-pad"
                maxLength={1}
                textAlign="center"

                autoFocus={index === 0}
              />
            ))}
          </View>
          {verificationError && (
            <Text style={styles.errorText}>{verificationError}</Text>
          )}
          {verificationSent && (
            <Text style={styles.sentText}>✓ Verification code sent to {email}</Text>
          )}
        </View>

          <TouchableOpacity
          style={[
            styles.verifyButton, 
            !verificationCode.every(digit => digit) && styles.buttonDisabled
          ]}
          onPress={verifyEmailCode}
          disabled={!verificationCode.every(digit => digit) || isVerifying}
          activeOpacity={0.8}
        >
          {isVerifying ? (
            <View style={styles.loadingButtonContent}>
              <ActivityIndicator color="white" size="small" />
              <Text style={styles.verifyButtonText}>Verifying...</Text>
            </View>
          ) : (
            <Text style={styles.verifyButtonText}>Verify Email</Text>
          )}
          </TouchableOpacity>

          <TouchableOpacity
          style={[styles.resendButton, (isVerifying || resendCooldown > 0) && styles.buttonDisabled]}
          onPress={sendVerificationCode}
          disabled={isVerifying || resendCooldown > 0}
            activeOpacity={0.8}
          >
          <Text style={styles.resendButtonText}>
            {isVerifying ? 'Sending...' : resendCooldown > 0 ? `Resend Code (${resendCooldown}s)` : 'Resend Code'}
          </Text>
          <Ionicons name="refresh" size={20} color="#666" />
          </TouchableOpacity>

        {/* Return to Sign In */}
        <View style={styles.switchContainer}>
          <TouchableOpacity
            style={styles.switchButton}
            onPress={() => {
              setIsSignUp(false);
              setCurrentStep(1);
              // Clear all errors when switching modes
              setFullNameError('');
              setEmailError('');
              setPasswordError('');
              setVerificationError('');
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
            Set up your password
          </Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Password</Text>
          <View style={[styles.passwordInputContainer, passwordError && styles.inputError]}>
            <TextInput
              style={styles.passwordInput}
              placeholder="Create a password"
              placeholderTextColor="#999"
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (passwordError) setPasswordError('');
              }}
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
                name={showSignupPassword ? "eye-off" : "eye" } 
                size={20} 
                color="#666" 
              />
            </TouchableOpacity>
          </View>
          {passwordError && <Text style={styles.errorText}>{passwordError}</Text>}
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
            style={[styles.submitButton, !password.trim() && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={!password.trim() || loading}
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
                // Clear all errors when switching modes
                setFullNameError('');
                setEmailError('');
                setPasswordError('');
                setVerificationError('');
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
  formSubtitleHighlight: {
    fontSize: 14,
    color: '#434fa8',
    fontWeight: '500',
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
  inputError: {
    borderColor: '#dc3545',
    borderWidth: 2,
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
  errorText: {
    color: '#dc3545',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'left',
  },
  sentText: {
    color: '#28a745',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
  cooldownText: {
    color: '#6c757d',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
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

  // Resend Button
  resendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 16,
    backgroundColor: 'transparent',
    borderRadius: 12,
    gap: 8,
  },
  resendButtonText: {
    color: '#434fa8',
    fontSize: 14,
    fontWeight: '500',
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
  
  // New styles for verification code inputs
  codeLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
    marginBottom: 20,
    textAlign: 'center',
  },
  codeInputs: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingHorizontal: 5,
    width: '100%',
  },
  codeInput: {
    width: 40,
    height: 50,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#e0e0e0',
    backgroundColor: '#ffffff',
    fontSize: 18,
    fontWeight: '600',
    color: '#1a1a1a',
    textAlign: 'center',
    padding: 0,
    marginHorizontal: 1,
  },
  codeInputFilled: {
    borderColor: '#434fa8',
    borderWidth: 2,
  },
  codeInputError: {
    borderColor: '#dc3545',
    borderWidth: 2,
  },
  verifyButton: {
    backgroundColor: '#434fa8',
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#434fa8',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  verifyButtonText: {
    color: '#fff',
    fontSize: 16,
  },
  verificationEmail: {
    fontSize: 16,
    fontWeight: '600',
    color: '#434fa8',
    marginBottom: 40,
  },
}); 