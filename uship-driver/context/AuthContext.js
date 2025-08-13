import React, { createContext, useState, useContext, useEffect } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { auth } from '../config/firebase';
import { getDriverProfile } from '../services/authService';

const AuthContext = createContext({});

export const useAuth = () => {
  return useContext(AuthContext);
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authChecked, setAuthChecked] = useState(false);

  // Sign up function
  const signup = async (email, password) => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    return userCredential;
  };

  // Login function
  const login = (email, password) => {
    return signInWithEmailAndPassword(auth, email, password);
  };

  // Logout function
  const logout = () => {
    return signOut(auth);
  };

  // Check if user has completed profile
  const checkUserProfile = async (user) => {
    if (user) {
      try {
        const profile = await getDriverProfile(user.uid);
        setUserProfile(profile);
        return profile;
      } catch (error) {
        console.error('Error checking user profile:', error);
        // If profile doesn't exist, that's okay - user needs to create one
        setUserProfile(null);
        return null;
      }
    } else {
      setUserProfile(null);
      return null;
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      console.log('🔐 Auth state changed:', user ? 'User logged in' : 'No user');
      
      setCurrentUser(user);
      
      if (user) {
        // User is authenticated, check profile
        await checkUserProfile(user);
      } else {
        // No user, clear profile
        setUserProfile(null);
      }
      
      // Mark that we've completed the initial auth check
      setAuthChecked(true);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  // Refresh profile function for when profile is created/updated
  const refreshProfile = async () => {
    if (currentUser) {
      await checkUserProfile(currentUser);
    }
  };

  // Only show children after auth has been checked AND loading is complete
  const shouldRender = authChecked && !loading;

  const value = {
    currentUser,
    userProfile,
    loading: !shouldRender, // Expose loading state to components
    login,
    signup,
    logout,
    refreshProfile
  };

  return (
    <AuthContext.Provider value={value}>
      {shouldRender && children}
    </AuthContext.Provider>
  );
}; 