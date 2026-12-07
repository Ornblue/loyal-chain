// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title CampusLoopRewards
/// @notice Testnet loyalty points issued by participating merchants.
/// @dev Payment completion is attested by the merchant in this demo. A real
///      payment gateway should verify payments before calling issueReward.
contract CampusLoopRewards is ERC20, AccessControl {
    bytes32 public constant MERCHANT_ROLE = keccak256("MERCHANT_ROLE");

    struct Merchant {
        string name;
        string category;
        bool active;
    }

    mapping(address => Merchant) private _merchants;
    address[] private _merchantAccounts;
    mapping(bytes32 => bool) public usedPaymentReferences;
    mapping(bytes32 => bool) public usedRedemptionReferences;

    event MerchantRegistered(address indexed merchant, string name, string category);
    event MerchantStatusChanged(address indexed merchant, bool active);
    event RewardIssued(
        address indexed merchant,
        address indexed customer,
        uint256 amount,
        bytes32 indexed paymentReference
    );
    event RewardRedeemed(
        address indexed customer,
        address indexed merchant,
        uint256 amount,
        bytes32 indexed redemptionReference
    );

    error InvalidAddress();
    error EmptyValue();
    error MerchantAlreadyRegistered();
    error MerchantNotActive();
    error ReferenceAlreadyUsed();
    error PointsAreNonTransferable();

    constructor() ERC20("CampusLoop Points", "LOOP") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Let a merchant connect its wallet and register in the platform.
    function registerMerchant(string calldata name, string calldata category) external {
        if (hasRole(MERCHANT_ROLE, msg.sender)) revert MerchantAlreadyRegistered();
        if (bytes(name).length == 0 || bytes(category).length == 0) revert EmptyValue();

        _merchants[msg.sender] = Merchant({name: name, category: category, active: true});
        _merchantAccounts.push(msg.sender);
        _grantRole(MERCHANT_ROLE, msg.sender);
        emit MerchantRegistered(msg.sender, name, category);
    }

    /// @notice Platform admin can suspend or restore a registered merchant.
    function setMerchantActive(address merchant, bool active)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (_merchants[merchant].active == false && !hasRole(MERCHANT_ROLE, merchant)) {
            revert MerchantNotActive();
        }
        _merchants[merchant].active = active;
        emit MerchantStatusChanged(merchant, active);
    }

    function getMerchant(address merchant)
        external
        view
        returns (string memory name, string memory category, bool active)
    {
        Merchant storage profile = _merchants[merchant];
        return (profile.name, profile.category, profile.active);
    }

    /// @notice Return the small merchant directory for the app's partner list.
    function getMerchants()
        external
        view
        returns (address[] memory accounts, string[] memory names, string[] memory categories, bool[] memory active)
    {
        uint256 count = _merchantAccounts.length;
        accounts = new address[](count);
        names = new string[](count);
        categories = new string[](count);
        active = new bool[](count);
        for (uint256 i = 0; i < count; i++) {
            address merchantAddress = _merchantAccounts[i];
            Merchant storage profile = _merchants[merchantAddress];
            accounts[i] = merchantAddress;
            names[i] = profile.name;
            categories[i] = profile.category;
            active[i] = profile.active;
        }
    }

    /// @notice Issue points after a merchant confirms a successful payment.
    /// @param paymentReference Hash of a unique, non-sensitive receipt/order ID.
    function issueReward(address customer, uint256 amount, bytes32 paymentReference)
        external
        onlyRole(MERCHANT_ROLE)
    {
        if (!_merchants[msg.sender].active) revert MerchantNotActive();
        if (customer == address(0)) revert InvalidAddress();
        if (amount == 0 || paymentReference == bytes32(0)) revert EmptyValue();
        bytes32 merchantPaymentKey = keccak256(abi.encode(msg.sender, paymentReference));
        if (usedPaymentReferences[merchantPaymentKey]) revert ReferenceAlreadyUsed();

        usedPaymentReferences[merchantPaymentKey] = true;
        _mint(customer, amount);
        emit RewardIssued(msg.sender, customer, amount, paymentReference);
    }

    /// @notice Customer burns their points to redeem an agreed reward at a merchant.
    function redeem(address merchant, uint256 amount, bytes32 redemptionReference) external {
        if (!_merchants[merchant].active) revert MerchantNotActive();
        if (amount == 0 || redemptionReference == bytes32(0)) revert EmptyValue();
        if (usedRedemptionReferences[redemptionReference]) revert ReferenceAlreadyUsed();

        usedRedemptionReferences[redemptionReference] = true;
        _burn(msg.sender, amount);
        emit RewardRedeemed(msg.sender, merchant, amount, redemptionReference);
    }

    /// @dev Loyalty points stay in the customer's wallet and cannot be traded.
    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) revert PointsAreNonTransferable();
        super._update(from, to, value);
    }
}
