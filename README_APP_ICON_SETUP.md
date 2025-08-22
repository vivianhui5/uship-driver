# How to Set Up BRDrivers Logo as iOS App Icon

## Prerequisites
Your BRDriversLogo.png needs to be prepared as a square app icon:
- **Size**: 1024x1024 pixels
- **Format**: PNG
- **Background**: Solid (no transparency)
- **Shape**: Square (1:1 aspect ratio)

## Steps to Replace App Icon

### Option 1: Using Image Editing Software
1. Open your BRDriversLogo.png in an image editor (Photoshop, GIMP, Figma, etc.)
2. Create a new 1024x1024 canvas with the blue background color
3. Center your "BR Drivers" text in the square
4. Export as PNG named `App-Icon-1024x1024@1x.png`

### Option 2: Using Online App Icon Generator
1. Go to https://appicon.co or https://www.appiconmaker.co
2. Upload your logo
3. Download the generated icon set
4. Use the 1024x1024 version

### Option 3: Quick Setup (if you have the square version ready)
1. Navigate to: `uship-driver/ios/UShipDriver/Images.xcassets/AppIcon.appiconset/`
2. Replace the existing `App-Icon-1024x1024@1x.png` with your new icon
3. Keep the same filename: `App-Icon-1024x1024@1x.png`

## Build and Test
1. Clean your build: `cd ios && rm -rf build && cd ..`
2. Rebuild the app: `npx expo run:ios`
3. The new icon should appear on your device/simulator

## Current File Location
The app icon is located at:
```
uship-driver/ios/UShipDriver/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png
```

## Notes
- The Contents.json file is already properly configured
- iOS will automatically generate all required icon sizes from your 1024x1024 version
- Make sure the icon looks good at small sizes (it will be scaled down significantly)
