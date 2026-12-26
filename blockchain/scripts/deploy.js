const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("==================================================");
  console.log("Sekurex: Deploying KeyRegistry Smart Contract");
  console.log("==================================================");

  const [deployer, aliceSigner, bobSigner, carolSigner] = await hre.ethers.getSigners();
  console.log("Deployer address:", deployer.address);

  const network = await hre.ethers.provider.getNetwork();
  console.log("Network Name:", network.name, "| Chain ID:", network.chainId.toString());

  const KeyRegistry = await hre.ethers.getContractFactory("KeyRegistry");
  let overrides = {};
  if (Number(network.chainId) === 80002) {
    const feeData = await hre.ethers.provider.getFeeData();
    const minTip = hre.ethers.parseUnits("40", "gwei");
    const tip = feeData.maxPriorityFeePerGas && feeData.maxPriorityFeePerGas > minTip
      ? feeData.maxPriorityFeePerGas
      : minTip;
    const minMaxFee = hre.ethers.parseUnits("100", "gwei");
    const maxFee = feeData.maxFeePerGas && feeData.maxFeePerGas > minMaxFee
      ? feeData.maxFeePerGas
      : minMaxFee;
    const nonce = await hre.ethers.provider.getTransactionCount(deployer.address, "latest");
    overrides = { maxPriorityFeePerGas: tip, maxFeePerGas: maxFee, nonce };
    console.log("Using Amoy EIP-1559 overrides | nonce:", nonce, "| tip:", hre.ethers.formatUnits(tip, "gwei"), "gwei | maxFee:", hre.ethers.formatUnits(maxFee, "gwei"), "gwei");
  }

  const keyRegistry = await KeyRegistry.deploy(overrides);
  const deployTx = keyRegistry.deploymentTransaction();
  if (deployTx?.hash) {
    console.log("Broadcasted Tx Hash:", deployTx.hash);
  }
  await keyRegistry.waitForDeployment();

  const contractAddress = await keyRegistry.getAddress();
  console.log(">>> KeyRegistry deployed successfully to:", contractAddress);

  // Extract artifact ABI
  const artifactPath = path.join(__dirname, "../artifacts/contracts/KeyRegistry.sol/KeyRegistry.json");
  let artifact = {};
  if (fs.existsSync(artifactPath)) {
    artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  }

  const exportData = {
    address: contractAddress,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    abi: artifact.abi || []
  };

  // Write to frontend/src/contracts/KeyRegistry.json
  const frontendContractsDir = path.join(__dirname, "../../frontend/src/contracts");
  if (!fs.existsSync(frontendContractsDir)) {
    fs.mkdirSync(frontendContractsDir, { recursive: true });
  }

  const outputPath = path.join(frontendContractsDir, "KeyRegistry.json");
  fs.writeFileSync(outputPath, JSON.stringify(exportData, null, 2), "utf8");
  console.log(">>> Saved contract config & ABI to:", outputPath);

  console.log("==================================================");
  console.log("KeyRegistry Deployment Complete!");
  console.log("==================================================");
}

main().catch((error) => {
  console.error("Deployment failed:", error);
  process.exitCode = 1;
});
