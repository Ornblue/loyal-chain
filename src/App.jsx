import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BrowserProvider, Contract, formatUnits, id, isAddress, parseUnits } from "ethers";
import { CONTRACT_ABI, CONTRACT_ADDRESS, SEPOLIA_CHAIN_HEX, SEPOLIA_CHAIN_ID } from "./contract.js";

const explorer = "https://sepolia.etherscan.io";
const shortAddress = (value) => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : "";
const prettyError = (error) => {
  if (error?.code === 4001) return "You rejected the request in MetaMask.";
  const text = error?.shortMessage || error?.reason || error?.message || "Something went wrong.";
  if (text.includes("ReferenceAlreadyUsed")) return "That payment or redemption reference has already been used.";
  if (text.includes("MerchantNotActive")) return "This merchant is not active on CampusLoop.";
  if (text.includes("PointsAreNonTransferable")) return "CampusLoop points are for redemption and cannot be transferred.";
  if (text.includes("insufficient funds")) return "This wallet needs Sepolia ETH to pay the network fee.";
  return text.replace(/^execution reverted:?\s*/i, "");
};

export default function App() {
  const [account, setAccount] = useState("");
  const [chainId, setChainId] = useState(null);
  const [balance, setBalance] = useState("0");
  const [merchant, setMerchant] = useState(null);
  const [merchants, setMerchants] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [lastTx, setLastTx] = useState("");
  const [tab, setTab] = useState("customer");
  const [merchantName, setMerchantName] = useState("");
  const [merchantCategory, setMerchantCategory] = useState("Cafe & food");
  const [customerAddress, setCustomerAddress] = useState("");
  const [rewardAmount, setRewardAmount] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [redeemMerchant, setRedeemMerchant] = useState("");
  const [redeemAmount, setRedeemAmount] = useState("");

  const contractAddressValid = useMemo(() => isAddress(CONTRACT_ADDRESS), []);
  const wrongNetwork = Boolean(account && chainId !== null && chainId !== SEPOLIA_CHAIN_ID);
  const connected = Boolean(account && chainId === SEPOLIA_CHAIN_ID);

  const getContract = useCallback(async (write = false) => {
    if (!window.ethereum) throw new Error("Install MetaMask to connect a wallet.");
    const provider = new BrowserProvider(window.ethereum);
    const network = await provider.getNetwork();
    if (network.chainId !== SEPOLIA_CHAIN_ID) throw new Error("Switch MetaMask to Sepolia first.");
    if (!contractAddressValid) throw new Error("Add the deployed contract address to .env.local and restart the app.");
    const signerOrProvider = write ? await provider.getSigner() : provider;
    return new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signerOrProvider);
  }, [contractAddressValid]);

  const refresh = useCallback(async (address = account) => {
    if (!address || !contractAddressValid || !window.ethereum) return;
    try {
      const contract = await getContract();
      const [rawBalance, profile, directory] = await Promise.all([
        contract.balanceOf(address),
        contract.getMerchant(address),
        contract.getMerchants(),
      ]);
      setBalance(formatUnits(rawBalance, 18));
      setMerchant(profile.name ? { name: profile.name, category: profile.category, active: profile.active } : null);
      const [addresses, names, categories, active] = directory;
      const unique = addresses.map((merchantAddress, index) => ({
        address: merchantAddress,
        name: names[index],
        category: categories[index],
        active: active[index],
      })).filter((item) => item.active);
      setMerchants(unique);
      if (!redeemMerchant && unique.length) setRedeemMerchant(unique[0].address);
    } catch (error) {
      setNotice({ type: "error", text: prettyError(error) });
    }
  }, [account, contractAddressValid, getContract, redeemMerchant]);

  useEffect(() => {
    if (!window.ethereum) return undefined;
    const syncWallet = async () => {
      try {
        const provider = new BrowserProvider(window.ethereum);
        const network = await provider.getNetwork();
        const accounts = await provider.send("eth_accounts", []);
        setChainId(network.chainId);
        setAccount(accounts[0] || "");
      } catch { /* Wallet may be locked or unavailable. */ }
    };
    syncWallet();
    const onAccounts = (accounts) => setAccount(accounts[0] || "");
    const onChain = () => window.location.reload();
    window.ethereum.on?.("accountsChanged", onAccounts);
    window.ethereum.on?.("chainChanged", onChain);
    return () => {
      window.ethereum.removeListener?.("accountsChanged", onAccounts);
      window.ethereum.removeListener?.("chainChanged", onChain);
    };
  }, []);

  useEffect(() => { if (connected) refresh(account); }, [connected, account, refresh]);

  async function connectWallet() {
    try {
      if (!window.ethereum) throw new Error("Install MetaMask to connect a wallet.");
      const provider = new BrowserProvider(window.ethereum);
      const accounts = await provider.send("eth_requestAccounts", []);
      const network = await provider.getNetwork();
      setAccount(accounts[0] || "");
      setChainId(network.chainId);
      setNotice(network.chainId === SEPOLIA_CHAIN_ID
        ? { type: "success", text: "Wallet connected to Sepolia." }
        : { type: "warning", text: "Wallet connected. Switch to Sepolia to use CampusLoop." });
    } catch (error) { setNotice({ type: "error", text: prettyError(error) }); }
  }

  async function switchToSepolia() {
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: SEPOLIA_CHAIN_HEX }] });
    } catch (error) {
      if (error.code !== 4902) { setNotice({ type: "error", text: prettyError(error) }); return; }
      try {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: SEPOLIA_CHAIN_HEX,
            chainName: "Sepolia",
            nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: ["https://rpc.sepolia.org"],
            blockExplorerUrls: [explorer],
          }],
        });
      } catch (addError) { setNotice({ type: "error", text: prettyError(addError) }); }
    }
  }

  async function submitTransaction(action, successText) {
    setBusy(true);
    setNotice(null);
    setLastTx("");
    try {
      const contract = await getContract(true);
      const tx = await action(contract);
      setLastTx(tx.hash);
      setNotice({ type: "pending", text: "Transaction submitted. Waiting for Sepolia confirmation…" });
      await tx.wait();
      setNotice({ type: "success", text: successText });
      await refresh(account);
      return true;
    } catch (error) {
      setNotice({ type: "error", text: prettyError(error) });
      return false;
    } finally { setBusy(false); }
  }

  async function registerMerchant(event) {
    event.preventDefault();
    if (!merchantName.trim() || !merchantCategory.trim()) return;
    const ok = await submitTransaction(
      (contract) => contract.registerMerchant(merchantName.trim(), merchantCategory.trim()),
      "Merchant profile registered. You can now award points after a confirmed payment.",
    );
    if (ok) setMerchantName("");
  }

  async function issueReward(event) {
    event.preventDefault();
    if (!isAddress(customerAddress)) { setNotice({ type: "error", text: "Enter a valid customer wallet address." }); return; }
    if (!paymentRef.trim()) { setNotice({ type: "error", text: "Enter a unique, non-sensitive payment reference." }); return; }
    let amount;
    try { amount = parseUnits(rewardAmount, 18); } catch { setNotice({ type: "error", text: "Enter a valid points amount." }); return; }
    if (amount <= 0n) { setNotice({ type: "error", text: "Points must be greater than zero." }); return; }
    const paymentHash = id(paymentRef.trim());
    const ok = await submitTransaction(
      (contract) => contract.issueReward(customerAddress, amount, paymentHash),
      "Points issued. The customer can now see their updated balance.",
    );
    if (ok) { setCustomerAddress(""); setRewardAmount(""); setPaymentRef(""); }
  }

  async function redeem(event) {
    event.preventDefault();
    if (!isAddress(redeemMerchant)) { setNotice({ type: "error", text: "Choose an active merchant first." }); return; }
    let amount;
    try { amount = parseUnits(redeemAmount, 18); } catch { setNotice({ type: "error", text: "Enter a valid points amount." }); return; }
    if (amount <= 0n) { setNotice({ type: "error", text: "Points to redeem must be greater than zero." }); return; }
    const redemptionHash = id(crypto.randomUUID());
    const ok = await submitTransaction(
      (contract) => contract.redeem(redeemMerchant, amount, redemptionHash),
      "Redemption confirmed. The redeemed points have been removed from your balance.",
    );
    if (ok) setRedeemAmount("");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#top" aria-label="CampusLoop home">
          <span className="brand-mark">c<span>.</span></span>
          <span className="brand-name">campus<span>loop</span></span>
        </a>
        <div className="side-label">WORKSPACE</div>
        <button className={`side-link ${tab === "customer" ? "active" : ""}`} onClick={() => setTab("customer")}>
          <span className="side-icon">◉</span> Customer wallet
        </button>
        <button className={`side-link ${tab === "merchant" ? "active" : ""}`} onClick={() => setTab("merchant")}>
          <span className="side-icon">▦</span> Merchant studio
        </button>
        <div className="sidebar-bottom">
          <div className="network-chip"><span className="live-dot" /> Sepolia testnet</div>
          <p>Rewards that stay local.<br />Records that stay transparent.</p>
          <div className="sidebar-foot">CAMPUSLOOP · TEST BUILD</div>
        </div>
      </aside>

      <main id="top" className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>CampusLoop</span><span className="crumb-slash">/</span>{tab === "customer" ? "Customer wallet" : "Merchant studio"}</div>
          <div className="topbar-actions">
            <span className={`network-pill ${wrongNetwork ? "network-error" : ""}`}><span className="network-dot" />{wrongNetwork ? "Wrong network" : "Sepolia"}</span>
            {account ? <button className="wallet-button connected-wallet" onClick={() => setNotice({ type: "success", text: `Connected as ${account}` })}><span className="wallet-avatar">{account.slice(2, 4).toUpperCase()}</span>{shortAddress(account)}<span className="chevron">⌄</span></button>
              : <button className="wallet-button" onClick={connectWallet}><span className="wallet-glyph">◈</span> Connect wallet <span className="chevron">↗</span></button>}
          </div>
        </header>

        <div className="content-wrap">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> THE NEIGHBORHOOD REWARDS NETWORK</div>
              <h1>{tab === "customer" ? <>Good things<br /><em>come around.</em></> : <>Your shop.<br /><em>Your community.</em></>}</h1>
              <p className="welcome-copy">{tab === "customer" ? "One wallet for the places you love. Earn points when you shop local, then use them on your next visit." : "Bring regulars back with simple rewards. Confirm a payment, issue points, and let customers redeem across the neighborhood."}</p>
            </div>
            <div className="hero-stamp"><span className="stamp-top">LOCAL LOVE</span><span className="stamp-star">✳</span><span className="stamp-bottom">GOES AROUND</span></div>
          </section>

          {!contractAddressValid && <div className="setup-banner"><span className="setup-icon">i</span><div><strong>One setup step before the on-chain demo</strong><p>Deploy the contract, then add its address as <code>VITE_CONTRACT_ADDRESS</code> in <code>.env.local</code>. See README for the commands.</p></div></div>}
          {!window.ethereum && <div className="setup-banner amber"><span className="setup-icon">!</span><div><strong>MetaMask is not detected</strong><p>Install or unlock the MetaMask browser extension, then refresh this page to connect.</p></div></div>}
          {wrongNetwork && <div className="network-banner"><div><strong>Switch to Sepolia to continue</strong><p>CampusLoop is configured for Ethereum Sepolia testnet.</p></div><button className="button dark small" onClick={switchToSepolia}>Switch network <span>↗</span></button></div>}

          {notice && <div className={`notice ${notice.type}`} role="status"><span className="notice-mark">{notice.type === "success" ? "✓" : notice.type === "pending" ? "◌" : "!"}</span><span>{notice.text}{lastTx && <> · <a href={`${explorer}/tx/${lastTx}`} target="_blank" rel="noreferrer">View transaction ↗</a></>}</span><button onClick={() => setNotice(null)} aria-label="Dismiss">×</button></div>}

          {tab === "customer" ? (
            <>
              <section className="stat-grid">
                <article className="balance-card">
                  <div className="card-overline">YOUR AVAILABLE POINTS <span className="balance-spark">✳</span></div>
                  <div className="balance-value">{connected ? Number(balance).toLocaleString("en-IN", { maximumFractionDigits: 3 }) : "—"}<span>LOOP</span></div>
                  <div className="balance-footer"><span className="balance-token"><span className="coin-mark">c</span> CampusLoop points</span><span className="balance-chain"><span className="green-dot" /> On Sepolia</span></div>
                </article>
                <article className="stat-card"><div className="stat-head">PARTNER MERCHANTS <span>↗</span></div><div className="stat-value">{merchants.length.toString().padStart(2, "0")}</div><div className="stat-caption">Shops in your neighborhood</div><div className="mini-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></article>
                <article className="stat-card stat-card-soft"><div className="stat-head">YOUR WALLET STATUS</div><div className="wallet-status"><span className={connected ? "status-icon online" : "status-icon"}>{connected ? "✓" : "◈"}</span><div><strong>{connected ? "Connected" : "Not connected"}</strong><small>{connected ? shortAddress(account) : "Connect MetaMask to begin"}</small></div></div><button className="text-action" onClick={connected ? () => refresh(account) : connectWallet}>{connected ? "Refresh balance" : "Connect wallet"} <span>→</span></button></article>
              </section>

              <section className="section-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> YOUR REWARDS</div><h2>Make your points <em>count.</em></h2></div><span className="section-aside">One visit at a time</span></section>
              <section className="customer-grid">
                <article className="panel redeem-panel">
                  <div className="panel-kicker"><span className="panel-icon purple">↗</span><span>REDEEM AT A PARTNER</span><span className="tag-live">LIVE ON-CHAIN</span></div>
                  <h3>A little thank-you,<br />coming right up.</h3>
                  <p className="panel-copy">Choose where you’re redeeming, then confirm the burn in your wallet. Show the confirmation to the cashier.</p>
                  <form onSubmit={redeem}>
                    <label htmlFor="redeem-merchant">Partner merchant</label>
                    <select id="redeem-merchant" value={redeemMerchant} onChange={(e) => setRedeemMerchant(e.target.value)} required>
                      {merchants.length ? merchants.map((item) => <option key={item.address} value={item.address}>{item.name} · {item.category}</option>) : <option value="">No active merchants yet</option>}
                    </select>
                    <label htmlFor="redeem-amount">Points to redeem</label><div className="input-with-unit"><input id="redeem-amount" type="number" min="0.000000000000000001" step="any" placeholder="e.g. 25" value={redeemAmount} onChange={(e) => setRedeemAmount(e.target.value)} required /><span>LOOP</span></div>
                    <p className="field-hint">A unique redemption reference is generated automatically. Show the confirmed transaction to the cashier.</p>
                    <button className="button purple-button full" disabled={busy || !connected || !merchants.length}>{busy ? "Waiting for confirmation…" : "Confirm redemption"}<span>↗</span></button>
                  </form>
                </article>

                <article className="panel partners-panel">
                  <div className="panel-kicker"><span className="panel-icon green">⌖</span><span>AROUND THE CORNER</span></div>
                  <div className="partners-title"><h3>Good people.<br />Good places.</h3><span className="partner-count">{merchants.length} PARTNERS</span></div>
                  <p className="panel-copy">Your points bring you back to the local spots that make this neighborhood.</p>
                  <div className="merchant-list">
                    {merchants.length ? merchants.slice(0, 4).map((item, index) => <div className="merchant-row" key={item.address}><span className={`merchant-avatar avatar-${index % 4}`}>{(item.name || "M").slice(0, 1).toUpperCase()}</span><span className="merchant-detail"><strong>{item.name}</strong><small>{item.category}</small></span><span className="merchant-open">↗</span></div>) : <div className="empty-partners"><span>✳</span><strong>Your local loop starts here.</strong><small>Partner shops will show up once they connect and register.</small><button className="text-action" onClick={() => setTab("merchant")}>I run a shop <span>→</span></button></div>}
                  </div>
                  <div className="partner-note"><span>✳</span> A shared loop makes every visit more rewarding.</div>
                </article>
              </section>
              <div className="privacy-note"><span>◈</span><span>Wallet balances and reward activity are public on Sepolia. Use test accounts and never submit personal information as a payment or redemption reference.</span><a href={`${explorer}/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer">View contract ↗</a></div>
            </>
          ) : (
            <section className="merchant-workspace">
              <div className="merchant-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> MERCHANT WORKSPACE</div><h2>Build your regulars.<br /><em>One good visit at a time.</em></h2><p>Connect your shop wallet once. Then confirm a paid sale and send points directly to a customer’s wallet.</p></div><div className="merchant-illustration"><div className="shop-window"><span className="awning">⌒⌒⌒⌒⌒</span><span className="shop-door" /><span className="shop-star">✳</span></div><span className="shop-ground" /></div></div>
              {!merchant ? <div className="merchant-grid"><article className="panel form-panel"><div className="panel-kicker"><span className="panel-icon green">＋</span><span>GET YOUR SHOP ON THE LOOP</span></div><h3>Join the neighborhood.</h3><p className="panel-copy">Register this connected wallet as your merchant account. You can issue rewards from this wallet after a payment.</p><form onSubmit={registerMerchant}><label htmlFor="merchant-name">Shop name</label><input id="merchant-name" placeholder="e.g. The Corner Cup" value={merchantName} onChange={(e) => setMerchantName(e.target.value)} required maxLength={48} /><label htmlFor="merchant-category">What kind of shop?</label><select id="merchant-category" value={merchantCategory} onChange={(e) => setMerchantCategory(e.target.value)}><option>Cafe & food</option><option>Books & stationery</option><option>Print & copy</option><option>Groceries</option><option>Other</option></select><button className="button dark full" disabled={busy || !connected || !contractAddressValid}>{busy ? "Registering…" : "Register merchant wallet"}<span>↗</span></button></form></article><aside className="merchant-how"><div className="how-label">HOW IT WORKS</div><div className="how-step"><span>01</span><div><strong>Confirm the sale</strong><p>Complete payment at your shop’s usual checkout.</p></div></div><div className="how-step"><span>02</span><div><strong>Issue points</strong><p>Enter the customer’s wallet, points, and a unique receipt reference.</p></div></div><div className="how-step"><span>03</span><div><strong>They come back</strong><p>Customers redeem their points at a participating merchant.</p></div></div><div className="demo-callout"><span>ⓘ</span><p>For this Sepolia demo, your wallet attests that payment succeeded. No card or UPI payment is processed here.</p></div></aside></div>
                : <div className="merchant-grid"><article className="panel form-panel"><div className="panel-kicker"><span className={`panel-icon ${merchant.active ? "green" : "purple"}`}>{merchant.active ? "✓" : "!"}</span><span>{merchant.active ? "MERCHANT ACTIVE" : "MERCHANT SUSPENDED"}<span className="tag-live">ON SEPOLIA</span></span></div><h3>Welcome to the loop,<br />{merchant.name}.</h3><p className="panel-copy">{merchant.category} · {shortAddress(account)}</p><div className="merchant-balance"><span>POINTS ISSUED TO YOU</span><strong>{Number(balance).toLocaleString("en-IN", { maximumFractionDigits: 3 })} <small>LOOP</small></strong><p>Rewards sent to your own wallet appear here.</p></div><div className="merchant-meta"><span>Issuing account</span><code>{shortAddress(account)}</code></div></article><article className="panel issue-panel"><div className="panel-kicker"><span className="panel-icon purple">✳</span><span>AFTER A SUCCESSFUL PAYMENT</span></div><h3>Send a little<br /><em>thank-you.</em></h3><p className="panel-copy">Issue points to the customer who just paid. The payment reference is hashed before it reaches the chain.</p>{merchant.active ? <form onSubmit={issueReward}><label htmlFor="customer-wallet">Customer wallet address</label><input id="customer-wallet" placeholder="0x…" value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} required /><div className="form-row"><div className="form-field"><label htmlFor="reward-amount">Points to award</label><div className="input-with-unit"><input id="reward-amount" type="number" min="0.000000000000000001" step="any" placeholder="e.g. 10" value={rewardAmount} onChange={(e) => setRewardAmount(e.target.value)} required /><span>LOOP</span></div></div><div className="form-field"><label htmlFor="payment-ref">Unique payment reference</label><input id="payment-ref" placeholder="e.g. random-opaque-id" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} required /></div></div><p className="field-hint">Use a unique, non-sensitive reference. Reusing it is blocked.</p><label className="confirm-check"><input type="checkbox" required /><span>I confirm payment was completed at my shop.</span></label><button className="button purple-button full" disabled={busy || !connected}>{busy ? "Waiting for confirmation…" : "Issue customer points"}<span>↗</span></button></form> : <div className="demo-callout"><span>ⓘ</span><p>This merchant profile is suspended and cannot issue points.</p></div>}</article></div>}
              <div className="privacy-note"><span>◈</span><span>Merchant registration is open in this demo. Never use real customer data or real payments on Sepolia.</span><a href={`${explorer}/address/${CONTRACT_ADDRESS}`} target="_blank" rel="noreferrer">View contract ↗</a></div>
            </section>
          )}
          <footer className="page-footer"><span>© 2026 CAMPUSLOOP</span><span>MADE FOR THE PLACES THAT MAKE A PLACE</span><span>SEPOLIA TEST BUILD</span></footer>
        </div>
      </main>
    </div>
  );
}
