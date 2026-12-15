# uship-driver (BoxRides driver app)

The driver side of BoxRides, a package delivery app. Customers use [UShip](https://github.com/vivianhui5/UShip).

- See open delivery requests and accept them
- Step through pickup and drop-off for each delivery
- Share location while delivering
- Message customers
- Track earnings and get paid through Stripe Connect

## Stack

- React Native with Expo (iOS and Android)
- Firebase Auth, Firestore, Storage and Cloud Functions
- Stripe Connect, Google Maps

## Run locally

- `cd uship-driver && npm install`
- Add your Firebase, Stripe and Google keys to a `.env` file
- `npx expo start`
