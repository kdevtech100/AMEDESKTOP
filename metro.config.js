const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// 1. Remove wasm from sourceExts (so Metro doesn't try to parse it as JS)
config.resolver.sourceExts = config.resolver.sourceExts.filter((ext) => ext !== 'wasm');

// 2. Add wasm to assetExts (so Metro treats it as a binary file)
config.resolver.assetExts.push('wasm');

module.exports = config;