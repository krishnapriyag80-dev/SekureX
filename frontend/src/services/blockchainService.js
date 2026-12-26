/**
 * blockchainService.js - Web3 / EVM Blockchain Service for Sekurex
 * Connects the frontend to KeyRegistry.sol smart contract using ethers.js v6.
 * Enforces Zero Plaintext: Only 32-byte Curve25519 public keys and
 * 32-byte SHA-256 ciphertext audit hashes are sent to the blockchain.
 */

import { BrowserProvider, JsonRpcProvider, Contract, getBytes, hexlify, isAddress } from "ethers";
import keyRegistryConfig from "../contracts/KeyRegistry.json";

// Default localhost RPC URL (Hardhat / Anvil node)
const DEFAULT_LOCAL_RPC = "http://127.0.0.1:8545";

const PUBLIC_NETWORKS = {
  80002: {
    name: "Polygon Amoy",
    rpcUrls: [
      "https://polygon-amoy-bor-rpc.publicnode.com",
      "https://polygon-amoy.drpc.org",
      "https://rpc-amoy.polygon.technology"
    ],
    explorer: "https://amoy.polygonscan.com"
  },
  11155111: {
    name: "Sepolia",
    rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
    explorer: "https://sepolia.etherscan.io"
  },
  137: {
    name: "Polygon Mainnet",
    rpcUrls: ["https://polygon-rpc.com"],
    explorer: "https://polygonscan.com"
  }
};

export function getExplorerAddressUrl(chainId, address) {
  const net = PUBLIC_NETWORKS[Number(chainId)];
  if (!net || !address) return null;
  return `${net.explorer}/address/${address}`;
}

export function getExplorerTxUrl(chainId, txHash) {
  const net = PUBLIC_NETWORKS[Number(chainId)];
  if (!net || !txHash) return null;
  return `${net.explorer}/tx/${txHash}`;
}

