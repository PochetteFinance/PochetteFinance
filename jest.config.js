/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^(\\.{1,2}/.*)\\.ts$': '$1',
  },
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: {
          jsx: 'react-jsx',
          esModuleInterop: true,
          allowImportingTsExtensions: true,
          noEmit: true,
          module: 'commonjs',
          moduleResolution: 'node',
          // Legacy Node resolution does not consult React Native's exports.types.
          paths: {
            '@/*': ['./src/*'],
            'react-native': ['./node_modules/react-native/types_generated/index.d.ts'],
          },
        },
      },
    ],
  },
};
