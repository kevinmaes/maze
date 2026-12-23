import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  ignore: ['prototypes/**'],
  // act is an optional system CLI for running GitHub Actions locally.
  ignoreBinaries: ['act'],
};

export default config;
