export const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || "";
export const SEPOLIA_CHAIN_ID = 11155111n;
export const SEPOLIA_CHAIN_HEX = "0xaa36a7";

export const CONTRACT_ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function MERCHANT_ROLE() view returns (bytes32)",
  "function registerMerchant(string name, string category)",
  "function getMerchant(address merchant) view returns (string name, string category, bool active)",
  "function getMerchants() view returns (address[] accounts, string[] names, string[] categories, bool[] active)",
  "function issueReward(address customer, uint256 amount, bytes32 paymentReference)",
  "function redeem(address merchant, uint256 amount, bytes32 redemptionReference)",
  "function usedPaymentReferences(bytes32) view returns (bool)",
  "function usedRedemptionReferences(bytes32) view returns (bool)",
  "function getRoleAdmin(bytes32 role) view returns (bytes32)",
  "event MerchantRegistered(address indexed merchant, string name, string category)",
  "event RewardIssued(address indexed merchant, address indexed customer, uint256 amount, bytes32 indexed paymentReference)",
  "event RewardRedeemed(address indexed customer, address indexed merchant, uint256 amount, bytes32 indexed redemptionReference)",
];
