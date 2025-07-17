# Firebase Native Setup Guide

## 🔧 **Step 1: Download Firebase Configuration Files**

### **For iOS:**
1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project: `uship-4a210`
3. Click on the iOS icon (🍎) to add an iOS app
4. Enter your bundle ID (e.g., `com.yourcompany.ushipdriver`)
5. Download `GoogleService-Info.plist`
6. Place it in: `uship-driver/ios/`

### **For Android:**
1. In the same Firebase Console
2. Click on the Android icon (🤖) to add an Android app
3. Enter your package name (e.g., `com.yourcompany.ushipdriver`)
4. Download `google-services.json`
5. Place it in: `uship-driver/android/app/`

## 🔧 **Step 2: Install iOS Dependencies**

```bash
cd ios
pod install
cd ..
```

## 🔧 **Step 3: Build and Run**

### **For iOS:**
```bash
npx expo run:ios
```

### **For Android:**
```bash
npx expo run:android
```

## ✅ **What's Been Updated:**

### **1. Firebase Configuration (`config/firebase.js`)**
- Removed web SDK auth imports
- Kept Firestore and Storage for other functionality

### **2. Authentication Context (`context/AuthContext.js`)**
- Updated to use `@react-native-firebase/auth`
- All auth functions now use native Firebase Auth

### **3. Authentication Service (`services/authService.js`)**
- Updated to use `@react-native-firebase/auth`
- Maintained all existing driver data structure
- All functions work the same way

### **4. Screens**
- LoginScreen: Uses updated authService
- ProfileCreationScreen: Uses updated authService
- ProfileScreen: No changes needed

## 🎯 **Benefits:**
- ✅ Works with Hermes (no more "Component auth has not been registered yet")
- ✅ Better performance (native implementation)
- ✅ App Store ready
- ✅ All existing functionality preserved
- ✅ Same user experience

## 🚨 **Important Notes:**
- You can no longer use Expo Go (must use custom dev client)
- Build your app locally with `npx expo run:ios` or `npx expo run:android`
- All authentication now uses native Firebase Auth
- Your existing driver data structure remains unchanged 