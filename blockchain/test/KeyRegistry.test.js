const { expect } = require("chai");
const { ethers } = require("hardhat");
const crypto = require("crypto");

describe("Sekurex KeyRegistry & Audit Log", function () {
  let keyRegistry;
  let owner;
  let alice;
  let bob;

  beforeEach(async function () {
    [owner, alice, bob] = await ethers.getSigners();
    const KeyRegistryFactory = await ethers.getContractFactory("KeyRegistry");
    keyRegistry = await KeyRegistryFactory.deploy();
    await keyRegistry.waitForDeployment();
  });

  describe("1. Post-Quantum Public Key Management", function () {
    it("should register a 1,184-byte ML-KEM-768 public key and emit KeyRegistered", async function () {
      // Generate 1,184 bytes representing serialized ML-KEM-768 public key
      const mlkem768KeyBytes = crypto.randomBytes(1184);

      const tx = await keyRegistry.connect(alice).registerPublicKey(mlkem768KeyBytes);
      const receipt = await tx.wait();

      // Verify event emission
      await expect(tx)
        .to.emit(keyRegistry, "KeyRegistered");

      // Retrieve key and assert byte equality and exact length
      const storedKeyHex = await keyRegistry.getPublicKey(alice.address);
      const storedKeyBytes = ethers.getBytes(storedKeyHex);

      expect(storedKeyBytes.length).to.equal(1184);
      expect(storedKeyBytes).to.deep.equal(new Uint8Array(mlkem768KeyBytes));
    });

    it("should revert if public key length is 0", async function () {
      await expect(
        keyRegistry.connect(alice).registerPublicKey("0x")
      ).to.be.revertedWith("Public key cannot be empty");
    });

    it("should revert when querying an unregistered address", async function () {
      await expect(
        keyRegistry.getPublicKey(bob.address)
      ).to.be.revertedWith("Public key not found");
    });
  });

  describe("2. On-Chain Message Audit Trail", function () {
    it("should record 32-byte SHA-256 message hash and verify on-chain timestamp", async function () {
      // Simulate SHA-256 hash of an encrypted ciphertext envelope
      const sampleCiphertext = "opaque_base64_kem_nonce_payload_bundle";
      const sha256Digest = "0x" + crypto.createHash("sha256").update(sampleCiphertext).digest("hex");

      const tx = await keyRegistry.connect(alice).logMessageHash(sha256Digest, bob.address);
      await tx.wait();

      // Verify MessageHashLogged event
      await expect(tx)
        .to.emit(keyRegistry, "MessageHashLogged");

      // Verify timestamp is saved in mapping
      const auditTimestamp = await keyRegistry.messageAuditTrail(sha256Digest);
      expect(auditTimestamp).to.be.greaterThan(0);
    });

    it("should revert if message hash is zero or recipient is zero address", async function () {
      await expect(
        keyRegistry.connect(alice).logMessageHash(ethers.ZeroHash, bob.address)
      ).to.be.revertedWith("Invalid message hash");

      const validHash = "0x" + crypto.randomBytes(32).toString("hex");
      await expect(
        keyRegistry.connect(alice).logMessageHash(validHash, ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid recipient address");
    });
  });
});