class BlockchainService {
  constructor() {
    this.provider = null;
    this.signer = null;
    this.contract = null;
    this.contractAddress = keyRegistryConfig.address;
    this.configuredChainId = Number(keyRegistryConfig.chainId || 31337);
    this.abi = keyRegistryConfig.abi;
    this.status = {
      connected: false,
      readOnly: false,
      mode: "offline", // 'metamask' | 'readonly' | 'localhost' | 'offline'
      networkName: "None",
      chainId: null,
      account: null,
      contractAddress: this.contractAddress,
      explorerContractUrl: getExplorerAddressUrl(this.configuredChainId, this.contractAddress),
      error: null
    };
    this.listeners = new Set();

    // Listen to MetaMask account / network switches
    if (typeof window !== "undefined" && window.ethereum) {
      window.ethereum.on?.("accountsChanged", () => this.init());
      window.ethereum.on?.("chainChanged", () => this.init());
    }
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.status);
    return () => this.listeners.delete(listener);
  }

  _notify() {
    for (const listener of this.listeners) {
      try {
        listener(this.status);
      } catch (err) {
        console.warn("Listener notification notice:", err);
      }
    }
  }

  /**
   * Initializes connection:
   * 1. Check window.ethereum (MetaMask or Web3 wallet)
   * 2. Fallback to local RPC http://127.0.0.1:8545
   */
  async init() {
    try {
      // 1. Try window.ethereum
      if (typeof window !== "undefined" && window.ethereum) {
        try {
          const browserProvider = new BrowserProvider(window.ethereum);
          const network = await browserProvider.getNetwork();
          const accounts = await browserProvider.send("eth_accounts", []);

          this.provider = browserProvider;
          if (accounts.length > 0) {
            this.signer = await browserProvider.getSigner();
            this.contract = new Contract(this.contractAddress, this.abi, this.signer);
          } else {
            this.contract = new Contract(this.contractAddress, this.abi, browserProvider);
          }

          let netName = network.name || "EVM";
          const cId = Number(network.chainId);
          if (cId === 80002) netName = "Polygon Amoy";
          else if (cId === 11155111) netName = "Sepolia";
          else if (cId === 31337) netName = "Hardhat Local";
          else if (cId === 137) netName = "Polygon Mainnet";

          this.status = {
            connected: true,
            readOnly: accounts.length === 0,
            mode: "metamask",
            networkName: netName,
            chainId: cId,
            account: accounts[0] || null,
            contractAddress: this.contractAddress,
            explorerContractUrl: getExplorerAddressUrl(cId, this.contractAddress),
            error: null
          };
          this._notify();
          return this.status;
        } catch (metamaskErr) {
          console.warn("MetaMask available but failed to init, attempting fallback RPC:", metamaskErr.message);
        }
      }

      // 2. Public Read-Only RPC Fallback (tries multiple RPCs; works on Android APK & laptops without MetaMask)
      const publicNet = PUBLIC_NETWORKS[this.configuredChainId];
      if (publicNet) {
        let lastRpcErr = null;
        for (const rpcUrl of publicNet.rpcUrls) {
          try {
            const readProvider = new JsonRpcProvider(rpcUrl, this.configuredChainId, {
              staticNetwork: true
            });
            // Quick non-blocking reachability check (6s timeout)
            await Promise.race([
              readProvider.getBlockNumber(),
              new Promise((_, reject) => setTimeout(() => reject(new Error("RPC timeout")), 6000))
            ]);
            this.provider = readProvider;
            this.signer = null;
            this.contract = new Contract(this.contractAddress, this.abi, readProvider);

            this.status = {
              connected: true,
              readOnly: true,
              mode: "readonly",
              networkName: `${publicNet.name} (Read-Only)`,
              chainId: this.configuredChainId,
              account: null,
              contractAddress: this.contractAddress,
              explorerContractUrl: getExplorerAddressUrl(this.configuredChainId, this.contractAddress),
              error: null
            };
            this._notify();
            return this.status;
          } catch (rpcErr) {
            lastRpcErr = rpcErr;
          }
        }
        this.status = {
          connected: false,
          readOnly: true,
          mode: "offline",
          networkName: publicNet.name,
          chainId: this.configuredChainId,
          account: null,
          contractAddress: this.contractAddress,
          explorerContractUrl: getExplorerAddressUrl(this.configuredChainId, this.contractAddress),
          error: `Public RPC unreachable (${lastRpcErr?.message || "timeout"})`
        };
        this._notify();
        return this.status;
      }

      // 3. Localhost Hardhat Node fallback (when KeyRegistry.json points to chainId 31337)
      try {
        const localProvider = new JsonRpcProvider(DEFAULT_LOCAL_RPC);
        const network = await localProvider.getNetwork();
        const signer = await localProvider.getSigner(0); // Use first local account
        const account = await signer.getAddress();

        this.provider = localProvider;
        this.signer = signer;
        this.contract = new Contract(this.contractAddress, this.abi, signer);

        this.status = {
          connected: true,
          readOnly: false,
          mode: "localhost",
          networkName: "Localhost (Hardhat/Anvil)",
          chainId: Number(network.chainId),
          account,
          contractAddress: this.contractAddress,
          explorerContractUrl: null,
          error: null
        };
        this._notify();
        return this.status;
      } catch (localErr) {
        // Node not running
        this.status = {
          connected: false,
          readOnly: false,
          mode: "offline",
          networkName: "Offline",
          chainId: null,
          account: null,
          contractAddress: this.contractAddress,
          explorerContractUrl: null,
          error: "EVM node not detected on localhost:8545 or MetaMask"
        };
        this._notify();
        return this.status;
      }
    } catch (err) {
      console.error("Blockchain init failure:", err);
      this.status = {
        connected: false,
        mode: "offline",
        networkName: "Offline",
        chainId: null,
        account: null,
        contractAddress: this.contractAddress,
        error: err.message
      };
      this._notify();
      return this.status;
    }
  }

  /**
   * Request MetaMask account connection
   */
  async requestWalletConnect() {
    if (typeof window === "undefined" || !window.ethereum) {
      throw new Error("No Web3 wallet (MetaMask) detected in browser. You can also run 'npm run node' in blockchain/ to connect via local Hardhat RPC.");
    }
    const browserProvider = new BrowserProvider(window.ethereum);
    await browserProvider.send("eth_requestAccounts", []);
    return this.init();
  }

  /**
   * Switch or add Polygon Amoy testnet in MetaMask
   */
  async switchToPolygonAmoy() {
    if (typeof window === "undefined" || !window.ethereum) {
      throw new Error("No Web3 wallet (MetaMask) detected.");
    }
    const amoyChainIdHex = "0x13882"; // 80002
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: amoyChainIdHex }]
      });
    } catch (switchError) {
      // 4902 error code indicates that the chain has not been added to MetaMask.
      if (switchError.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: amoyChainIdHex,
              chainName: "Polygon Amoy Testnet",
              nativeCurrency: { name: "MATIC", symbol: "MATIC", decimals: 18 },
              rpcUrls: [
                "https://polygon-amoy-bor-rpc.publicnode.com",
                "https://polygon-amoy.drpc.org"
              ],
              blockExplorerUrls: ["https://amoy.polygonscan.com/"]
            }
          ]
        });
      } else {
        throw switchError;
      }
    }
    return this.init();
  }

  /**
   * Explicitly reconnect to Localhost Hardhat Node
   */
  async connectLocalNode() {
    try {
      const localProvider = new JsonRpcProvider(DEFAULT_LOCAL_RPC);
      const network = await localProvider.getNetwork();
      const signer = await localProvider.getSigner(0);
      const account = await signer.getAddress();

      this.provider = localProvider;
      this.signer = signer;
      this.contract = new Contract(this.contractAddress, this.abi, signer);

      this.status = {
        connected: true,
        mode: "localhost",
        networkName: "Localhost (Hardhat/Anvil)",
        chainId: Number(network.chainId),
        account,
        contractAddress: this.contractAddress,
        error: null
      };
      this._notify();
      return this.status;
    } catch (err) {
      throw new Error(`Cannot connect to local node at ${DEFAULT_LOCAL_RPC}. Ensure 'npm run node' is running in the blockchain directory.`);
    }
  }

  /**
   * Fetch registered Curve25519 public key for an address from KeyRegistry.sol
   * @param {string} userAddress EVM wallet address
   * @returns {Promise<Uint8Array | null>} Public key bytes or null
   */
  async getPublicKey(userAddress) {
    if (!this.contract || !isAddress(userAddress)) return null;
    try {
      const pubKeyHex = await this.contract.getPublicKey(userAddress);
      if (pubKeyHex && pubKeyHex !== "0x") {
        return getBytes(pubKeyHex);
      }
      return null;
    } catch (err) {
      return null;
    }
  }

  /**
   * Registers a user's 32-byte Curve25519 public key on KeyRegistry.sol
   * @param {Uint8Array} publicKeyBytes 32-byte public key
   */
  async registerPublicKey(publicKeyBytes) {
    if (!this.contract) {
      await this.init();
    }
    if (!this.signer) {
      throw new Error("No wallet/signer connected. Please connect MetaMask or start local Hardhat node ('npm run node' in blockchain/).");
    }

    const keyHex = hexlify(publicKeyBytes);
    const tx = await this.contract.registerPublicKey(keyHex);
    const receipt = await tx.wait();

    return {
      success: true,
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed ? receipt.gasUsed.toString() : null
    };
  }

  /**
   * Logs a 32-byte SHA-256 ciphertext hash on KeyRegistry.sol for immutable audit trail.
   * @param {string} messageHashHex 32-byte SHA-256 hash formatted as '0x...'
   * @param {string} recipientAddress Recipient's EVM wallet address
   */
  async logMessageHash(messageHashHex, recipientAddress) {
    if (!this.contract) {
      await this.init();
    }
    if (!this.signer) {
      return {
        logged: false,
        reason: "Blockchain node/wallet offline. Audit logged locally in client ledger.",
        txHash: null,
        blockNumber: null,
        contractAddress: this.contractAddress
      };
    }

    try {
      // Ensure 32-byte bytes32 format
      let formattedHash = messageHashHex || "";
      if (!formattedHash.startsWith("0x")) {
        formattedHash = "0x" + formattedHash;
      }
      if (formattedHash.length !== 66) {
        formattedHash = formattedHash.padEnd(66, "0").slice(0, 66);
      }

      // Ensure valid recipient EVM address
      let formattedRecipient = recipientAddress;
      if (!formattedRecipient || !isAddress(formattedRecipient)) {
        formattedRecipient = "0x0000000000000000000000000000000000000001";
      }

      const tx = await this.contract.logMessageHash(formattedHash, formattedRecipient);
      const receipt = await tx.wait();

      return {
        logged: true,
        txHash: receipt.hash,
        blockNumber: receipt.blockNumber,
        gasUsed: receipt.gasUsed ? receipt.gasUsed.toString() : null,
        contractAddress: this.contractAddress,
        timestamp: Math.floor(Date.now() / 1000)
      };
    } catch (err) {
      console.warn("Failed to write message hash on-chain:", err);
      return {
        logged: false,
        reason: err.message || "Failed to broadcast to blockchain",
        txHash: null,
        blockNumber: null,
        contractAddress: this.contractAddress
      };
    }
  }

  /**
   * Verifies whether a 32-byte message hash exists in KeyRegistry.sol audit mapping
   * @param {string} messageHashHex 32-byte SHA-256 hash
   */
  async verifyMessageAudit(messageHashHex) {
    if (!this.contract) {
      await this.init();
    }
    if (!this.contract) {
      return { verified: false, timestamp: 0, reason: "Blockchain offline" };
    }
    try {
      let formattedHash = messageHashHex || "";
      if (!formattedHash.startsWith("0x")) {
        formattedHash = "0x" + formattedHash;
      }
      if (formattedHash.length !== 66) {
        formattedHash = formattedHash.padEnd(66, "0").slice(0, 66);
      }

      const timestampBigInt = await this.contract.messageAuditTrail(formattedHash);
      const timestamp = Number(timestampBigInt);
      return {
        verified: timestamp > 0,
        timestamp,
        contractAddress: this.contractAddress
      };
    } catch (err) {
      return { verified: false, timestamp: 0, reason: err.message };
    }
  }
}

export const blockchainService = new BlockchainService();
