const { ethers } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying CampusLoop with:", deployer.address);

  const Rewards = await ethers.getContractFactory("CampusLoopRewards");
  const rewards = await Rewards.deploy();
  await rewards.waitForDeployment();

  console.log("CampusLoopRewards deployed to:", await rewards.getAddress());
  console.log("Copy this address into VITE_CONTRACT_ADDRESS in .env.local.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
