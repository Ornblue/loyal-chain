# CampusLoop

CampusLoop is a neighborhood loyalty rewards demo for Ethereum Sepolia. Customers connect MetaMask to view their LOOP points and redeem them at participating merchants. Merchants connect a wallet, register a shop profile, and issue points after confirming payment.

## Payment note

The app does not process card, UPI, or other real payments. In this demo, the merchant confirms a successful payment and submits a unique, non-sensitive payment reference with the reward transaction. The contract prevents that same merchant from reusing the reference. For production, a payment provider webhook and a trusted server would need to verify payment before a reward is issued.

LOOP points are non-transferable. Customers must approve redemption from their own wallet. The merchant is selected in the redemption transaction, and the merchant should honor the agreed reward after seeing the confirmed transaction.

## Requirements

- Node.js 20 or later
- MetaMask
- Sepolia test ETH in the wallet that deploys the contract and in wallets that submit transactions

Sepolia ETH is test currency and has no intended real-world value. Contract transactions cost Sepolia ETH gas.

## Install and run the website

```bash
npm install
cp .env.example .env
npm run dev
```

Open the local URL shown by Vite, usually `http://localhost:5173`. The frontend needs the deployed contract address to enable its on-chain actions.

## Deploy the contract to Sepolia

1. Copy `.env.example` to `.env`.
2. In `.env`, set `SEPOLIA_RPC_URL` to a Sepolia RPC endpoint and `DEPLOYER_PRIVATE_KEY` to a dedicated test wallet private key. Keep `.env` private and never use a wallet that holds real funds.
3. Compile and deploy:

```bash
npm run contract:compile
npm run contract:deploy:sepolia
```

4. Copy the deployed address printed in the terminal into `VITE_CONTRACT_ADDRESS` in `.env.local` (create that file if it does not exist).
5. Restart `npm run dev` after changing the address.

The deployer wallet becomes the platform admin and can suspend a merchant by calling `setMerchantActive` from a contract console. Merchant registration is open in this demo: any wallet can register itself, so this is not merchant identity verification.

## Demo flow

1. Connect MetaMask and switch it to Sepolia.
2. Open **Merchant studio**, register a test shop, and wait for the transaction confirmation.
3. Open **Customer wallet** in another browser profile or connect a different MetaMask account.
4. From the merchant account, enter the customer's wallet, a points amount, a unique payment reference, and confirm that the payment succeeded. Confirm the issue transaction in MetaMask.
5. The customer refreshes their balance, agrees on a reward with a partner shop, submits redemption from their wallet, and shows the confirmed transaction to the cashier.

Do not enter real names, phone numbers, order details, or payment credentials. Wallet addresses, balances, reward amounts, and transaction activity are public on Sepolia. Payment references are hashed before submission, but simple references can still be guessed; use random, non-sensitive values.

## Contract rules

- Merchant wallets register their shop name and category on-chain.
- Active merchants can issue non-transferable LOOP points.
- A payment reference can only be used once by the same merchant.
- A customer can redeem points only by sending a transaction from their own wallet.
- A redemption reference can only be used once.
- The platform admin can suspend or restore registered merchants.
