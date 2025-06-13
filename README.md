# UShip Driver App

The official driver application for UShip - a package delivery platform. This app allows drivers to accept delivery requests, track their earnings, and manage their delivery schedule.

## Features

- 🚚 Accept and manage delivery requests
- 📍 Real-time location tracking
- 💰 Track earnings and payment history
- 👤 Driver profile management
- 💳 Secure payment processing via Stripe
- 📱 Real-time notifications

## Getting Started

### Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- React Native development environment set up
- Firebase project credentials
- Stripe API keys

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/uship-driver.git
cd uship-driver
```

2. Install dependencies:
```bash
npm install
# or
yarn install
```

3. Set up environment variables:
- Copy `.env.example` to `.env`
- Fill in your Firebase and Stripe credentials

4. Start the development server:
```bash
npm start
# or
yarn start
```

## Development

### Project Structure

```
src/
├── components/     # Reusable UI components
├── screens/        # Screen components
├── navigation/     # Navigation configuration
├── services/       # API and service integrations
├── utils/          # Helper functions
└── config/         # Configuration files
```

### Key Technologies

- React Native
- Firebase (Authentication, Firestore, Storage)
- Stripe Connect
- React Navigation
- Expo

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For support, email support@uship.com or join our Slack channel. 